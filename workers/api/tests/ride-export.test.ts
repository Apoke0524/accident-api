import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {prepareDatabase,fixtureAuth,writeHeaders} from './fixtures';import {createApp,type Database,type Env} from '../src/index';import {exportRide} from '../src/rideExport';import {ridePdf,type ReportFont} from '../src/ridePdf';import {authMailBudget} from '../src/authMail';
export const sampleAnalysis={version:'test',durationSeconds:660,distanceKm:4.82,gpsSamples:661,motionSamples:16500,reasons:[],scoreReady:true,score:88,brakingScore:86,corneringScore:90,counts:{braking:1,cornering:1},events:[{type:'braking',at:1791676200000,latitude:22.64,longitude:120.31,intensity:1.6,detail:'較突然的減速',measurements:{speedKmh:31,durationMs:1200,decelerationMps2:4}},{type:'cornering',at:1791676400000,latitude:22.647,longitude:120.315,intensity:1.8,detail:'持續過彎動作',measurements:{speedKmh:27,durationMs:1500,rotationDegS:44}}]};
export async function loadFont():Promise<ReportFont>{const directory=new URL('../../../assets/report-fonts/',import.meta.url);return {bytes:new Uint8Array(await readFile(new URL('font.bin',directory))),metrics:new Uint8Array(await readFile(new URL('metrics.bin',directory))),meta:JSON.parse(await readFile(new URL('metadata.json',directory),'utf8'))};}
const id='f4138cc1-8104-4f7d-911b-3c02bb642779',env:Env={RIDES_ENABLED:'1',AUTH_MAIL_ENABLED:'1',GMAIL_CLIENT_ID:'fixture-client',GMAIL_CLIENT_SECRET:'fixture-secret',GMAIL_REFRESH_TOKEN:'fixture-refresh'};
test('report export binds ownership, consent and verified recipient; PDF survives raw expiry; MIME round trips exact bytes',async()=>{
 const pg=await prepareDatabase();try{
  const store:Database={query:async(q,v=[]) =>(await pg.query(q,v)).rows as Record<string,unknown>[]},font=await loadFont(),started=1791675900000;
  await pg.exec("UPDATE auth_user SET email_verified=true WHERE id='test-user'");
  await pg.query("INSERT INTO rider_trip(id,user_id,started_at,ended_at,permission,status,expires_at) VALUES($1,'test-user',to_timestamp($2/1000.0),to_timestamp($3/1000.0),'granted','complete',now()-interval '1 day')",[id,started,started+660000]);
  await pg.query("INSERT INTO rider_trip_report(trip_id,analysis,coach,coach_status) VALUES($1,$2::jsonb,$3::jsonb,'ready')",[id,JSON.stringify(sampleAnalysis),JSON.stringify({tips:[{text:'入彎前先調整速度，保持平順操作。'}]})]);
  let calls=0,raw='';const send:typeof fetch=async(url,options)=>{calls++;if(String(url).includes('oauth2'))return Response.json({access_token:'fixture-access',token_type:'Bearer'});raw=JSON.parse(String(options?.body)).raw;return Response.json({id:'fixture'});};
  await assert.rejects(exportRide(store,'other',id,'email',{consent:true},env,send,async()=>font),/not_found/);
  for(const body of [{consent:false},{consent:true,to:'other@example.invalid'},{consent:true,pdf:'injected'}])await assert.rejects(exportRide(store,'test-user',id,'email',body,env,send,async()=>font),/report_mail_consent_required/);
  await pg.exec("UPDATE auth_user SET email_verified=false WHERE id='test-user'");await assert.rejects(exportRide(store,'test-user',id,'email',{consent:true},env,send,async()=>font),/report_email_unverified/);assert.equal(calls,0);
  const pdf=await exportRide(store,'test-user',id,'pdf',null,env,send,async()=>font) as Uint8Array;assert.ok(pdf.length<5*1024*1024);assert.equal(Buffer.from(pdf.subarray(0,8)).toString(),'%PDF-1.7');assert.equal(calls,0);
  await pg.exec("UPDATE auth_user SET email_verified=true WHERE id='test-user'");
  const outcomes=await Promise.allSettled([1,2].map(()=>exportRide(store,'test-user',id,'email',{consent:true},env,send,async()=>font)));assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);assert.equal(calls,2);
  const mime=Buffer.from(raw,'base64url').toString();assert.match(mime,/To: fixture@example.invalid\r\n/);assert.match(mime,/multipart\/mixed/);assert.ok(!mime.includes('fixture-secret'));
  const attachment=mime.split('Content-Transfer-Encoding: base64\r\n\r\n')[2].split('\r\n--report-')[0];assert.deepEqual(Buffer.from(attachment.replace(/\r\n/g,''),'base64'),Buffer.from(pdf));
  const app=createApp(()=>store,fixtureAuth,send),assets:Env['ASSETS']={fetch:async request=>{const name=new URL(request.url).pathname.split('/').at(-1)!;return new Response(await readFile(new URL('../../../assets/report-fonts/'+name,import.meta.url)));}};
  const request=(path:string,method='GET',body?:unknown)=>app.fetch(new Request('https://worker.test/api/rides/'+id+'/'+path,{method,headers:{...writeHeaders,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),{...env,ASSETS:assets});
  const download=await request('pdf');assert.equal(download.status,200);assert.equal(download.headers.get('Content-Type'),'application/pdf');assert.equal(download.headers.get('Cache-Control'),'no-store');assert.match(download.headers.get('Content-Disposition')!,/attachment/);
  assert.equal((await request('email')).status,405);assert.equal((await request('email','POST',{consent:false})).status,400);
  await pg.exec("DELETE FROM auth_rate_limit");const bucket=authMailBudget();
  const {createHash}=await import('node:crypto');await pg.query('INSERT INTO auth_rate_limit VALUES($1,1500,$2)',[createHash('sha256').update(bucket.key).digest('hex'),Date.now()]);
  await assert.rejects(exportRide(store,'test-user',id,'email',{consent:true},env,send,async()=>font),/auth_mail_quota/);assert.equal(calls,2);
  await pg.exec("DELETE FROM auth_rate_limit");await assert.rejects(exportRide(store,'test-user',id,'email',{consent:true},env,async()=>new Response('private detail',{status:503}),async()=>font),/auth_mail_unavailable/);
  await assert.rejects(exportRide(store,'test-user',id,'email',{consent:true},env,send,async()=>font),/report_mail_rate_limit/);assert.equal(calls,2);
  await pg.exec("UPDATE rider_trip SET status='recording'");await assert.rejects(exportRide(store,'test-user',id,'pdf',null,env,send,async()=>font),/ride_not_finished/);
 }finally{await pg.close();}
});
test('PDF rejects malformed reports instead of producing a fabricated score',async()=>{const font=await loadFont();assert.throws(()=>ridePdf(font,{started_at:0,ended_at:1,status:'complete'},{analysis:{...sampleAnalysis,distanceKm:NaN}}),/report_export_unavailable/);});
