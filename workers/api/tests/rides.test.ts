import {test} from 'node:test';import assert from 'node:assert/strict';
import {createApp,type Env} from '../src/index';import {fixtureAuth,prepareDatabase,writeHeaders} from './fixtures';import {rideChunk,rideStart,rideFinish} from '../src/rides';
const id='f4138cc1-8104-4f7d-911b-3c02bb642779';
const quality={observedSeconds:30,motionSamples:0,validMotionSamples:0,motionHz:0,validMotionRatio:0,gpsSamples:1,validGpsSamples:1,maxMotionGapMs:0,maxGpsGapMs:30000,rejectedGps:0,movingAt:null,backgroundInterrupted:false,reasons:['motion_fields_missing'],score:99};
const chunk=(start:number)=>({sequence:0,gps:[[start,22.639,120.3028,5,0,null,true]],motion:[],gaps:[]});
test('private rider lifecycle supports retry, strips unsafe summaries, expires raw data, and cascades deletion',async()=>{
 const pg=await prepareDatabase();try{
 const db={query:async(text:string,values:unknown[]=[]) => (await pg.query(text,values)).rows as Record<string,unknown>[]};
 const app=createApp(()=>db,fixtureAuth),env:Env={RIDES_ENABLED:'1'},start=Date.now()-10000;
 const call=(path:string,method='GET',body?:unknown)=>app.fetch(new Request('https://worker.test/api/rides'+path,{method,headers:{...writeHeaders,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),env);
 assert.equal((await call('','POST',{id,startedAt:start,permission:'gps_only'})).status,200);
 assert.equal((await call('','POST',{id,startedAt:start,permission:'gps_only'})).status,200);
 assert.equal((await call('/'+id+'/chunks','POST',chunk(start))).status,200);
 assert.equal((await call('/'+id+'/chunks','POST',chunk(start))).status,200);
 assert.equal((await call('/'+id+'/chunks','POST',{...chunk(start),gps:[[start,22.7,120.3,5,0,null,true]]})).status,409);
 assert.equal((await call('/'+id+'/chunks','POST',{...chunk(start),sequence:2})).status,409);
 assert.equal((await call('/'+id+'/chunks','POST',{...chunk(start),sequence:1,motion:[[start,0,0,0,0,0,0]]})).status,400);
 const finish={endedAt:Date.now(),reason:'manual',summary:{...quality,latitude:22.639}};
 assert.equal((await call('/'+id+'/finish','POST',finish)).status,200);assert.equal((await call('/'+id+'/finish','POST',finish)).status,200);
 const trip=await (await call('/'+id)).json() as any;assert.equal(trip.summary.score,null);assert.equal(trip.summary.latitude,undefined);assert.equal(trip.chunks[0].payload.motion,undefined);
 const second='f4138cc1-8104-4f7d-911b-3c02bb642780';
 assert.equal((await call('','POST',{id:second,startedAt:start,permission:'granted'})).status,200);
 assert.equal((await call('/'+second+'/chunks','POST',{...chunk(start),motion:[[start,0,0,0,0,0,0]]})).status,200);
 assert.equal((await call('/'+second,'DELETE')).status,200);
 assert.equal(Number((await pg.query<{n:number}>('SELECT count(*) AS n FROM rider_trip_chunk WHERE trip_id=$1',[second])).rows[0].n),0);
 const other=createApp(()=>db,()=>({...fixtureAuth({} as Env,new Request('https://worker.test'),db),api:{getSession:async()=>({user:{id:'other',email:'other@example.invalid',name:'other'},session:{id:'other'}})}}));
 for(const method of ['GET','DELETE'])assert.equal((await other.fetch(new Request('https://worker.test/api/rides/'+id,{method,headers:writeHeaders}),env)).status,404);
 await pg.exec("UPDATE rider_trip SET expires_at=now()-interval '1 second'");
 const expired=await(await call('/'+id)).json() as any;assert.equal(expired.raw_available,false);assert.deepEqual(expired.chunks,[]);
 await app.scheduled({},env);assert.equal(Number((await pg.query<{n:number}>('SELECT count(*) AS n FROM rider_trip_chunk')).rows[0].n),0);
 assert.equal((await call('/'+id,'DELETE')).status,200);assert.equal((await call('')).status,200);assert.equal(Number((await pg.query<{n:number}>('SELECT count(*) AS n FROM rider_trip')).rows[0].n),0);
 }finally{await pg.close();}
});
test('ride API fails closed for missing login, disabled feature and foreign writes',async()=>{
 const connect=()=>{throw Error('must not touch database');};
 const app=createApp(connect,fixtureAuth),url='https://worker.test/api/rides';
 assert.equal((await app.fetch(new Request(url),{})).status,503);
 assert.equal((await app.fetch(new Request(url,{method:'POST',headers:{Origin:'https://evil.test'}}),{RIDES_ENABLED:'1'})).status,403);
 assert.equal((await app.fetch(new Request(url,{method:'DELETE'}),{RIDES_ENABLED:'1'})).status,403);
 const none=createApp(()=>({query:async()=>[]}),()=>({handler:async()=>new Response(),api:{getSession:async()=>null}}));
 assert.equal((await none.fetch(new Request(url),{RIDES_ENABLED:'1'})).status,401);
});
test('ride validation rejects malformed data, oversized chunks and overlong or future sessions',()=>{
 const now=Date.now();assert.throws(()=>rideStart({id,startedAt:now-400000,permission:'granted'}));
 for(const bad of [{...chunk(now),gps:[[now,null,120,5,null,null,true]]},{...chunk(now),motion:[[now,0,0,0,null,0,0]]},{...chunk(now),gps:Array(121).fill(chunk(now).gps[0])},{...chunk(now),gaps:[{at:now,reason:'arbitrary secret'}]}])assert.throws(()=>rideChunk(bad,now,now));
 assert.throws(()=>rideFinish({endedAt:now,reason:['manual'],summary:quality},now,now));
 assert.throws(()=>rideChunk({...chunk(now),gaps:[{at:now,reason:['gps_gap']}]},now,now));
 assert.throws(()=>rideFinish({endedAt:now+5000,reason:'manual',summary:quality},now,now));
 assert.throws(()=>rideFinish({endedAt:now+5*3600000,reason:'manual',summary:quality},now,now+5*3600000));
});
