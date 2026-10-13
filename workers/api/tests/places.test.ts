import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp,type Env} from '../src/index';
import {fixtureAuth,writeHeaders,prepareDatabase} from './fixtures';
import {createHash} from 'node:crypto';
import {placesInput,searchPlaces,createPlacesLimiter,isAddressQuery} from '../src/places';
const env:Env={PLACES_PROVIDER:'tomtom',TOMTOM_API_KEY:'synthetic-test-key-not-real'};
const result={id:'bank-1',type:'poi',title:'玉山銀行',position:{coordinates:[120.3,22.63]},address:{countryCodeIso2:'TW',municipality:'高雄市',street:'中山路',houseNumber:'1'}};

test('empty filtered responses return no matches without an attribution request; malformed objects stay errors',async()=>{
 for(const empty of [{},{results:[]}]){let calls=0;const output=await searchPlaces(placesInput({query:'高熊車站'}),env,async()=>{calls++;return Response.json(empty);});assert.equal(output.items.length,0);assert.equal(calls,1);}
 for(const bad of [{error:'private'},[],{results:null}])await assert.rejects(searchPlaces(placesInput({query:'乱碼'}),env,async()=>Response.json(bad)),/invalid_places_response/);
});

test('one search field distinguishes Taiwan addresses from shop names without treating branch names as addresses',()=>{
 for(const query of ['高雄市楠梓區高雄大學路700號','臺北市信義區市府路１號','忠孝東路四段','博愛路１段２巷３弄','金門縣金城鎮民權路32-1號','臺東縣長濱鄉長濱村31號'])assert.equal(isAddressQuery(query),true,query);
 for(const query of ['玉山銀行','玉山銀行中山路分行','麥當勞中山路店','七賢路咖啡','臺北101','高雄大學','家樂福'])assert.equal(isAddressQuery(query),false,query);
});

test('complete addresses use country-wide geocoding, retain Taiwan offshore islands and label street-only matches honestly',async()=>{
 let lookup=0;
 const address={...result,type:'address',id:'door',title:'金門縣金城鎮民權路32號',position:{coordinates:[118.32,24.43]},address:{countryCodeIso2:'TW',houseNumber:'32'}};
 const street={...address,id:'street',type:'street',title:'金門縣金城鎮民權路',address:{countryCodeIso2:'TW'}};
 const output=await searchPlaces(placesInput({query:'金門縣金城鎮民權路３２號',city:'TPE',latitude:25.123456}),env,async(u,init)=>{
  if(String(u).endsWith('/caption'))return Response.json({copyrightsCaption:'©TomTom'});
  lookup++;const url=new URL(String(u)),headers=new Headers(init?.headers);
  assert.equal(url.pathname,'/maps/orbis/places/geocode');assert.equal(url.searchParams.get('query'),'金門縣金城鎮民權路32號');
  assert.equal(url.searchParams.get('countryCodesIso2'),'TW');assert.equal(url.searchParams.get('position'),null);assert.equal(url.searchParams.get('radiusInMeters'),null);
  assert.equal(url.searchParams.has('key'),false);assert.equal(headers.get('TomTom-Api-Key'),env.TOMTOM_API_KEY);assert.equal(headers.get('TomTom-Api-Version'),'2');
  assert.equal(init?.method,'GET');assert.equal(init?.body,undefined);assert.equal(init?.redirect,'manual');assert.equal(String(u).includes('25.123456'),false);
  return Response.json({results:[street,address,{...address,id:'foreign',address:{countryCodeIso2:'CN'}},address]});
 });
 assert.equal(lookup,1);assert.equal(output.items.length,2);assert.equal(output.items[0].precision,'address');assert.equal(output.items[0].address,address.title);
 assert.equal(output.items[1].precision,'street');assert.equal(JSON.stringify(output).includes(env.TOMTOM_API_KEY!),false);
});

test('an address without a city uses only a fixed public city preference and no radius constraint',async()=>{
 await searchPlaces(placesInput({query:'中山路1號',city:'TPE'}),env,async(u)=>{
  if(String(u).endsWith('/caption'))return Response.json({copyrightsCaption:'©TomTom'});
  const url=new URL(String(u));assert.equal(url.searchParams.get('position'),'121.5654,25.0330');assert.equal(url.searchParams.get('radiusInMeters'),null);
  return Response.json({results:[]});
 });
});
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
