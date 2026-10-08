import {fixtureAuth,writeHeaders,prepareDatabase} from './fixtures';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {createApp, type Database} from '../src/index';

test('Worker preserves CRUD and legacy image contracts against isolated PostgreSQL', async () => {
    const pg = await prepareDatabase();
    try {
        await pg.exec(await readFile(new URL('../migrations/001-binary-photos.sql',import.meta.url),'utf8'));
        const store: Database = { query:async (text, values=[]) => (await pg.query<Record<string, unknown>>(text, values)).rows };
        const app = createApp(()=>store,fixtureAuth);
        const call = (path:string, init?:RequestInit)=>app.fetch(new Request('https://worker.test'+path, init), {});
        const payload = {type:'施工',latitude:22.73,longitude:120.28,description:"quoted '<script>'",imageUrl:'data:image/jpeg;base64,/9j/'};
        const saved = await call('/api/reports', {method:'POST',headers:writeHeaders,body:JSON.stringify(payload)});
        assert.equal(saved.status,200);
        const {id} = await saved.json() as {id:number};
        assert.ok(id>0);
        const listed = await (await call('/api/reports')).json() as Record<string, unknown>[];
        assert.equal(listed.length,1);
        assert.equal(listed[0].description,payload.description);
        assert.equal('imageUrl' in listed[0],false);
        assert.deepEqual(await (await call('/api/reports?id='+id)).json(),{imageUrl:payload.imageUrl});
        assert.equal((await call('/api/reports/'+id,{method:'DELETE',headers:writeHeaders})).status,200);
        assert.equal((await call('/api/reports?id='+id)).status,404);
        assert.equal((await call('/api/reports/'+id,{method:'DELETE',headers:writeHeaders})).status,200);
        assert.equal((await pg.query('SELECT id FROM auth_reports WHERE id=$1',[id])).rows.length,1);
        assert.equal((await call('/api/reports?id=1x')).status,400);
        assert.equal((await call('/api/reports',{method:'POST',headers:writeHeaders,body:JSON.stringify({...payload,latitude:'22'})})).status,400);
        assert.equal((await call('/api/reports',{method:'POST',headers:writeHeaders,body:'{bad'})).status,400);
        assert.equal((await call('/api/reports',{method:'POST',headers:writeHeaders,body:JSON.stringify({...payload,imageUrl:'javascript:alert(1)'})})).status,400);
    } finally { await pg.close(); }
});

test('failed database or missing configuration cannot return success', async () => {
    const app = createApp(()=>({query:async()=>{throw new Error('DB credentials must not leak');}}));
    const response = await app.fetch(new Request('https://worker.test/api/reports'),{});
    assert.equal(response.status,503);
    assert.deepEqual(await response.json(),{error:'database_unavailable'});
    const health = await app.fetch(new Request('https://worker.test/health'),{});
    assert.equal(health.status,503);
});

test('database cutover pauses writes and session access before opening a connection', async () => {
    let connected=0;
    const app=createApp(()=>{connected++;return {query:async()=>[]};},fixtureAuth);
    for(const [route,method] of [['/api/auth/sign-up/email','POST'],['/api/auth/callback/google','GET'],['/api/auth/get-session','GET'],['/api/profile','GET'],['/api/profile','POST'],['/api/reports','POST'],['/api/reports/1','DELETE']]) {
        const result=await app.fetch(new Request('https://worker.test'+route,{method,headers:writeHeaders}),{DATABASE_MAINTENANCE:'1'});
        assert.equal(result.status,503);
        assert.equal(result.headers.get('Retry-After'),'60');
        assert.deepEqual(await result.json(),{error:'database_maintenance'});
    }
    assert.equal(connected,0);
    assert.equal((await app.fetch(new Request('https://worker.test/api/reports'),{DATABASE_MAINTENANCE:'1'})).status,200);
    assert.equal((await app.fetch(new Request('https://worker.test/health/ready'),{DATABASE_MAINTENANCE:'1'})).status,200);
    assert.equal((await app.fetch(new Request('https://worker.test/api/reports'),{DATABASE_MAINTENANCE:'0'})).status,200);
});

test('CORS allows only configured frontends and over-limit bodies are rejected', async () => {
    const app = createApp(()=>({query:async()=>[]}),fixtureAuth);
    const response = await app.fetch(new Request('https://worker.test/api/reports',{method:'OPTIONS',headers:{Origin:'https://accident-api.vercel.app'}}),{});
    assert.equal(response.status,204);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'),'https://accident-api.vercel.app');
    assert.equal((await app.fetch(new Request('https://worker.test/api/reports',{headers:{Origin:'https://evil.test'}}),{})).status,403);
    const huge = new Request('https://worker.test/api/reports',{method:'POST',body:'x',headers:{...writeHeaders,'Content-Length':String(6*1024*1024)}});
    assert.equal((await app.fetch(huge,{})).status,413);
});
