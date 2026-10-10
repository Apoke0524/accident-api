import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareDatabase} from './fixtures';
import {createApp,type Database} from '../src/index';
import fuel from '../../../data/fuel-economy.json';

test('profiles persist privately, validate input, and cannot select or overwrite another account',async()=>{
    const pg=await prepareDatabase();
    try{
        await pg.query("INSERT INTO auth_user(id,name,email,created_at,updated_at) VALUES('other','Other','other@example.invalid',now(),now())");
        const store:Database={query:async(text,values=[])=> (await pg.query<Record<string,unknown>>(text,values)).rows};
        const app=createApp(()=>store,(_env,request)=>({handler:async()=>new Response(),api:{getSession:async()=>{
            const id=request.headers.get('Cookie');return ['test-user','other'].includes(id||'')?{user:{id:id!,name:id!,email:'fixture@example.invalid'},session:{id:'test'}}:null;
        }}}));
        const call=(cookie?:string,body?:unknown,origin='https://worker.test',query='')=>app.fetch(new Request('https://worker.test/api/profile'+query,{method:body===undefined?'GET':'POST',headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)}),{});
        const body={nickname:'小騎士',commuteOut:'08:30',commuteBack:'18:00',motorcycleBrand:'Yamaha',motorcycleModel:'勁戰'};
        assert.equal((await call()).status,401);assert.equal((await call(undefined,body)).status,401);
        assert.equal((await call('test-user',body,'https://evil.test')).status,403);
        const saved=await call('test-user',body);assert.equal(saved.status,200);assert.equal(saved.headers.get('Cache-Control'),'no-store');
        const expected={...body,email:'fixture@example.invalid',motorcycleAge:null,fuelOptionId:'',fuelEconomyKmL:null,hasAvatar:false,avatarVersion:''};
        assert.deepEqual(await saved.json(),expected);
        const restored=await call('test-user',undefined,undefined,'?user_id=other');assert.deepEqual(await restored.json(),expected);
        const other=await (await call('other')).json() as Record<string,unknown>;assert.equal(other.nickname,'Other');assert.equal(other.commuteOut,'');
        for(const invalid of [{...body,user_id:'other'},{...body,commuteOut:'25:00'},{...body,nickname:''},{...body,motorcycleModel:'x'.repeat(61)},{...body,nickname:'a\u0000b'}])assert.equal((await call('test-user',invalid)).status,400);
        assert.equal((await call('test-user',{...body,commuteOut:'',commuteBack:''})).status,200);
        for(const motorcycleAge of [0,3.5,100,null]){
            assert.equal((await call('test-user',{...body,motorcycleAge})).status,200);
            assert.equal((await (await call('test-user')).json() as Record<string,unknown>).motorcycleAge,motorcycleAge);
        }
        for(const motorcycleAge of [-1,101,3.14,'3',{},true])assert.equal((await call('test-user',{...body,motorcycleAge})).status,400);
        await call('test-user',{...body,motorcycleAge:5.5});await call('test-user',body);
        assert.equal((await (await call('test-user')).json() as Record<string,unknown>).motorcycleAge,5.5);
        assert.equal((await pg.query<{name:string}>("SELECT name FROM auth_user WHERE id='test-user'")).rows[0].name,body.nickname);
        const official=fuel.entries.find(e=>e.testModel==='GQR125AA')!;
        const confirmed={...body,motorcycleModel:'CYGNUS X',fuelOptionId:official.id,fuelEconomyKmL:40};
        assert.equal((await call('test-user',confirmed)).status,200);
        let selected=await (await call('test-user')).json() as any;assert.equal(selected.fuelOptionId,official.id);assert.equal(selected.fuelEconomyKmL,40);
        await call('test-user',{...body,motorcycleModel:'CYGNUS X'});
        selected=await (await call('test-user')).json() as any;assert.equal(selected.fuelOptionId,official.id);assert.equal(selected.fuelEconomyKmL,40,'older client preserves same-bike settings');
        for(const invalid of [{...confirmed,motorcycleBrand:'SYM'},{...confirmed,fuelOptionId:'unknown'},{...confirmed,fuelEconomyKmL:'40'},{...confirmed,fuelEconomyKmL:151},{...confirmed,fuelEconomyKmL:0},{...confirmed,motorcycleBrand:'',motorcycleModel:''}])assert.equal((await call('test-user',invalid)).status,400);
        await call('test-user',{...body,motorcycleModel:'NMAX'});selected=await (await call('test-user')).json() as any;assert.equal(selected.fuelOptionId,'');assert.equal(selected.fuelEconomyKmL,null,'changing a bike cannot inherit old fuel consumption');
        assert.equal((await (await call('other')).json() as any).fuelOptionId,'');
        const reports=await app.fetch(new Request('https://worker.test/api/reports'),{});assert.deepEqual(await reports.json(),[]);
    }finally{await pg.close();}
});
