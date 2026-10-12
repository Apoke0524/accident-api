import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateCoach,CoachError} from '../src/rideCoach';
import {analysisConfig,type Analysis} from '../src/rideAnalysis';
import {createRideCoach} from '../src/rideReport';
import {prepareDatabase} from './fixtures';
import type {Database} from '../src/index';
const env={GEMINI_ENABLED:'1',GEMINI_API_KEY:'test-only-not-a-credential'};
const analysis:Analysis={version:analysisConfig.version,durationSeconds:600,distanceKm:4,gpsSamples:600,motionSamples:15000,reasons:[],scoreReady:true,score:88,brakingScore:90,corneringScore:86,events:[],counts:{braking:1,cornering:1},scoringStatus:'experimental',coveragePercent:95,recording:{permission:'granted',maxGpsGapMs:1000,maxMotionGapMs:40,motionHz:25,knownSpeedPercent:100}};
const good=()=>new Response(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({tips:[{category:'maintain',text:'手機觀測僅供參考，請持續保持平順操作。'}]})}]}}]}));

test('provider rejection exposes only a fixed reason, never provider text or credentials',async()=>{
 for(const [message,reason] of [['User location is not supported for the API use.','region_unavailable'],['API key not valid: confidential-value','credential_rejected'],['Unknown name store','unsupported_store']]){
  await assert.rejects(()=>generateCoach(analysis,env,async()=>new Response(JSON.stringify({error:{message}}),{status:400})),error=>{
   assert.ok(error instanceof CoachError);assert.equal(error.code,'coach_unavailable');assert.equal(error.reason,reason);assert.equal(error.upstreamStatus,400);assert.equal(error.message,'coach_unavailable');assert.ok(!error.message.includes(message));return true;
  });
 }
 await assert.rejects(()=>generateCoach(analysis,env,async()=>new Response('x'.repeat(20000),{status:400})),error=>error instanceof CoachError&&error.reason==='invalid_request');
});

test('timeouts and incomplete model output remain distinct and never produce fabricated advice',async()=>{
 await assert.rejects(()=>generateCoach(analysis,env,async()=>{throw new DOMException('timed out','TimeoutError');}),error=>error instanceof CoachError&&error.reason==='network_timeout');
 await assert.rejects(()=>generateCoach(analysis,env,async()=>new Response(JSON.stringify({candidates:[{finishReason:'MAX_TOKENS',content:{parts:[{text:'{"tips":['}]}}]}))),error=>error instanceof CoachError&&error.reason==='truncated');
});

test('a rejected provider request restores only its reservations, unlocks retry and caches a successful report',async()=>{
 const pg=await prepareDatabase();try{
  const db:Database={query:async(text,values=[]) => (await pg.query(text,values)).rows as Record<string,unknown>[]},id='504800f8-50b3-4ae1-819f-7ba0f67855cb';
  await pg.query("INSERT INTO rider_trip(id,user_id,started_at,ended_at,permission,status) VALUES($1,'test-user',now()-interval '10 minutes',now(),'granted','complete')",[id]);
  await pg.query('INSERT INTO rider_trip_report(trip_id,analysis) VALUES($1,$2::jsonb)',[id,JSON.stringify(analysis)]);
  await assert.rejects(()=>createRideCoach(db,id,'test-user',{consent:true},env,async()=>new Response(JSON.stringify({error:{message:'User location is not supported for the API use.'}}),{status:400})),/coach_unavailable/);
  const buckets=(await pg.query<{count:number}>('SELECT count FROM auth_rate_limit')).rows;assert.equal(buckets.length,3);assert.ok(buckets.every(row=>row.count===0));
  const failed=(await pg.query<{coach_status:string;lease_until:null;analysis:Analysis}>('SELECT coach_status,lease_until,analysis FROM rider_trip_report WHERE trip_id=$1',[id])).rows[0];assert.equal(failed.coach_status,'unavailable');assert.equal(failed.lease_until,null);assert.equal(failed.analysis.score,88);
  let calls=0;const send:typeof fetch=async()=>{calls++;return good();};
  assert.equal((await createRideCoach(db,id,'test-user',{consent:true},env,send)).coach_status,'ready');
  assert.equal((await createRideCoach(db,id,'test-user',{consent:true},env,send)).coach_status,'ready');assert.equal(calls,1);
  assert.ok((await pg.query<{count:number}>('SELECT count FROM auth_rate_limit')).rows.every(row=>row.count===1));
 }finally{await pg.close();}
});
