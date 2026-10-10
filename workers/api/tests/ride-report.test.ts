import {test} from 'node:test';import assert from 'node:assert/strict';
import {analyseRide,analysisConfig} from '../src/rideAnalysis';import {coachInput,generateCoach} from '../src/rideCoach';
import {prepareDatabase,fixtureAuth,writeHeaders} from './fixtures';import {createApp,type Database,type Env} from '../src/index';
import {createRideCoach,readRideReport} from '../src/rideReport';
const id='f4138cc1-8104-4f7d-911b-3c02bb642779';
function fixture(){const start=Date.now()-61000,gps:number[][]=[],motion:number[][]=[];for(let s=0;s<=60;s++)gps.push([start+s*1000,22.64+s*.00006,120.3,5,8,0,s===0?1:0]);for(let ms=0;ms<=60000;ms+=40)motion.push([start+ms,0,0,0,0,0,0]);return {start,end:start+60000,chunks:[{gps,motion,gaps:[]}]};}
test('server analysis gates uncalibrated data and corrupted timing rather than trusting client scores',()=>{
 const f=fixture(),a=analyseRide(f.chunks,f.start,f.end,'granted');assert.equal(a.scoreReady,false);assert.equal(a.score,null);assert.ok(a.reasons.includes('calibration_pending'));assert.equal(a.counts.braking,null);assert.ok(a.distanceKm>.3);
 const verified=analyseRide(f.chunks,f.start,f.end,'granted',{...analysisConfig,calibrated:true});assert.equal(verified.score,100);assert.deepEqual(verified.counts,{braking:0,cornering:0});
 f.chunks[0].gps[15][0]=f.chunks[0].gps[14][0];assert.ok(analyseRide(f.chunks,f.start,f.end,'granted',{...analysisConfig,calibrated:true}).reasons.includes('non_monotonic_samples'));
});
test('experimental scoring requires corroboration and sustained movement, never counts stopped phone rotation',()=>{
 const f=fixture();for(const p of f.chunks[0].motion)if(p[0]>=f.start+10000&&p[0]<=f.start+12000){p[1]=5;p[4]=50;}
 f.chunks[0].gps[10][4]=12;f.chunks[0].gps[11][4]=8;f.chunks[0].gps[12][4]=4;
 const a=analyseRide(f.chunks,f.start,f.end,'granted',{...analysisConfig,calibrated:true});assert.equal(a.counts.braking,1);assert.equal(a.counts.cornering,1);assert.ok(a.score!<100);
 const braking=a.events.find(e=>e.type==='braking')!,corner=a.events.find(e=>e.type==='cornering')!;
 assert.ok(braking.measurements!.decelerationMps2!>=analysisConfig.brakeMps2);assert.ok(braking.measurements!.durationMs>=analysisConfig.holdMs);
 assert.ok(corner.measurements!.rotationDegS!>=analysisConfig.cornerDegS);assert.ok(corner.measurements!.speedKmh>=analysisConfig.minimumSpeedMps*3.6);
 for(const p of f.chunks[0].gps)p[4]=0;assert.equal(analyseRide(f.chunks,f.start,f.end,'granted',{...analysisConfig,calibrated:true}).counts.cornering,0);
});
test('Gemini request allowlists anonymous aggregates and validates grounded JSON tips, limits and failures',async()=>{
 const f=fixture(),a=analyseRide(f.chunks,f.start,f.end,'granted',{...analysisConfig,calibrated:true}),env={GEMINI_ENABLED:'1',GEMINI_API_KEY:'test-only-not-a-credential'};
 let request:any;const respond=(tips:unknown,finishReason='STOP')=>new Response(JSON.stringify({candidates:[{finishReason,content:{parts:[{text:JSON.stringify({tips})}]}}],usageMetadata:{promptTokenCount:200,candidatesTokenCount:50,totalTokenCount:250}}));
 const good:typeof fetch=async(url,init)=>{request={url,init};return respond([{category:'maintain',text:'保持平順操作，未觀測到事件不代表安全保證。'}]);};
 const result=await generateCoach(a,env,good);assert.equal(result.usage.totalTokens,250);assert.equal(new Headers(request.init.headers).get('x-goog-api-key'),env.GEMINI_API_KEY);assert.ok(!request.url.includes(env.GEMINI_API_KEY));
 const body=JSON.parse(request.init.body);assert.equal(body.store,false);const input=JSON.parse(body.contents[0].parts[0].text);assert.deepEqual(input,coachInput(a));for(const key of ['events','latitude','longitude','startedAt','id','email','name','motion','gps'])assert.equal((input as Record<string,unknown>)[key],undefined);
 for(const tips of [[{category:'braking',text:'你急煞了。'}],[{category:'maintain',text:'<script>bad</script>'}],[],[{category:'speeding',text:'超速'}]])await assert.rejects(()=>generateCoach(a,env,async()=>respond(tips)),/coach_invalid_response/);
 await assert.rejects(()=>generateCoach(a,env,async()=>new Response('',{status:429})),/coach_quota_exceeded/);
 for(const text of ['這趟有急煞。','你的過彎傾角太大。','你可能疲勞駕駛或超速。'])await assert.rejects(()=>generateCoach(a,env,async()=>respond([{category:'maintain',text}])),/coach_invalid_response/);
 await assert.rejects(()=>generateCoach(a,env,async()=>new Response('x'.repeat(40000))),/coach_invalid_response/);
 await assert.rejects(()=>generateCoach({...a,scoreReady:false},env,good),/coach_data_insufficient/);
});
test('private report lease deduplicates concurrent Gemini requests, retains reports after raw expiry and cascades deletion',async()=>{
 const pg=await prepareDatabase();try{
 const db:Database={query:async(text,values=[]) => (await pg.query(text,values)).rows as Record<string,unknown>[]},f=fixture();
 await pg.query("INSERT INTO rider_trip(id,user_id,started_at,ended_at,permission,status) VALUES ($1,'test-user',to_timestamp($2/1000.0),to_timestamp($3/1000.0),'granted','complete')",[id,f.start,f.end]);
 await pg.query('INSERT INTO rider_trip_chunk VALUES ($1,0,$2::jsonb)',[id,JSON.stringify(f.chunks[0])]);
 let calls=0,release!:()=>void;const send:typeof fetch=async()=>{calls++;await new Promise<void>(r=>release=r);return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({tips:[{category:'maintain',text:'持續平順操作。'}]})}]}}]}));};
 const env:Env={RIDES_ENABLED:'1',GEMINI_ENABLED:'1',GEMINI_API_KEY:'test-only-not-a-credential'},app=createApp(()=>db,fixtureAuth,send);
 const call=(who:string,method='GET',body?:unknown)=>app.fetch(new Request('https://worker.test/api/rides/'+id+'/'+who,{method,headers:{...writeHeaders,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env);
 const report=await readRideReport(db,id,'test-user');assert.equal((report.analysis as any).scoreReady,false);
 assert.equal((await call('coach','POST',{consent:true})).status,422);assert.equal(calls,0);
 // Only this isolated test row is considered calibrated. Production config remains false.
 const analysed=analyseRide(f.chunks,f.start,f.end,'granted',{...analysisConfig,calibrated:true});await pg.query('UPDATE rider_trip_report SET analysis=$2::jsonb WHERE trip_id=$1',[id,JSON.stringify(analysed)]);
 assert.equal((await call('coach','POST',{consent:false})).status,400);assert.equal(calls,0);
 const first=call('coach','POST',{consent:true});while(!release)await new Promise(r=>setImmediate(r));
 assert.equal((await call('coach','POST',{consent:true})).status,409);release();const response=await first;assert.equal(response.status,200);assert.equal((await response.json() as any).coach_status,'ready');
 assert.equal((await call('coach','POST',{consent:true})).status,200);assert.equal(calls,1);
 await pg.exec("UPDATE rider_trip SET expires_at=now()-interval '1 second'");await app.scheduled({},env);assert.equal((await readRideReport(db,id,'test-user')).coach_status,'ready');
 await assert.rejects(()=>readRideReport(db,id,'other'),/not_found/);
 await pg.query('DELETE FROM rider_trip WHERE id=$1',[id]);assert.equal((await pg.query('SELECT * FROM rider_trip_report')).rows.length,0);
 }finally{await pg.close();}
});
