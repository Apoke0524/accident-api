import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp,type Env} from '../src/index';
import {fixtureAuth,writeHeaders} from './fixtures';
import {routeInput,routeCandidates,createRoutingLimiter} from '../src/routing';
const payload={origin:{lat:22.639,lng:120.3028},destination:{lat:22.6512,lng:120.3494},excluded:[]};
const env:Env={ROUTING_URL:'https://routing.example.invalid/route'};
const candidate={distance:2000,duration:180,geometry:{coordinates:[[120.3028,22.639],[120.3494,22.6512]]}};
test('route provider receives scooter costing and bounded exclusions without credentials',async()=>{
 let seen:RequestInit|undefined;
 const send:typeof fetch=async(_,init)=>{seen=init;return Response.json({code:'Ok',routes:[candidate]});};
 const app=createApp(()=>({query:async()=>[]}),fixtureAuth,send);
 const response=await app.fetch(new Request('https://worker.test/api/routes/candidates',{method:'POST',headers:{...writeHeaders,'Content-Type':'application/json'},body:JSON.stringify(payload)}),env);
 assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');
 const body=JSON.parse(String(seen!.body));assert.equal(body.costing,'motor_scooter');assert.equal(body.costing_options.motor_scooter.use_highways,0);
 assert.equal(new Headers(seen!.headers).has('Cookie'),false);assert.equal(seen!.redirect,'error');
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
