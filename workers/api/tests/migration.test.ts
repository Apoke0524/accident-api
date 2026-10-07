import {fixtureAuth,writeHeaders,prepareDatabase} from './fixtures';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createApp, type Database} from '../src/index';

test('shadow photo migration preserves the legacy reader and can restore the original', async()=>{
    const pg=new PGlite();
    try {
        await pg.exec('CREATE TABLE user_reports (id SERIAL PRIMARY KEY, image_url TEXT)');
        await pg.exec('CREATE TABLE auth_reports(id INTEGER, image_url TEXT, photo_key TEXT)');
        const original='data:image/jpeg;base64,/9j/AP/Z';
        await pg.query('INSERT INTO user_reports (image_url) VALUES ($1)',[original]);
        const migration=await readFile(new URL('../migrations/001-binary-photos.sql',import.meta.url),'utf8');
        await pg.exec(migration); await pg.exec(migration);
        const key=crypto.randomUUID()+'-'+ 'a'.repeat(64)+'.jpg';
        const reference='kv:'+key;
        await pg.query('INSERT INTO report_photo_backups (report_id, original_image, migrated_reference, sha256) SELECT id, image_url, $1, $2 FROM user_reports WHERE id=1',[reference,'source-hash']);
        await pg.query('UPDATE user_reports SET photo_key=$1 WHERE id=1',[reference]);
        const store:Database={query:async(text,values=[]) => (await pg.query<Record<string,unknown>>(text,values)).rows};
        const app=createApp(()=>store,fixtureAuth);
        const image=await app.fetch(new Request('https://worker.test/api/reports?id=1'),{});
        assert.deepEqual(await image.json(),{imageUrl:'/api/images/'+key});
        assert.equal((await pg.query<{image_url:string}>('SELECT image_url FROM user_reports WHERE id=1')).rows[0].image_url,original);
        await pg.exec('UPDATE user_reports u SET photo_key=NULL FROM report_photo_backups b WHERE u.id=b.report_id AND u.photo_key=b.migrated_reference');
        const restored=await app.fetch(new Request('https://worker.test/api/reports?id=1'),{});
        assert.deepEqual(await restored.json(),{imageUrl:original});
        assert.equal((await pg.query<{original_image:string}>('SELECT original_image FROM report_photo_backups')).rows[0].original_image,original);
    } finally {await pg.close();}
});

test('invalid photos and storage failures do not create report rows',async()=>{
    let dbWrites=0, imageWrites=0;
    const app=createApp(()=>({query:async(text)=>{if(text.startsWith('INSERT'))dbWrites++;return [];}}),fixtureAuth);
    const env={IMAGES:{put:async()=>{imageWrites++;throw Error('quota reached');},get:async()=>null}};
    const send=(bytes:Uint8Array,type='image/jpeg')=>{
        const form=new FormData();
        form.set('report',JSON.stringify({type:'施工',latitude:22.73,longitude:120.28}));
        form.set('requestKey',crypto.randomUUID());
        form.set('photo',new Blob([bytes as BlobPart],{type}),'photo.jpg');
        return app.fetch(new Request('https://worker.test/api/reports',{method:'POST',headers:writeHeaders,body:form}),env);
    };
    assert.equal((await send(new Uint8Array([1,2,3,4]))).status,400);
    assert.equal((await send(new Uint8Array([255,216,255,217]),'image/png')).status,400);
    assert.equal((await send(new Uint8Array(512*1024+1))).status,413);
    const quota=await send(new Uint8Array([255,216,255,0,255,217]));
    assert.equal(quota.status,503);
    assert.deepEqual(await quota.json(),{error:'image_storage_unavailable'});
    assert.equal(dbWrites,0); assert.equal(imageWrites,1);
});
