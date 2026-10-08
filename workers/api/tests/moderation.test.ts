import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareDatabase,writeHeaders} from './fixtures';
import {createApp,type Database} from '../src/index';
import type {AuthFactory} from '../src/auth';

async function fixture(){
    const pg=await prepareDatabase();
    for(const id of ['rider-1','rider-2','rider-3','government'])await pg.query("INSERT INTO auth_user(id,name,email,created_at,updated_at) VALUES($1,$1,$2,now(),now())",[id,id+'@example.invalid']);
    await pg.exec(await readFile(new URL('../migrations/005-report-resolution.sql',import.meta.url),'utf8'));
    const store:Database={query:async(text,values=[])=> (await pg.query<Record<string,unknown>>(text,values)).rows};
    const auth:AuthFactory=(_env,request)=>({handler:async()=>new Response(null,{status:404}),api:{getSession:async()=>{
        const id=request.headers.get('Cookie');return id&&['test-user','rider-1','rider-2','rider-3','government'].includes(id)?{user:{id,email:id+'@example.invalid',name:id},session:{id}}:null;
    }}});
    const app=createApp(()=>store,auth);
    const call=(path:string,user?:string,method='GET',body?:unknown,origin='https://worker.test')=>app.fetch(new Request('https://worker.test'+path,{method,headers:{Origin:origin,...(user?{Cookie:user}:{}),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),{});
    const legacy=(await pg.query<{id:number}>("INSERT INTO user_reports(accident_type,description,latitude,longitude,image_url) VALUES('障礙物','legacy preserved',22.73,120.28,'data:image/jpeg;base64,/9j/') RETURNING id")).rows[0].id;
    return {pg,store,call,legacy};
}
test('three distinct accounts archive a legacy report; duplicate and parallel retries cannot add votes or delete data',async()=>{
    const {pg,call,legacy:id}=await fixture();
    try{
        const route=`/api/reports/${id}/resolution-votes`;
        assert.equal((await call(route,undefined,'POST')).status,401);
        assert.equal((await call(route,'rider-1','POST',undefined,'https://evil.test')).status,403);
        assert.equal((await call(`/api/reports/${id}`,'rider-1','DELETE')).status,403);
        const initial=await call(route,'rider-1','POST',{user_id:'rider-3',role:'government'});
        assert.deepEqual(await initial.json(),{status:'active',resolutionVotes:1,hasVoted:true,resolutionThreshold:3});
        assert.equal((await (await call(route,'rider-1','POST')).json() as {resolutionVotes:number}).resolutionVotes,1);
        const rows=await (await call('/api/reports','rider-1')).json() as Record<string,unknown>[];
        assert.equal(rows[0].hasVoted,true);assert.equal(rows[0].canVote,true);assert.equal(rows[0].canResolve,false);assert.equal('user_id' in rows[0],false);
        const anonymous=await (await call('/api/reports')).json() as Record<string,unknown>[];
        assert.equal(anonymous[0].canVote,false);assert.equal(anonymous[0].hasVoted,false);
        const responses=await Promise.all(['rider-2','rider-2','rider-3','rider-3'].map(user=>call(route,user,'POST')));
        for(const response of responses)assert.equal(response.status,200,await response.clone().text());
        assert.deepEqual(await (await call('/api/reports')).json(),[]);
        assert.equal((await call('/api/reports?id='+id)).status,404);
        assert.equal((await pg.query('SELECT * FROM user_reports WHERE id=$1',[id])).rows.length,1);
        assert.equal((await pg.query('SELECT * FROM report_resolution_votes WHERE report_id=$1',[id])).rows.length,3);
        assert.equal((await pg.query('SELECT * FROM report_moderation_events WHERE report_id=$1',[id])).rows.length,1);
        assert.equal((await call('/api/reports/9999/resolution-votes','rider-1','POST')).status,404);
        assert.equal((await call('/api/reports/1x/resolution-votes','rider-1','POST')).status,400);
    }finally{await pg.close();}
});
test('only explicitly assigned moderators can archive/restore with reasons; restore keeps history and starts a new voting round',async()=>{
    const {pg,call,legacy:id}=await fixture();
    try{
        assert.deepEqual(await (await call('/api/moderation/access','government')).json(),{canModerate:false});
        assert.equal((await call('/api/moderation/reports','government')).status,403);
        assert.equal((await call(`/api/moderation/reports/${id}/resolve`,'government','POST',{reason:'review',role:'admin'})).status,403);
        await pg.query('INSERT INTO report_moderators(user_id) VALUES($1)',['government']);
        assert.deepEqual(await (await call('/api/moderation/access','government')).json(),{canModerate:true});
        assert.equal((await call(`/api/moderation/reports/${id}/resolve`,'government','POST',{reason:''})).status,400);
        assert.equal((await call(`/api/moderation/reports/${id}/resolve`,'government','POST',{reason:'現場排除'},'')).status,403);
        await call(`/api/reports/${id}/resolution-votes`,'rider-1','POST');
        const archived=await call(`/api/moderation/reports/${id}/resolve`,'government','POST',{reason:'現場排除'});assert.equal(archived.status,200);
        assert.equal((await call(`/api/moderation/reports/${id}/restore`,'rider-1','POST',{reason:'restore'})).status,403);
        const inventory=await (await call('/api/moderation/reports','government')).json() as Record<string,unknown>[];assert.equal(inventory[0].status,'resolved');
        const restored=await call(`/api/moderation/reports/${id}/restore`,'government','POST',{reason:'誤判撤回'});
        assert.deepEqual(await restored.json(),{status:'active',resolutionVotes:0,hasVoted:false,resolutionThreshold:3});
        assert.equal((await call('/api/reports?id='+id)).status,200);
        const revote=await call(`/api/reports/${id}/resolution-votes`,'rider-1','POST');assert.equal((await revote.json() as {resolutionVotes:number}).resolutionVotes,1);
        assert.equal((await pg.query('SELECT * FROM report_resolution_votes WHERE report_id=$1',[id])).rows.length,2);
        const events=(await pg.query<{action:string,reason:string}>('SELECT action,reason FROM report_moderation_events WHERE report_id=$1 ORDER BY id',[id])).rows;
        assert.deepEqual(events,[{action:'moderator_resolved',reason:'現場排除'},{action:'moderator_restored',reason:'誤判撤回'}]);
    }finally{await pg.close();}
});
test('owner resolution preserves photos and audit; other accounts and database failures cannot claim success',async()=>{
    const {pg,store,call}=await fixture();
    try{
        const saved=await call('/api/reports','test-user','POST',{type:'施工',latitude:22.73,longitude:120.28,imageUrl:'data:image/jpeg;base64,/9j/'});
        const {id}=await saved.json() as {id:number};
        assert.equal((await call(`/api/reports/${id}`,'rider-1','DELETE')).status,403);
        assert.equal((await call(`/api/reports/${id}`,'test-user','DELETE')).status,200);
        assert.equal((await call(`/api/reports/${id}`,'test-user','DELETE')).status,200);
        assert.equal((await pg.query<{image_url:string}>('SELECT image_url FROM auth_reports WHERE id=$1',[id])).rows[0].image_url,'data:image/jpeg;base64,/9j/');
        assert.equal((await pg.query('SELECT * FROM report_moderation_events WHERE report_id=$1',[id])).rows.length,1);
        const failed=createApp(()=>({query:async()=>{throw Error('private connection');}}),()=>({handler:async()=>new Response(),api:{getSession:async()=>({user:{id:'test-user',email:'fixture@example.invalid',name:'fixture'},session:{id:'fixture'}})}}));
        const response=await failed.fetch(new Request(`https://worker.test/api/reports/${id}/resolution-votes`,{method:'POST',headers:writeHeaders}),{});
        assert.equal(response.status,503);assert.deepEqual(await response.json(),{error:'database_unavailable'});
    }finally{await pg.close();}
});
