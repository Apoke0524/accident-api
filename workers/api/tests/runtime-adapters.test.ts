import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile} from 'node:fs/promises';

test('native Worker runtime supports provider requests and never follows credential-bearing redirects',async()=>{
 const script=buildSync({stdin:{resolveDir:process.cwd(),contents:`
 import {searchPlaces} from './src/places';
 import {routeCandidates} from './src/routing';
 import {generateCoach} from './src/rideCoach';
 import {sendAuthMail} from './src/authMail';
 import {sendReportMail} from './src/authMail';
 import {reportFont,ridePdf} from './src/ridePdf';
 export default {async fetch(request){try{
 const kind=new URL(request.url).pathname;
 if(kind==='/pdf'||kind==='/report-mail'){
  const font=await reportFont({ASSETS:{fetch:r=>fetch('https://font.fixture.test'+new URL(r.url).pathname)}}),pdf=ridePdf(font,{started_at:1791675900000,ended_at:1791676560000,status:'complete'},{analysis:{durationSeconds:660,distanceKm:4.8,scoreReady:false,score:null,brakingScore:null,corneringScore:null,counts:{braking:null,cornering:null},events:[],reasons:['calibration_pending']}});
  if(kind==='/pdf')return new Response(pdf,{headers:{'Content-Type':'application/pdf'}});
  await sendReportMail({AUTH_MAIL_ENABLED:'1',GMAIL_CLIENT_ID:'fixture-client',GMAIL_CLIENT_SECRET:'fixture-secret',GMAIL_REFRESH_TOKEN:'fixture-refresh'},{query:async()=>[{count:1,start_ms:Date.now()}]},'rider@example.invalid',pdf);
  return Response.json({accepted:true});
 }
 const value=kind==='/mail'?await sendAuthMail({AUTH_MAIL_ENABLED:'1',GMAIL_CLIENT_ID:'fixture-client',GMAIL_CLIENT_SECRET:'fixture-secret',GMAIL_REFRESH_TOKEN:'fixture-refresh'},{query:async()=>[{count:1,start_ms:Date.now()}]},'rider@example.invalid','verify','https://app.fixture.test/#verify-email=fixture'):
 kind==='/places'?await searchPlaces({query:'公開地標'},{PLACES_PROVIDER:'tomtom',TOMTOM_API_KEY:'fixture-provider-key'},fetch,request.signal):
 kind==='/route'?await routeCandidates({origin:{lat:22.63,lng:120.3},destination:{lat:22.64,lng:120.31},excluded:[]},{ROUTING_URL:'https://routes.fixture.test/route'},fetch,request.signal):
 await generateCoach({scoreReady:true,reasons:[],score:100,brakingScore:100,corneringScore:100,durationSeconds:600,distanceKm:5,events:[],counts:{braking:0,cornering:0}},{GEMINI_ENABLED:'1',GEMINI_API_KEY:'fixture-provider-key'});
 return Response.json(value??{ok:true});}catch(error){return Response.json({error:error.code||'runtime_failure'},{status:503});}}};
 `},bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',external:['node:*']}).outputFiles[0].text;
 let redirect=false,calls=0;
 const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script,compatibilityDate:'2026-10-06',compatibilityFlags:['nodejs_compat'],
 outboundService:async(request)=>{
  calls++;const url=new URL(request.url);
  assert.notEqual(url.hostname,'unexpected.fixture.test');
  if(redirect)return new Response(null,{status:302,headers:{Location:'https://unexpected.fixture.test/'}});
  if(url.hostname==='font.fixture.test')return new Response(await readFile(new URL('../../../assets/report-fonts/'+url.pathname.split('/').at(-1),import.meta.url)));
  if(url.pathname.endsWith('/caption'))return Response.json({copyrightsCaption:'©TomTom'});
  if(url.hostname==='api.tomtom.com')return Response.json({results:[{id:'p',type:'poi',title:'公開地標',position:{coordinates:[120.3,22.63]},address:{countryCodeIso2:'TW',municipality:'高雄市'}}]});
  if(url.hostname==='routes.fixture.test')return Response.json({code:'Ok',routes:[{distance:1500,duration:180,geometry:{coordinates:[[120.3,22.63],[120.31,22.64]]}}]});
  if(url.hostname==='generativelanguage.googleapis.com')return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({tips:[{category:'maintain',text:'未觀測到事件不等於安全保證。'}]})}]}}]});
  if(url.hostname==='oauth2.googleapis.com')return Response.json({access_token:'fixture-access',token_type:'Bearer'});
  if(url.hostname==='gmail.googleapis.com')return Response.json({id:'fixture-only'});
  throw Error('Unexpected fixture provider');
 }}));
 let timer:ReturnType<typeof setTimeout>|undefined,stage='startup';
 // Miniflare unrefs its service sockets. Keep a bounded, referenced watchdog
 // through requests and disposal, so Linux cannot exit mid-response/cleanup.
 const watchdog=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('Native Worker timed out at '+stage)),20000);});
 try{await Promise.race([(async()=>{try{
  for(const path of ['/places','/route','/coach','/mail','/report-mail']){stage=path;assert.equal((await mf.dispatchFetch('https://app.fixture.test'+path)).status,200,path);}
  stage='/pdf';
  const pdf=await mf.dispatchFetch('https://app.fixture.test/pdf');assert.equal(pdf.status,200);const bytes=new Uint8Array(await pdf.arrayBuffer());assert.ok(bytes.length<500000);assert.equal(new TextDecoder().decode(bytes.subarray(0,8)),'%PDF-1.7');
  assert.equal(calls,11);
  redirect=true;
  for(const path of ['/places','/route','/coach','/mail']){stage='redirect '+path;assert.equal((await mf.dispatchFetch('https://app.fixture.test'+path)).status,503,path);}
  assert.equal(calls,15,'each redirect must stop after its first response');
 }finally{stage='dispose';await mf.dispose();}})(),watchdog]);}finally{clearTimeout(timer);}
});
