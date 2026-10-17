import {test} from 'node:test';import assert from 'node:assert/strict';
import {analyseRide,analysisConfig} from '../src/rideAnalysis';import {coachInput,generateCoach} from '../src/rideCoach';
import {prepareDatabase,fixtureAuth,writeHeaders} from './fixtures';import {createApp,type Database,type Env} from '../src/index';
import {createRideCoach,readRideReport} from '../src/rideReport';
import {handleRides} from '../src/rides';
const id='f4138cc1-8104-4f7d-911b-3c02bb642779';
function fixture(){const start=Math.floor(Date.now()/1000)*1000-61000+123,gps:number[][]=[],motion:number[][]=[];for(let s=0;s<=60;s++)gps.push([start+s*1000,22.64+s*.00006,120.3,5,8,0,s===0?1:0]);for(let ms=0;ms<=60000;ms+=40)motion.push([start+ms,0,0,0,0,0,0]);return {start,end:start+60000,chunks:[{gps,motion,gaps:[]}]};}
test('prototype analysis is explicitly experimental; disabled collection and corrupted timing never score',()=>{
 const f=fixture(),a=analyseRide(f.chunks,f.start,f.end,'granted');assert.equal(a.scoreReady,true);assert.equal(a.scoringStatus,'experimental');assert.deepEqual(a.counts,{braking:0,cornering:0});assert.ok(a.distanceKm>.3);
 const disabled=analyseRide(f.chunks,f.start,f.end,'granted',{...analysisConfig,experimental:false});assert.equal(disabled.score,null);assert.ok(disabled.reasons.includes('calibration_pending'));assert.equal(disabled.counts.braking,null);
 const verified=analyseRide(f.chunks,f.start,f.end,'granted',{...analysisConfig,calibrated:true});assert.equal(verified.score,100);assert.deepEqual(verified.counts,{braking:0,cornering:0});
 f.chunks[0].gps[15][0]=f.chunks[0].gps[14][0];assert.ok(analyseRide(f.chunks,f.start,f.end,'granted',{...analysisConfig,calibrated:true}).reasons.includes('non_monotonic_samples'));
});
test('partial experimental reports retain disconnected GPS overviews and actual recording diagnostics',()=>{
 const f=fixture();f.chunks[0].gps.splice(20,8);f.chunks[0].gps[20][6]=1;
 const a=analyseRide(f.chunks,f.start,f.end,'granted');
 assert.equal(a.scoreReady,true);assert.equal(a.scoringStatus,'experimental');assert.equal(a.counts.braking,0);assert.ok(a.reasons.includes('gps_gap'));assert.ok(a.coveragePercent!<100);
 assert.equal(a.recording!.permission,'granted');assert.equal(a.recording!.maxGpsGapMs,9000);assert.equal(a.recording!.knownSpeedPercent,100);
 assert.ok(a.recording!.motionHz>=25);assert.equal(a.track!.length,2);
 assert.deepEqual(a.track![0].at(-1),f.chunks[0].gps[19].slice(1,3));assert.deepEqual(a.track![1][0],f.chunks[0].gps[20].slice(1,3));
 const large=Array.from({length:12000},(_,i)=>[f.start+i*1000,22+i*.000001,120,5,NaN,0,i%2]);
 const limited=analyseRide([{gps:large,motion:[],gaps:[]}],f.start,f.start+12000000,'gps_only');
 assert.ok(limited.track!.flat().length<=512);assert.equal(limited.recording!.knownSpeedPercent,0);assert.equal(limited.recording!.permission,'gps_only');
});
test('existing reports gain diagnostics without replacing saved advice; overview never persists beyond raw retention',async()=>{
 const pg=await prepareDatabase();try{
 const db:Database={query:async(text,values=[]) => (await pg.query(text,values)).rows as Record<string,unknown>[]},f=fixture();
 await pg.query("INSERT INTO rider_trip(id,user_id,started_at,ended_at,permission,status) VALUES ($1,'test-user',to_timestamp($2/1000.0),to_timestamp($3/1000.0),'granted','complete')",[id,f.start,f.end]);
 await pg.query('INSERT INTO rider_trip_chunk VALUES ($1,0,$2::jsonb)',[id,JSON.stringify(f.chunks[0])]);
 const original=analyseRide(f.chunks,f.start,f.end,'granted',{...analysisConfig,version:'experimental-1',experimental:false});delete original.track;delete original.recording;
 const coach={tips:[{text:'已保存的建議。'}]};
 await pg.query("INSERT INTO rider_trip_report(trip_id,analysis,coach,coach_status) VALUES($1,$2::jsonb,$3::jsonb,'ready')",[id,JSON.stringify(original),JSON.stringify(coach)]);
 const report=await readRideReport(db,id,'test-user');assert.equal((report.analysis as any).recording.permission,'granted');assert.ok((report.analysis as any).track.flat().length>0);assert.deepEqual(report.coach,coach);
 const stored=((await pg.query('SELECT analysis FROM rider_trip_report WHERE trip_id=$1',[id])).rows[0] as {analysis:any}).analysis;
 assert.equal(stored.track,undefined);assert.equal(stored.score,100);assert.equal(stored.scoringStatus,'experimental');assert.deepEqual(stored.events,[]);
 assert.ok(((await readRideReport(db,id,'test-user')).analysis as any).track.flat().length>0);
 await pg.exec("UPDATE rider_trip SET expires_at=now()-interval '1 second'");
 const expired=await readRideReport(db,id,'test-user');assert.deepEqual((expired.analysis as any).track,[]);assert.deepEqual(expired.coach,coach);
 await assert.rejects(()=>readRideReport(db,id,'other'),/not_found/);
 }finally{await pg.close();}
});
test('experimental scoring requires corroboration and sustained movement, never counts stopped phone rotation',()=>{
 const f=fixture();for(const p of f.chunks[0].motion)if(p[0]>=f.start+10000&&p[0]<=f.start+12000){p[1]=5;p[4]=80;}
 f.chunks[0].gps[10][4]=12;f.chunks[0].gps[11][4]=8;f.chunks[0].gps[12][4]=4;
 const a=analyseRide(f.chunks,f.start,f.end,'granted',{...analysisConfig,calibrated:true});assert.equal(a.counts.braking,1);assert.equal(a.counts.cornering,1);assert.ok(a.score!<100);
 const braking=a.events.find(e=>e.type==='braking')!,corner=a.events.find(e=>e.type==='cornering')!;
 assert.ok(braking.measurements!.decelerationMps2!>=analysisConfig.brakeMps2);assert.ok(braking.measurements!.durationMs>=analysisConfig.holdMs);
 assert.ok(corner.measurements!.rotationDegS!>=analysisConfig.cornerDegS);assert.ok(corner.measurements!.durationMs>=analysisConfig.cornerHoldMs);assert.ok(corner.measurements!.speedKmh>=analysisConfig.minimumSpeedMps*3.6);
 for(const p of f.chunks[0].gps)p[4]=0;assert.equal(analyseRide(f.chunks,f.start,f.end,'granted',{...analysisConfig,calibrated:true}).counts.cornering,0);
});
test('revised sensitivity captures moderate sustained braking but ignores milder turning and uncorroborated slowing',()=>{
 const f=fixture();f.chunks[0].gps[10][4]=12;f.chunks[0].gps[11][4]=9.3;f.chunks[0].gps[12][4]=6.6;
 for(const p of f.chunks[0].motion)if(p[0]>=f.start+10000&&p[0]<=f.start+12000){p[1]=2.1;p[4]=40;}
 const old=analyseRide(f.chunks,f.start,f.end,'granted',{...analysisConfig,brakeMps2:3,cornerDegS:35});
 assert.deepEqual(old.counts,{braking:0,cornering:1});
 const current=analyseRide(f.chunks,f.start,f.end,'granted');assert.deepEqual(current.counts,{braking:1,cornering:0});
 assert.ok(current.brakingScore!<100);assert.equal(current.corneringScore,100);
 for(const p of f.chunks[0].motion)p[1]=0;
 assert.equal(analyseRide(f.chunks,f.start,f.end,'granted').counts.braking,0);
 f.chunks[0].gps[11][4]=10.5;f.chunks[0].gps[12][4]=9;
 for(const p of f.chunks[0].motion)p[1]=5;
 assert.equal(analyseRide(f.chunks,f.start,f.end,'granted').counts.braking,0);
});

test('balanced corner observations still ignore milder rotation, sparse jolts and alternating vibration',()=>{
 for(const kind of ['ordinary','jolt','vibration']){
  const f=fixture();for(const p of f.chunks[0].motion)if(p[0]>=f.start+10000&&p[0]<f.start+13000){
   p[4]=kind==='ordinary'?50:kind==='jolt'?((p[0]-f.start)%1000<160?600:0):((p[0]-f.start)/40%2?100:-100);
  }
  const a=analyseRide(f.chunks,f.start,f.end,'granted');assert.equal(a.counts.cornering,0,kind);assert.equal(a.corneringScore,100,kind);
  if(kind==='ordinary')assert.equal(analyseRide(f.chunks,f.start,f.end,'granted',{...analysisConfig,cornerDegS:45}).counts.cornering,1);
 }
});

test('balanced sensitivity admits sustained middle-range turns that the stricter version misses',()=>{
 const strict={...analysisConfig,version:'experimental-5',cornerDegS:65,cornerHoldMs:800,cornerActiveRatio:.8};
 const f=fixture();for(const p of f.chunks[0].motion)if(p[0]>=f.start+10000&&p[0]<f.start+13000)p[4]=58;
 assert.equal(analyseRide(f.chunks,f.start,f.end,'granted',strict).counts.cornering,0);
 const balanced=analyseRide(f.chunks,f.start,f.end,'granted');assert.equal(balanced.counts.cornering,1);assert.equal(balanced.counts.braking,0);
 // The magnitude, hold and active-sample requirements remain stricter than v4;
 // direction coherence, cooldown and quiet rearming are retained from v5.
 assert.ok(analysisConfig.cornerDegS>45&&analysisConfig.cornerDegS<65);
 assert.ok(analysisConfig.cornerHoldMs>400&&analysisConfig.cornerHoldMs<800);
 assert.equal(analysisConfig.cornerCooldownMs,8000);assert.equal(analysisConfig.cornerReleaseMs,2000);
 assert.equal(analysisConfig.brakeMps2,2);assert.equal(analysisConfig.holdMs,400);
});

test('a varying sustained turn can pass without 80 percent of samples, while a short spike still fails',()=>{
 const f=fixture();for(const p of f.chunks[0].motion){const ms=p[0]-f.start;if(ms>=10000&&ms<13000)p[5]=ms%1000<680?80:10;}
 const strict=analyseRide(f.chunks,f.start,f.end,'granted',{...analysisConfig,cornerDegS:65,cornerActiveRatio:.8,cornerHoldMs:800});
 assert.equal(strict.counts.cornering,0);assert.equal(analyseRide(f.chunks,f.start,f.end,'granted').counts.cornering,1);
 for(const p of f.chunks[0].motion){const ms=p[0]-f.start;p[5]=ms>=10000&&ms<13000&&ms%1000<200?250:0;}
 assert.equal(analyseRide(f.chunks,f.start,f.end,'granted').counts.cornering,0);
});

test('corner hold is independent of braking and excludes a brief turn even with frequent GPS',()=>{
 for(const duration of [400,1200]){
  const f=fixture();f.chunks[0].gps=Array.from({length:301},(_,i)=>[f.start+i*200,22.64+i*.000012,120.3,5,8,0,i===0?1:0]);
  for(const p of f.chunks[0].motion)if(p[0]>=f.start+10000&&p[0]<f.start+10000+duration)p[5]=80;
  const a=analyseRide(f.chunks,f.start,f.end,'granted');assert.equal(a.counts.cornering,duration===400?0:1);assert.equal(a.counts.braking,0);
 }
});

test('one long corner with a short dip is counted once; a well-separated coherent turn counts again',()=>{
 const f=fixture();for(const p of f.chunks[0].motion){const ms=p[0]-f.start;if(ms>=10000&&ms<28000&&!(ms>=13000&&ms<14000)||ms>=40000&&ms<43000)p[6]=80;}
 const a=analyseRide(f.chunks,f.start,f.end,'granted'),events=a.events.filter(e=>e.type==='cornering');assert.equal(events.length,2);assert.ok(events[1].at-events[0].at>=analysisConfig.cornerCooldownMs);assert.equal(a.counts.braking,0);
 for(const p of f.chunks[0].gps)p[4]=0;assert.equal(analyseRide(f.chunks,f.start,f.end,'granted').counts.cornering,0);
});

test('gaps and missing speed or motion cannot manufacture events, and insufficient coverage never returns zero counts',()=>{
 const f=fixture();for(const p of f.chunks[0].motion)if(p[0]>=f.start+10000&&p[0]<=f.start+12000){p[1]=5;p[4]=80;}
 f.chunks[0].gps[10][4]=12;f.chunks[0].gps[11][4]=8;f.chunks[0].gps[12][4]=4;
 const observed=analyseRide(f.chunks,f.start,f.end,'granted');assert.equal(observed.scoringStatus,'experimental');assert.deepEqual(observed.counts,{braking:1,cornering:1});
 f.chunks[0].motion=f.chunks[0].motion.filter(p=>p[0]<f.start+10000||p[0]>f.start+12000);
 const missing=analyseRide(f.chunks,f.start,f.end,'granted');assert.equal(missing.scoreReady,true);assert.equal(missing.counts.braking,0);assert.equal(missing.counts.cornering,0);assert.ok(missing.coveragePercent!<100);
 f.chunks[0].gps=f.chunks[0].gps.filter(p=>p[0]>f.start+45000);
 const sparse=analyseRide(f.chunks,f.start,f.end,'granted');assert.equal(sparse.scoreReady,false);assert.equal(sparse.counts.braking,null);assert.equal(sparse.events.length,0);
 const unknown=fixture();for(const p of unknown.chunks[0].gps)p[4]=NaN;assert.equal(analyseRide(unknown.chunks,unknown.start,unknown.end,'granted').scoreReady,false);
 const rotating=fixture();for(const p of rotating.chunks[0].motion)p[4]=100;for(const p of rotating.chunks[0].gps)p[4]=0;
 assert.equal(analyseRide(rotating.chunks,rotating.start,rotating.end,'granted').counts.cornering,0);
});

test('field sensitivity captures a corroborated slowdown without needing a full stop, while keeping corner events identical',()=>{
 const f=fixture();f.chunks[0].gps[10][4]=12;f.chunks[0].gps[11][4]=9.8;f.chunks[0].gps[12][4]=7.6;
 for(const p of f.chunks[0].motion)if(p[0]>=f.start+10000&&p[0]<=f.start+12000){p[1]=1.6;p[4]=80;}
 const previous=analyseRide(f.chunks,f.start,f.end,'granted',{...analysisConfig,version:'experimental-3',brakeMps2:2.5});
 const current=analyseRide(f.chunks,f.start,f.end,'granted');
 assert.equal(previous.counts.braking,0);assert.equal(current.counts.braking,1);assert.ok(current.events.find(e=>e.type==='braking')!.measurements!.speedKmh>0);
 assert.equal(current.version,'experimental-6');assert.equal(current.scoringStatus,'experimental');assert.ok(current.brakingScore!<100);
 assert.deepEqual(current.events.filter(e=>e.type==='cornering'),previous.events.filter(e=>e.type==='cornering'));assert.equal(current.corneringScore,previous.corneringScore);
});

test('lower braking threshold still excludes coasting, vibration without slowing, gentle slowing and interrupted samples',()=>{
 const make=()=>{const f=fixture();f.chunks[0].gps[10][4]=12;f.chunks[0].gps[11][4]=9.8;f.chunks[0].gps[12][4]=7.6;for(const p of f.chunks[0].motion)if(p[0]>=f.start+10000&&p[0]<=f.start+12000)p[1]=1.6;return f;};
 for(const variant of ['coasting','vibration','gentle','gap']){
  const f=make();if(variant==='coasting')for(const p of f.chunks[0].motion)p[1]=0;
  if(variant==='vibration')for(const p of f.chunks[0].gps)p[4]=8;
  if(variant==='gentle'){f.chunks[0].gps[11][4]=10.5;f.chunks[0].gps[12][4]=9;}
  if(variant==='gap')f.chunks[0].gps[11][6]=f.chunks[0].gps[12][6]=1;
  assert.equal(analyseRide(f.chunks,f.start,f.end,'granted').counts.braking,0,variant);
 }
});

test('one sustained braking action counts once and a later separate action can count again',()=>{
 const f=fixture();for(let s=10;s<=14;s++)f.chunks[0].gps[s][4]=20-(s-10)*2.2;
 f.chunks[0].gps[20][4]=12;f.chunks[0].gps[21][4]=9.8;f.chunks[0].gps[22][4]=7.6;
 for(const p of f.chunks[0].motion)if(p[0]>=f.start+10000&&p[0]<=f.start+14000||p[0]>=f.start+20000&&p[0]<=f.start+22000)p[1]=1.6;
 const a=analyseRide(f.chunks,f.start,f.end,'granted');assert.equal(a.counts.braking,2);assert.ok(a.events[1].at-a.events[0].at>=analysisConfig.cooldownMs);
});

test('completed older reports retain their saved counts and advice when sensitivity changes',async()=>{
 const pg=await prepareDatabase();try{
  const db:Database={query:async(text,values=[]) => (await pg.query(text,values)).rows as Record<string,unknown>[]},f=fixture();
  f.chunks[0].gps[10][4]=12;f.chunks[0].gps[11][4]=9.8;f.chunks[0].gps[12][4]=7.6;for(const p of f.chunks[0].motion)if(p[0]>=f.start+10000&&p[0]<=f.start+12000)p[1]=1.6;
  const old=analyseRide(f.chunks,f.start,f.end,'granted',{...analysisConfig,version:'experimental-3',brakeMps2:2.5});delete old.track;
  await pg.query("INSERT INTO rider_trip(id,user_id,started_at,ended_at,permission,status) VALUES ($1,'test-user',to_timestamp($2/1000.0),to_timestamp($3/1000.0),'granted','complete')",[id,f.start,f.end]);
  await pg.query('INSERT INTO rider_trip_chunk VALUES ($1,0,$2::jsonb)',[id,JSON.stringify(f.chunks[0])]);
  const coach={tips:[{category:'maintain',text:'已保存的建議。'}]};await pg.query("INSERT INTO rider_trip_report(trip_id,analysis,coach,coach_status) VALUES ($1,$2::jsonb,$3::jsonb,'ready')",[id,JSON.stringify(old),JSON.stringify(coach)]);
  const saved=await readRideReport(db,id,'test-user');assert.equal(saved.analysis.version,'experimental-3');assert.equal(saved.analysis.counts.braking,0);assert.deepEqual(saved.coach,coach);
  assert.equal(analyseRide(f.chunks,f.start,f.end,'granted').counts.braking,1);assert.ok(saved.analysis.track!.length);
 }finally{await pg.close();}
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
test('coach cites recorded evidence, excludes quality metrics and rejects unsupported or generic advice',async()=>{
 const f=fixture();for(const p of f.chunks[0].motion)p[4]=80;
 const a=analyseRide(f.chunks,f.start,f.end,'granted'),env={GEMINI_ENABLED:'1',GEMINI_API_KEY:'test-only-not-a-credential'};
 const input=coachInput(a);assert.ok(input.observations.length);assert.equal('coveragePercent' in input,false);
 assert.ok(!JSON.stringify(input).includes('latitude'));assert.ok(!JSON.stringify(input).includes(String(f.start)));
 const send=(tip:unknown):typeof fetch=>async()=>new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({tips:[tip]})}]}}]}));
 const valid={category:'cornering',eventRef:1,text:'手機觀測到這次轉向較急，建議入彎前先減速，彎中維持平順操作。'};
 const good=await generateCoach(a,env,send(valid));assert.equal(good.tips[0].eventRef,1);assert.equal(good.version,'event-coach-3');
 for(const tip of [{...valid,eventRef:999},{...valid,eventRef:undefined},{...valid,category:'braking'},{...valid,text:'覆蓋率達 93%，建議保持專注。'}])await assert.rejects(()=>generateCoach(a,env,send(tip)),/coach_invalid_response/);
});

test('history uses server-checked sample order instead of a legacy callback warning',async()=>{
 const pg=await prepareDatabase();try{const db:Database={query:async(t,v=[]) => (await pg.query(t,v)).rows as Record<string,unknown>[]},f=fixture();
 await pg.query("INSERT INTO rider_trip(id,user_id,started_at,ended_at,status,permission,summary) VALUES($1,'test-user',to_timestamp($2/1000.0),to_timestamp($3/1000.0),'complete','granted',$4::jsonb)",[id,f.start,f.end,JSON.stringify({reasons:['non_monotonic_samples'],movingAt:f.start+3000})]);
 await pg.query('INSERT INTO rider_trip_chunk VALUES($1,0,$2::jsonb)',[id,JSON.stringify(f.chunks[0])]);await readRideReport(db,id,'test-user');
 const history=await handleRides(db,'test-user','/api/rides','GET',null) as any;
 assert.ok(!history.trips[0].summary.reasons.includes('non_monotonic_samples'));assert.equal(history.trips[0].summary.movingAt,f.start+3000);
 await pg.query("UPDATE rider_trip_report SET analysis=jsonb_set(analysis,'{reasons}','[\"non_monotonic_samples\"]'::jsonb) WHERE trip_id=$1",[id]);
 assert.ok(((await handleRides(db,'test-user','/api/rides','GET',null)) as any).trips[0].summary.reasons.includes('non_monotonic_samples'));
 }finally{await pg.close();}
});

test('legacy coach refresh is explicit, preserves advice on failure and then caches the grounded version',async()=>{
 const pg=await prepareDatabase();try{const db:Database={query:async(t,v=[]) => (await pg.query(t,v)).rows as Record<string,unknown>[]},f=fixture(),old={tips:[{text:'舊建議。'}]},env={GEMINI_ENABLED:'1',GEMINI_API_KEY:'test-only-not-a-credential'};
 await pg.query("INSERT INTO rider_trip(id,user_id,started_at,ended_at,permission,status) VALUES($1,'test-user',to_timestamp($2/1000.0),to_timestamp($3/1000.0),'granted','complete')",[id,f.start,f.end]);
 await pg.query('INSERT INTO rider_trip_chunk VALUES($1,0,$2::jsonb)',[id,JSON.stringify(f.chunks[0])]);await readRideReport(db,id,'test-user');
 await pg.query("UPDATE rider_trip_report SET coach=$2::jsonb,coach_status='ready' WHERE trip_id=$1",[id,JSON.stringify(old)]);
 let calls=0;const good:typeof fetch=async()=>{calls++;return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({tips:[{category:'maintain',text:'保持平順操作；沒有觀測事件不等於安全保證。'}]})}]}}]});};
 assert.deepEqual((await createRideCoach(db,id,'test-user',{consent:true},env,good)).coach,old);assert.equal(calls,0);
 await assert.rejects(()=>createRideCoach(db,id,'test-user',{consent:true,refresh:true},env,async()=>Response.json({candidates:[]})),/coach_invalid_response/);
 assert.equal((await readRideReport(db,id,'test-user')).coach_status,'ready');assert.deepEqual((await readRideReport(db,id,'test-user')).coach,old);
 const updated=await createRideCoach(db,id,'test-user',{consent:true,refresh:true},env,good);assert.equal((updated.coach as any).version,'event-coach-3');assert.ok(updated.analysis.track.length);
 await createRideCoach(db,id,'test-user',{consent:true,refresh:true},env,good);assert.equal(calls,1);
 }finally{await pg.close();}
});

test('private report lease deduplicates concurrent Gemini requests, retains reports after raw expiry and cascades deletion',async()=>{
 const pg=await prepareDatabase();try{
 const db:Database={query:async(text,values=[]) => (await pg.query(text,values)).rows as Record<string,unknown>[]},f=fixture();
 await pg.query("INSERT INTO rider_trip(id,user_id,started_at,ended_at,permission,status) VALUES ($1,'test-user',to_timestamp($2/1000.0),to_timestamp($3/1000.0),'granted','complete')",[id,f.start,f.end]);
 await pg.query('INSERT INTO rider_trip_chunk VALUES ($1,0,$2::jsonb)',[id,JSON.stringify(f.chunks[0])]);
 let calls=0,release!:()=>void;const send:typeof fetch=async()=>{calls++;await new Promise<void>(r=>release=r);return new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({tips:[{category:'maintain',text:'持續平順操作。'}]})}]}}]}));};
 const env:Env={RIDES_ENABLED:'1',GEMINI_ENABLED:'1',GEMINI_API_KEY:'test-only-not-a-credential'},app=createApp(()=>db,fixtureAuth,send);
 const call=(who:string,method='GET',body?:unknown)=>app.fetch(new Request('https://worker.test/api/rides/'+id+'/'+who,{method,headers:{...writeHeaders,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env);
 const report=await readRideReport(db,id,'test-user');assert.equal((report.analysis as any).scoringStatus,'experimental');
 // Insufficient stored data still fails closed. A healthy prototype can request tips with consent.
 const insufficient={...(report.analysis as any),scoreReady:false,score:null};await pg.query('UPDATE rider_trip_report SET analysis=$2::jsonb WHERE trip_id=$1',[id,JSON.stringify(insufficient)]);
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
