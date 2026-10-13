import {HttpError,type Database} from './index';
import {consumeLimit} from './auth';
import {analyseRide,analysisConfig,locateEvents} from './rideAnalysis';
import {generateCoach,coachVersion,CoachError,type CoachEnv} from './rideCoach';
import type {Analysis} from './rideAnalysis';
// Database drivers may return Date objects; String(Date) would drop milliseconds.
const time=(value:unknown)=>value instanceof Date?value.getTime():new Date(String(value)).getTime();
export async function readRideReport(store:Database,id:string,owner:string){
 const trips=await store.query('SELECT started_at,ended_at,status,permission,expires_at>now() AS raw_available FROM rider_trip WHERE id=$1 AND user_id=$2',[id,owner]);
 if(!trips.length)throw new HttpError(404,'not_found');const trip=trips[0];
 if(trip.status==='recording'||!trip.ended_at)throw new HttpError(409,'ride_not_finished');
 let reports=await store.query('SELECT analysis,coach,coach_status FROM rider_trip_report WHERE trip_id=$1',[id]);
 let track:Analysis['track'],eventPositions:Analysis['events']|undefined;
 const saved=reports[0]?.analysis as Analysis|undefined;
 const refresh=reports.length&&trip.raw_available&&saved?.version!==analysisConfig.version&&!saved?.scoreReady;
 const enrich=reports.length&&trip.raw_available&&!saved?.recording;
 if(!reports.length||enrich||refresh){
  // Keep a long trip from materializing hundreds of thousands of JS arrays in a Worker.
  const totals=trip.raw_available?await store.query("SELECT coalesce(sum(jsonb_array_length(payload->'motion')),0) AS n FROM rider_trip_chunk WHERE trip_id=$1",[id]):[];
  const capacity=Number(totals[0]?.n)>90000;
  const chunks=trip.raw_available?await store.query(capacity?"SELECT jsonb_build_object('gps',payload->'gps','motion','[]'::jsonb,'gaps',payload->'gaps') AS payload FROM rider_trip_chunk WHERE trip_id=$1 ORDER BY sequence":'SELECT payload FROM rider_trip_chunk WHERE trip_id=$1 ORDER BY sequence',[id]):[];
  const analysis=analyseRide(chunks.map(c=>c.payload) as Parameters<typeof analyseRide>[0],time(trip.started_at),time(trip.ended_at),String(trip.permission));
  track=analysis.track;delete analysis.track; // Raw locations keep the existing 10-day lifetime; never cache the overview.
  if(!trip.raw_available)analysis.reasons.push('raw_expired');
  if(capacity){analysis.motionSamples=Number(totals[0].n);if(analysis.recording){analysis.recording.motionHz=Math.round(analysis.motionSamples/Math.max(1,analysis.durationSeconds)*10)/10;analysis.recording.maxMotionGapMs=null;}analysis.reasons=analysis.reasons.filter(r=>!['motion_rate_low','motion_gap'].includes(r));analysis.reasons.push('analysis_capacity');}
  // Upgrade previously gated reports while raw data exists; preserve already saved advice.
  if(refresh||enrich)reports=await store.query(`UPDATE rider_trip_report SET analysis=(analysis - 'track') || $3::jsonb,updated_at=now() WHERE trip_id=$1
   AND EXISTS(SELECT 1 FROM rider_trip WHERE id=$1 AND user_id=$2) RETURNING analysis,coach,coach_status`,[id,owner,JSON.stringify(refresh?analysis:{recording:analysis.recording})]);
  // SELECT ownership also prevents recreating a report after concurrent whole-trip deletion.
  else reports=await store.query(`INSERT INTO rider_trip_report(trip_id,analysis) SELECT id,$3::jsonb FROM rider_trip WHERE id=$1 AND user_id=$2
   ON CONFLICT(trip_id) DO UPDATE SET trip_id=rider_trip_report.trip_id RETURNING analysis,coach,coach_status`,[id,owner,JSON.stringify(analysis)]);
 }else if(trip.raw_available){
  const chunks=await store.query("SELECT jsonb_build_object('gps',payload->'gps','motion','[]'::jsonb,'gaps','[]'::jsonb) AS payload FROM rider_trip_chunk WHERE trip_id=$1 ORDER BY sequence",[id]);
  track=analyseRide(chunks.map(c=>c.payload) as Parameters<typeof analyseRide>[0],time(trip.started_at),time(trip.ended_at),String(trip.permission)).track;
  eventPositions=locateEvents(saved?.events||[],chunks.flatMap(c=>(c.payload as {gps:number[][]}).gps));
 }
 if(!reports.length)throw new HttpError(404,'not_found');return {coach:reports[0].coach,coach_status:reports[0].coach_status,analysis:{...(reports[0].analysis as Analysis),...(eventPositions?{events:eventPositions}:{}),track:track||[]}};
}
export async function createRideCoach(store:Database,id:string,owner:string,body:unknown,env:CoachEnv,send:typeof fetch){
 if(!body||typeof body!=='object'||(body as {consent?:boolean}).consent!==true)throw new HttpError(400,'coach_consent_required');
 const report=await readRideReport(store,id,owner);const upgrade=(body as {refresh?:boolean}).refresh===true&&(report.coach as {version?:string}|null)?.version!==coachVersion;if(report.coach_status==='ready'&&!upgrade)return report;
 const a=report.analysis as Analysis;
 if(!a.scoreReady)throw new HttpError(422,'coach_data_insufficient');
 if(env.GEMINI_ENABLED!=='1'||!env.GEMINI_API_KEY)throw new HttpError(503,'coach_not_configured');
 // Atomic expiring lease gives double taps and multiple Worker instances a single caller.
 const claimed=await store.query(`UPDATE rider_trip_report SET coach_status='pending',lease_until=now()+interval '90 seconds',updated_at=now()
  WHERE trip_id=$1 AND (coach_status<>'ready' OR ($3::boolean AND coalesce(coach->>'version','')<>$4)) AND (lease_until IS NULL OR lease_until<now())
  AND EXISTS(SELECT 1 FROM rider_trip WHERE id=$1 AND user_id=$2) RETURNING trip_id`,[id,owner,upgrade,coachVersion]);
 if(!claimed.length)throw new HttpError(409,'coach_in_progress');
 const charged:string[]=[];
 try{
  // Conservative application budgets, not claims about Google's free allowance.
  const day=new Date().toISOString().slice(0,10),month=day.slice(0,7);
  for(const [key,window,max] of [['coach-user:'+owner+':'+day,86400,10],['coach-project:'+day,86400,100],['coach-project:'+month,32*86400,2000]] as const){if(!(await consumeLimit(store,key,{window,max})).allowed)throw new CoachError('coach_quota_exceeded');charged.push(key);}
  const coach=await generateCoach(a,env,send);
  const saved=await store.query(`UPDATE rider_trip_report SET coach=$3::jsonb,coach_status='ready',lease_until=NULL,updated_at=now() WHERE trip_id=$1
   AND EXISTS(SELECT 1 FROM rider_trip WHERE id=$1 AND user_id=$2) RETURNING analysis,coach,coach_status`,[id,owner,JSON.stringify(coach)]);
  if(!saved.length)throw new HttpError(404,'not_found');return {coach:saved[0].coach,coach_status:saved[0].coach_status,analysis:{...a,track:a.track||[]}};
 }catch(error){
  // A rejected request never generated tokens; restore only this call's reservations.
  if(error instanceof CoachError&&error.upstreamStatus===400){for(const key of charged){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));const bucket=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');await store.query('UPDATE auth_rate_limit SET count=greatest(0,count-1) WHERE key=$1',[bucket]);}}
  // Only fixed diagnostic categories; never log a trip, prompt, provider text or credentials.
  console.warn('Ride coach provider failure',JSON.stringify({code:error instanceof CoachError?error.code:'coach_unavailable',reason:error instanceof CoachError?error.reason:'internal',upstreamStatus:error instanceof CoachError?error.upstreamStatus:undefined}));
  const quota=error instanceof CoachError&&error.code==='coach_quota_exceeded';
  await store.query("UPDATE rider_trip_report SET coach_status=$2,lease_until=NULL,updated_at=now() WHERE trip_id=$1 AND coach_status='pending'",[id,report.coach?'ready':quota?'quota':'unavailable']);
  if(error instanceof HttpError)throw error;
  throw new HttpError(quota?429:503,error instanceof CoachError?error.code:'coach_unavailable');
 }
}
