import {HttpError,type Database} from './index';
import {consumeLimit} from './auth';
import {analyseRide} from './rideAnalysis';
import {generateCoach,CoachError,type CoachEnv} from './rideCoach';
import type {Analysis} from './rideAnalysis';
export async function readRideReport(store:Database,id:string,owner:string){
 const trips=await store.query('SELECT started_at,ended_at,status,permission,expires_at>now() AS raw_available FROM rider_trip WHERE id=$1 AND user_id=$2',[id,owner]);
 if(!trips.length)throw new HttpError(404,'not_found');const trip=trips[0];
 if(trip.status==='recording'||!trip.ended_at)throw new HttpError(409,'ride_not_finished');
 let reports=await store.query('SELECT analysis,coach,coach_status FROM rider_trip_report WHERE trip_id=$1',[id]);
 if(!reports.length){
  // Keep a long trip from materializing hundreds of thousands of JS arrays in a Worker.
  const totals=trip.raw_available?await store.query("SELECT coalesce(sum(jsonb_array_length(payload->'motion')),0) AS n FROM rider_trip_chunk WHERE trip_id=$1",[id]):[];
  const capacity=Number(totals[0]?.n)>90000;
  const chunks=trip.raw_available?await store.query(capacity?"SELECT jsonb_build_object('gps',payload->'gps','motion','[]'::jsonb,'gaps',payload->'gaps') AS payload FROM rider_trip_chunk WHERE trip_id=$1 ORDER BY sequence":'SELECT payload FROM rider_trip_chunk WHERE trip_id=$1 ORDER BY sequence',[id]):[];
  const analysis=analyseRide(chunks.map(c=>c.payload) as Parameters<typeof analyseRide>[0],new Date(String(trip.started_at)).getTime(),new Date(String(trip.ended_at)).getTime(),String(trip.permission));
  if(!trip.raw_available)analysis.reasons.push('raw_expired');
  if(capacity){analysis.motionSamples=Number(totals[0].n);analysis.reasons=analysis.reasons.filter(r=>!['motion_rate_low','motion_gap'].includes(r));analysis.reasons.push('analysis_capacity');}
  // SELECT ownership also prevents recreating a report after concurrent whole-trip deletion.
  reports=await store.query(`INSERT INTO rider_trip_report(trip_id,analysis) SELECT id,$3::jsonb FROM rider_trip WHERE id=$1 AND user_id=$2
   ON CONFLICT(trip_id) DO UPDATE SET trip_id=rider_trip_report.trip_id RETURNING analysis,coach,coach_status`,[id,owner,JSON.stringify(analysis)]);
 }
 if(!reports.length)throw new HttpError(404,'not_found');return reports[0];
}
export async function createRideCoach(store:Database,id:string,owner:string,body:unknown,env:CoachEnv,send:typeof fetch){
 if(!body||typeof body!=='object'||(body as {consent?:boolean}).consent!==true)throw new HttpError(400,'coach_consent_required');
 const report=await readRideReport(store,id,owner);if(report.coach_status==='ready')return report;
 const a=report.analysis as Analysis;
 if(!a.scoreReady||a.reasons.length)throw new HttpError(422,'coach_data_insufficient');
 if(env.GEMINI_ENABLED!=='1'||!env.GEMINI_API_KEY)throw new HttpError(503,'coach_not_configured');
 // Atomic expiring lease gives double taps and multiple Worker instances a single caller.
 const claimed=await store.query(`UPDATE rider_trip_report SET coach_status='pending',lease_until=now()+interval '90 seconds',updated_at=now()
  WHERE trip_id=$1 AND coach_status<>'ready' AND (lease_until IS NULL OR lease_until<now())
  AND EXISTS(SELECT 1 FROM rider_trip WHERE id=$1 AND user_id=$2) RETURNING trip_id`,[id,owner]);
 if(!claimed.length)throw new HttpError(409,'coach_in_progress');
 try{
  // Conservative application budgets, not claims about Google's free allowance.
  const day=new Date().toISOString().slice(0,10),month=day.slice(0,7);
  for(const [key,window,max] of [['coach-user:'+owner+':'+day,86400,10],['coach-project:'+day,86400,100],['coach-project:'+month,32*86400,2000]] as const){if(!(await consumeLimit(store,key,{window,max})).allowed)throw new CoachError('coach_quota_exceeded');}
  const coach=await generateCoach(a,env,send);
  const saved=await store.query(`UPDATE rider_trip_report SET coach=$3::jsonb,coach_status='ready',lease_until=NULL,updated_at=now() WHERE trip_id=$1
   AND EXISTS(SELECT 1 FROM rider_trip WHERE id=$1 AND user_id=$2) RETURNING analysis,coach,coach_status`,[id,owner,JSON.stringify(coach)]);
  if(!saved.length)throw new HttpError(404,'not_found');return saved[0];
 }catch(error){
  const quota=error instanceof CoachError&&error.code==='coach_quota_exceeded';
  await store.query("UPDATE rider_trip_report SET coach_status=$2,lease_until=NULL,updated_at=now() WHERE trip_id=$1 AND coach_status='pending'",[id,quota?'quota':'unavailable']);
  if(error instanceof HttpError)throw error;
  throw new HttpError(quota?429:503,error instanceof CoachError?error.code:'coach_unavailable');
 }
}
