import {test} from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {readFile} from 'node:fs/promises';
import {prepareDatabase} from './fixtures';
import {createApp,type Database} from '../src/index';
import type {ImageStore} from '../src/photos';
import {avatarDimensions} from '../src/avatar';

test('private avatars enforce account isolation, metadata/body limits and failure-safe profile updates',async()=>{
    const pg=await prepareDatabase();
    try{
        await pg.exec("INSERT INTO auth_user(id,name,email,created_at,updated_at) VALUES('other','Other','other@example.invalid',now(),now())");
        let dbFail=false,kvFail=false,invisible=false;
        const db:Database={query:async(text,values=[])=>{if(dbFail&&text.startsWith('INSERT INTO rider_profile'))throw Error('DB unavailable');return(await pg.query<Record<string,unknown>>(text,values)).rows;}};
        const bytes=new Map<string,ArrayBuffer>();
        const images:ImageStore={put:async(key,value)=>{if(kvFail)throw Error('KV unavailable');bytes.set(key,new Uint8Array(value as ArrayBuffer).buffer);},get:async(key)=>invisible?null:bytes.get(key)||null};
        const app=createApp(()=>db,(_env,request)=>({handler:async()=>new Response(),api:{getSession:async()=>{
            const id=request.headers.get('Cookie');return ['test-user','other'].includes(id||'')?{user:{id:id!,name:'Rider',email:'fixture@example.invalid'},session:{id:'test'}}:null;
        }}}));
        const env={IMAGES:images},headers={Origin:'https://worker.test','Content-Type':'image/jpeg',Cookie:'test-user'};
        const call=(method='GET',body?:Uint8Array,extra:Record<string,string>={},query='')=>app.fetch(new Request('https://worker.test/api/profile/avatar'+query,{method,headers:{...headers,...extra},...(body?{body:body as unknown as BodyInit}:{})}),env);
        const jpeg=await sharp({create:{width:256,height:256,channels:3,background:'#243b55'}}).jpeg().toBuffer();
        assert.deepEqual(avatarDimensions(await sharp(jpeg).withIccProfile('srgb').toBuffer()),{width:256,height:256});
        assert.equal((await call('GET',undefined,{Cookie:''})).status,401);
        assert.equal((await call('POST',jpeg,{Origin:'https://evil.test'})).status,403);
        assert.equal((await call()).status,404);assert.equal((await call('POST',jpeg)).status,200);
        const key=(await pg.query<{avatar_key:string}>("SELECT avatar_key FROM rider_profile WHERE user_id='test-user'")).rows[0].avatar_key;
        const response=await call('GET',undefined,{},'?user_id=other');assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');
        assert.deepEqual(Buffer.from(await response.arrayBuffer()),jpeg);
        assert.equal((await call('GET',undefined,{Cookie:'other'},'?user_id=test-user')).status,404);
        assert.equal((await app.fetch(new Request('https://worker.test/api/images/'+key),env)).status,404);
        for(const body of [new Uint8Array([1,2,3]),new Uint8Array(97*1024),await sharp({create:{width:513,height:1,channels:3,background:'white'}}).jpeg().toBuffer(),
            await sharp(jpeg).withExif({IFD0:{Artist:'fixture'}}).toBuffer()]){
            assert.ok([400,413].includes((await call('POST',body)).status));
        }
        assert.equal((await call('POST',jpeg,{'Content-Type':'image/svg+xml'})).status,400);
        const second=await sharp(jpeg).negate().jpeg().toBuffer();
        kvFail=true;assert.equal((await call('POST',second)).status,503);kvFail=false;
        dbFail=true;assert.equal((await call('POST',second)).status,503);dbFail=false;
        assert.equal((await pg.query<{avatar_key:string}>("SELECT avatar_key FROM rider_profile WHERE user_id='test-user'")).rows[0].avatar_key,key);
        invisible=true;assert.equal((await call()).status,503);invisible=false;
        assert.equal((await call('POST',second)).status,200);
        const migration=await readFile(new URL('../migrations/006-avatar-motorcycle-age.sql',import.meta.url),'utf8');await pg.exec(migration);await pg.exec(migration);
        assert.equal((await call()).status,200);
        assert.equal((await call('DELETE')).status,200);assert.equal((await call()).status,404);assert.equal(bytes.size,2);
        assert.equal((await app.fetch(new Request('https://worker.test/api/profile/avatar',{headers}),{...env,DATABASE_MAINTENANCE:'1'})).status,503);
    }finally{await pg.close();}
});
