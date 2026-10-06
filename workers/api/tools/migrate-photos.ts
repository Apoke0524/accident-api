import {neon} from '@neondatabase/serverless';
import {readFile,writeFile,mkdir,unlink} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {hash} from '../src/photos';
import {createRequire} from 'node:module';
const {convertLegacy}=createRequire(import.meta.url)('./convert-legacy.cjs') as {convertLegacy(bytes:Buffer,mime:string):Promise<Buffer>};

// Run from workers/api with DATABASE_URL set privately. No credentials/image data are logged.
const connection=process.env.DATABASE_URL;
if(!connection) throw Error('Set DATABASE_URL privately before running this tool');
const sql=neon(connection);
const command=process.argv[2] || 'inspect';
const namespace='a1ac123152ba4549bcc3fd0e72d87b61';
function kv(args:string[]) {
    const result=spawnSync(process.execPath,[resolve('node_modules/wrangler/bin/wrangler.js'),'kv','key',...args,'--namespace-id',namespace,'--remote'],{maxBuffer:25*1024*1024});
    if(result.status!==0) throw Error('KV operation failed; rerun safely after checking the account and quota');
    return result.stdout;
}
if(command==='schema') {
    const source=await readFile(new URL('../migrations/001-binary-photos.sql',import.meta.url),'utf8');
    for(const statement of source.replace(/--[^\r\n]*/g,'').split(';').map(x=>x.trim()).filter(Boolean)) await sql.query(statement);
    console.log('Additive schema installed');
} else if(command==='inspect') {
    const rows=await sql.query("SELECT count(*)::int AS reports, count(*) FILTER (WHERE photo_key LIKE 'kv:%')::int AS binary_photos, count(*) FILTER (WHERE image_url LIKE 'data:image/%')::int AS legacy_photos FROM user_reports");
    console.log(JSON.stringify(rows[0]));
} else if(command==='migrate') {
    const rows=await sql.query("SELECT id, image_url FROM user_reports WHERE image_url LIKE 'data:image/%;base64,%' AND (photo_key IS NULL OR photo_key='') ORDER BY id LIMIT 25");
    const directory=resolve('.migration-private'); await mkdir(directory,{recursive:true});
    let migrated=0;
    for(const row of rows) {
        const original=String(row.image_url);
        const mime=original.slice(5,original.indexOf(';'));
        if(!['image/jpeg','image/jpg','image/png','image/webp','image/heic','image/heif'].includes(mime))throw Error('Unsupported legacy photo format');
        const source=Buffer.from(original.slice(original.indexOf(',')+1),'base64');
        const bytes=await convertLegacy(source,mime);
        const sourceDigest=await hash(source);
        const digest=await hash(bytes);
        const backups=await sql.query('SELECT migrated_reference, sha256 FROM report_photo_backups WHERE report_id=$1',[row.id]);
        const key=backups[0]?.sha256===sourceDigest ? String(backups[0].migrated_reference).slice(3) : `${crypto.randomUUID()}-${digest}.jpg`;
        const reference='kv:'+key;
        const file=resolve(directory,key);
        await sql.query('INSERT INTO report_photo_backups(report_id,original_image,migrated_reference,sha256) VALUES($1,$2,$3,$4) ON CONFLICT(report_id) DO UPDATE SET migrated_reference=EXCLUDED.migrated_reference,sha256=EXCLUDED.sha256',[row.id,original,reference,sourceDigest]);
        try {
            await writeFile(file,bytes);
            kv(['put',key,'--path',file]);
            const verified=kv(['get',key]);
            if(await hash(verified)!==digest) throw Error('Photo verification failed; original remains intact');
            await sql.query('UPDATE user_reports SET photo_key=$1 WHERE id=$2 AND image_url=$3 AND (photo_key IS NULL OR photo_key=\'\')',[reference,row.id,original]);
            migrated++;
        } finally {await unlink(file).catch(()=>{});}
    }
    console.log(JSON.stringify({migrated,batchLimit:25,originalsRetained:true}));
} else if(command==='rollback') {
    const rows=await sql.query('UPDATE user_reports AS r SET photo_key=NULL FROM report_photo_backups AS b WHERE r.id=b.report_id AND r.photo_key=b.migrated_reference RETURNING r.id');
    console.log(JSON.stringify({restored:rows.length,backupsRetained:true}));
} else throw Error('Use schema, inspect, migrate, or rollback');
