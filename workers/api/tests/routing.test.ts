import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp,type Env} from '../src/index';
import {fixtureAuth,writeHeaders,prepareDatabase} from './fixtures';
import {createHash} from 'node:crypto';
import {routeInput,routeCandidates,createRoutingLimiter} from '../src/routing';
const payload={origin:{lat:22.639,lng:120.3028},destination:{lat:22.6512,lng:120.3494},excluded:[]};
const env:Env={ROUTING_URL:'https://routing.example.invalid/route'};
const candidate={distance:2000,duration:180,geometry:{coordinates:[[120.3028,22.639],[120.3494,22.6512]]}};
test('route directions preserve validated shape positions and roundabout exits without provider narrative',async()=>{
 const step=(type:string,index:number)=>({name:'建國路',distance:index?0:2000,duration:index?0:180,maneuver:{type,modifier:'right',location:candidate.geometry.coordinates[index],bearing_after:90,exit:3,instruction:'untrusted provider narrative'},intersections:[{geometry_index:index}]});
 const route={...candidate,legs:[{steps:[step('depart',0),step('arrive',1)]}]};
 const result=await routeCandidates(routeInput(payload),env,async()=>Response.json({code:'Ok',routes:[route]}));assert.equal(result.candidates[0].directionsAvailable,true);assert.equal(result.candidates[0].steps[1].shapeIndex,1);assert.equal(result.candidates[0].steps[0].exit,3);assert.equal((result.candidates[0].steps[0] as any).instruction,undefined);
 for(const invalid of [{...step('arrive',1),intersections:[{geometry_index:99}]},{...step('arrive',1),name:'<script>'},{...step('arrive',1),distance:NaN}])await assert.rejects(routeCandidates(routeInput(payload),env,async()=>Response.json({code:'Ok',routes:[{...route,legs:[{steps:[step('depart',0),invalid]}]}]})),/invalid_route_response/);
});
test('route provider receives scooter costing and bounded exclusions without credentials',async()=>{
 let seen:RequestInit|undefined;
 const send:typeof fetch=async(_,init)=>{seen=init;return Response.json({code:'Ok',routes:[candidate]});};
 const app=createApp(()=>({query:async()=>[{count:1,start_ms:Date.now()}]}),fixtureAuth,send);
 const response=await app.fetch(new Request('https://worker.test/api/routes/candidates',{method:'POST',headers:{...writeHeaders,'Content-Type':'application/json'},body:JSON.stringify(payload)}),env);
 assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');
 const body=JSON.parse(String(seen!.body));assert.equal(body.costing,'motor_scooter');assert.equal(body.costing_options.motor_scooter.use_highways,0);
 assert.equal(new Headers(seen!.headers).has('Cookie'),false);assert.equal(seen!.redirect,'manual');
 const result=await response.json() as {candidates:unknown[];legalNetworkVerified:boolean};
 assert.equal(result.candidates.length,1);assert.equal(result.legalNetworkVerified,false);
});
test('routing fails closed without configuration, login or allowed origin; bodies bounded',async()=>{
 let calls=0;const send:typeof fetch=async()=>{calls++;throw Error('must not send');};
 const app=createApp(()=>({query:async()=>[]}),fixtureAuth,send);
 const req=(headers=writeHeaders)=>new Request('https://worker.test/api/routes/candidates',{method:'POST',headers,body:JSON.stringify(payload)});
 assert.equal((await app.fetch(req(),{})).status,503);
 assert.equal((await app.fetch(req({Origin:'https://evil.test'}),env)).status,403);
 const anonymous=createApp(()=>({query:async()=>[]}),()=>({handler:async()=>new Response(),api:{getSession:async()=>null}}),send);
 assert.equal((await anonymous.fetch(req(),env)).status,401);
 assert.equal((await app.fetch(new Request('https://worker.test/api/routes/candidates',{method:'POST',headers:{...writeHeaders,'Content-Length':'5000'},body:'{}'}),env)).status,413);
 assert.equal(calls,0);
});
test('malformed provider data, provider errors and oversized bodies never leak upstream detail',async()=>{
 const input=routeInput(payload);
 for(const data of [null,{code:'Ok',routes:[]},{code:'Ok',routes:[{...candidate,duration:-1}]},{code:'Ok',routes:[{...candidate,geometry:{coordinates:[[0,0],[0,1]]}}]},{code:'Ok',routes:[{...candidate,geometry:{coordinates:[[120.4,22.8],[120.5,22.8]]}}]}])
  await assert.rejects(routeCandidates(input,env,async()=>Response.json(data)),/invalid_route_response/);
 await assert.rejects(routeCandidates(input,env,async()=>new Response('private provider key',{status:500})),/routing_unavailable/);
 await assert.rejects(routeCandidates(input,env,async()=>new Response('x'.repeat(2*1024*1024+1))),/invalid_route_response/);
 await assert.rejects(routeCandidates(input,env,async()=>Response.json({code:'NoRoute'})),/no_route/);
 for(const bad of [{...payload,origin:{lat:0,lng:0}},{...payload,excluded:Array(9).fill([120.3,22.73])},{...payload,origin:payload.destination}])assert.throws(()=>routeInput(bad));
});
test('per-user burst limiter has a bounded window and does not conflate users',()=>{
 let now=1;const limit=createRoutingLimiter(()=>now);
 for(let i=0;i<4;i++)limit('a');assert.throws(()=>limit('a'),/routing_rate_limited/);limit('b');now+=60000;limit('a');
});
test('shared pilot budget bounds concurrent requests across Worker instances and fails closed on database errors',async()=>{
 const pg=await prepareDatabase();let calls=0;
 try{
  const bucket=createHash('sha256').update('routing-pilot:'+new Date().toISOString().slice(0,10)).digest('hex');
  await pg.query('INSERT INTO auth_rate_limit(key,count,start_ms) VALUES($1,99,$2)',[bucket,Date.now()]);
  const store={query:async(text:string,values:unknown[]=[]) => (await pg.query(text,values)).rows as Record<string,unknown>[]};
  const send:typeof fetch=async()=>{calls++;return Response.json({code:'Ok',routes:[candidate]});};
  const req=()=>new Request('https://worker.test/api/routes/candidates',{method:'POST',headers:writeHeaders,body:JSON.stringify(payload)});
  const apps=[createApp(()=>store,fixtureAuth,send),createApp(()=>store,fixtureAuth,send)];
  assert.deepEqual((await Promise.all(apps.map(app=>app.fetch(req(),env)))).map(r=>r.status).sort(),[200,429]);assert.equal(calls,1);
  const failed=createApp(()=>({query:async()=>{throw Error('private database failure');}}),fixtureAuth,send);
  assert.equal((await failed.fetch(req(),env)).status,503);assert.equal(calls,1);
 }finally{await pg.close();}
});
