import {fixtureAuth,writeHeaders,prepareDatabase} from './fixtures';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createApp, type Database} from '../src/index';
import type {ImageStore} from '../src/photos';

test('binary photos commit once, survive ambiguous retries, and expose sync failures honestly', async()=>{
    const pg = await prepareDatabase();
    try {
        const migration = await readFile(new URL('../migrations/001-binary-photos.sql',import.meta.url),'utf8');
        await pg.exec(migration); await pg.exec(migration);
        let fail=false, invisible=false, writes=0;
        const store: Database={query:async(text,values=[])=>{
            const rows=(await pg.query<Record<string,unknown>>(text,values)).rows;
            if (fail && text.startsWith('INSERT INTO auth_reports')) {fail=false; throw Error('lost response after commit');}
            return rows;
        }};
        const values = new Map<string,ArrayBuffer>();
        const images:ImageStore={put:async(key,bytes)=>{writes++;values.set(key,new Uint8Array(bytes).buffer);}, get:async(key)=>invisible?null:values.get(key)||null};
        const app=createApp(()=>store,fixtureAuth);
        const env={IMAGES:images};
        const payload={type:'施工',latitude:22.73,longitude:120.28};
        const key=crypto.randomUUID();
        const send=(type='施工',photo=true)=>{
            const form=new FormData();
            form.set('report',JSON.stringify({...payload,type})); form.set('requestKey',key);
            if(photo)form.set('photo',new Blob([new Uint8Array([255,216,255,0,255,217])],{type:'image/jpeg'}),'photo.jpg');
            return app.fetch(new Request('https://worker.test/api/reports',{method:'POST',headers:writeHeaders,body:form}),env);
        };
        fail=true;
        assert.equal((await send()).status,503);
        const replay=await send(); assert.equal(replay.status,200);
        assert.equal((await replay.json() as {replayed:boolean}).replayed,true);
        assert.equal(writes,1);
        assert.equal((await pg.query('SELECT * FROM auth_reports')).rows.length,1);
        assert.equal((await send('other')).status,409);
        const result=await app.fetch(new Request('https://worker.test/api/reports?id=1'),env);
        const {imageUrl}=await result.json() as {imageUrl:string};
        assert.ok(imageUrl.startsWith('/api/images/'));
        invisible=true;
        const pending=await app.fetch(new Request('https://worker.test'+imageUrl),env);
        assert.equal(pending.status,503); assert.equal(pending.headers.get('Retry-After'),'60');
        invisible=false;
        const served=await app.fetch(new Request('https://worker.test'+imageUrl),env);
        assert.equal(served.headers.get('Content-Type'),'image/jpeg');
        assert.deepEqual(new Uint8Array(await served.arrayBuffer()),new Uint8Array([255,216,255,0,255,217]));
        await app.fetch(new Request('https://worker.test/api/reports/1',{method:'DELETE',headers:writeHeaders}),env);
        assert.equal((await app.fetch(new Request('https://worker.test'+imageUrl),env)).status,404);
        const archivedRetry=await send();assert.equal(archivedRetry.status,409);
        assert.deepEqual(await archivedRetry.json(),{error:'report_already_resolved'});
        assert.equal((await send('施工',false)).status,409);
        assert.equal((await pg.query('SELECT id,photo_key FROM auth_reports')).rows.length,1);
        assert.equal(values.size,1);
    } finally {await pg.close();}
});
