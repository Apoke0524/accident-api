import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp,type Env} from '../src/index';
import {fixtureAuth,writeHeaders,prepareDatabase} from './fixtures';
import {createHash} from 'node:crypto';
import {placesInput,searchPlaces,createPlacesLimiter} from '../src/places';
const env:Env={PLACES_PROVIDER:'tomtom',TOMTOM_API_KEY:'synthetic-test-key-not-real'};
const result={id:'bank-1',type:'poi',title:'玉山銀行',position:{coordinates:[120.3,22.63]},address:{countryCodeIso2:'TW',municipality:'高雄市',street:'中山路',houseNumber:'1'}};
test('parallel searches obey the shared monthly budget and database failure sends no provider request',async()=>{
 const pg=await prepareDatabase();let calls=0;
 try{
  const bucket=createHash('sha256').update('places-discover:'+new Date().toISOString().slice(0,7)).digest('hex');
  await pg.query('INSERT INTO auth_rate_limit (key,count,start_ms) VALUES ($1,4898,$2)',[bucket,Date.now()]);
  const send:typeof fetch=async u=>{if(String(u).endsWith('/caption'))return Response.json({copyrightsCaption:'©TomTom'});calls++;return Response.json({results:[result]});};
  const app=createApp(()=>({query:async(text,values)=>(await pg.query(text,values)).rows as Record<string,unknown>[]}),fixtureAuth,send);
  const req=()=>new Request('https://worker.test/api/places/search',{method:'POST',headers:writeHeaders,body:'{"query":"玉山銀行"}'});
  const responses=await Promise.all([app.fetch(req(),env),app.fetch(req(),env),app.fetch(req(),env)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,200,429]);assert.equal(calls,2);
  const failed=createApp(()=>({query:async()=>{throw Error('private database error');}}),fixtureAuth,send);
  assert.equal((await failed.fetch(req(),env)).status,503);assert.equal(calls,2);
 }finally{await pg.close();}
});
test('search sends minimal public query and fixed city bias, with credential only in provider header',async()=>{
 let request:RequestInit|undefined,url:unknown;
 const output=await searchPlaces(placesInput({query:'玉山銀行',latitude:25,providerURL:'https://evil.test'}),env,async(u,init)=>{if(String(u).endsWith('/caption'))return Response.json({copyrightsCaption:'©TomTom, ©OpenStreetMap'});url=u;request=init;return Response.json({results:[result,result,{...result,id:'other',position:{coordinates:[120.31,22.63]}}]});});
 assert.equal(url,'https://api.tomtom.com/maps/orbis/places/discover');assert.equal(output.items.length,2);
 const body=JSON.parse(String(request!.body));assert.deepEqual(body.filters.countryCodesIso2,['TW']);assert.equal(body.maxResults,20);assert.equal(body.origin,undefined);assert.equal(body.latitude,undefined);
 assert.deepEqual(body.preferences.geometry.coordinates,[120.3014,22.6273]);assert.equal(new Headers(request!.headers).get('TomTom-Api-Key'),env.TOMTOM_API_KEY);
 assert.equal(String(request!.body).includes(env.TOMTOM_API_KEY!),false);assert.equal(JSON.stringify(output).includes(env.TOMTOM_API_KEY!),false);
});
test('search endpoint requires login, allowed origin, bounded valid body and server configuration',async()=>{
 let calls=0;const app=createApp(()=>({query:async()=>[{count:1,start_ms:Date.now()}]}),fixtureAuth,async(u)=>{if(String(u).endsWith('/caption'))return Response.json({copyrightsCaption:'©TomTom, ©OpenStreetMap'});calls++;return Response.json({results:[result]});});
 const req=(headers=writeHeaders,body='{"query":"玉山銀行"}')=>new Request('https://worker.test/api/places/search',{method:'POST',headers,body});
 assert.equal((await app.fetch(req(),{})).status,503);assert.equal((await app.fetch(req({Origin:'https://evil.test'}),env)).status,403);
 assert.equal((await app.fetch(req(writeHeaders,'x'.repeat(1025)),env)).status,413);
 const anonymous=createApp(()=>({query:async()=>[]}),()=>({handler:async()=>new Response(),api:{getSession:async()=>null}}));
 assert.equal((await anonymous.fetch(req(),env)).status,401);
 assert.equal((await app.fetch(req(),env)).status,200);assert.equal(calls,1);
 const config=await app.fetch(new Request('https://worker.test/api/places/config'),env);assert.equal(JSON.stringify(await config.json()).includes(env.TOMTOM_API_KEY!),false);
});
test('provider failures and malformed or oversized responses fail without exposing upstream secrets',async()=>{
 const input=placesInput({query:'銀行'});
 for(const status of [401,403,429,500])await assert.rejects(searchPlaces(input,env,async()=>new Response('private upstream credential',{status})),/places_/);
 for(const data of [null,{results:null},{results:[{...result,position:{coordinates:[NaN,22]}}]},{results:[{...result,title:''}]}])await assert.rejects(searchPlaces(input,env,async(u)=>String(u).endsWith('/caption')?Response.json({copyrightsCaption:'©TomTom'}):Response.json(data)),/invalid_places_response/);
 await assert.rejects(searchPlaces(input,env,async(u)=>String(u).endsWith('/caption')?Response.json({copyrightsCaption:'©TomTom'}):new Response('x'.repeat(1024*1024+1))),/invalid_places_response/);
 await assert.rejects(searchPlaces(input,env,async(u)=>String(u).endsWith('/caption')?new Response('x'.repeat(2049)):Response.json({results:[result]})),/places_attribution_unavailable/);
 assert.throws(()=>placesInput({query:'\u0001'}));assert.throws(()=>placesInput({query:'x'.repeat(121)}));
 let now=1;const limit=createPlacesLimiter(()=>now);for(let i=0;i<10;i++)limit('a');assert.throws(()=>limit('a'));limit('b');now+=60000;limit('a');
});
