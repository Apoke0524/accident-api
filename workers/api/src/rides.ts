import {HttpError,type Database} from './index';
import {readRideReport,createRideCoach} from './rideReport';
import type {CoachEnv} from './rideCoach';
import {roadEvidence} from './rideContext';
const fail=()=>{throw new HttpError(400,'invalid_ride_request');};
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:fail();
export function rideId(v:unknown):string {if(typeof v!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v))return fail();return v.toLowerCase();}
export function rideStart(v:unknown,now=Date.now()){
 const b=object(v);if(!finite(b.startedAt)||Math.abs(now-b.startedAt)>300000||typeof b.permission!=='string'||!['granted','denied','unsupported','gps_only'].includes(b.permission))return fail();
 return {id:rideId(b.id),startedAt:b.startedAt,permission:b.permission as string};
}
const gapReasons=['gps_invalid','gps_jump','gps_gap','background_interruption','foreground_resume','page_exit','buffer_full'];
export function rideChunk(v:unknown,start:number,now=Date.now()){
 const b=object(v);if(!Number.isInteger(b.sequence)||Number(b.sequence)<0||Number(b.sequence)>479||!Array.isArray(b.gps)||!Array.isArray(b.motion)||!Array.isArray(b.gaps)||b.gps.length>120||b.motion.length>900||b.gaps.length>20||!b.gps.length&&!b.motion.length&&!b.gaps.length)return fail();
 const time=(t:unknown)=>finite(t)&&t>=start&&t<=Math.min(now+1000,start+4*3600000);
 let last=-1;
 const gps=b.gps.map((p:unknown)=>{if(!Array.isArray(p)||p.length!==7||!time(p[0])||p[0]<=last||!finite(p[1])||Math.abs(p[1])>90||!finite(p[2])||Math.abs(p[2])>180||!finite(p[3])||p[3]<0||p[3]>50||p[4]!==null&&(!finite(p[4])||p[4]<0||p[4]>60)||p[5]!==null&&(!finite(p[5])||p[5]<0||p[5]>=360)||typeof p[6]!=='boolean')return fail();last=p[0];return [...p];});
 last=-1;
 const motion=b.motion.map((p:unknown)=>{if(!Array.isArray(p)||p.length!==7||!time(p[0])||p[0]<=last||!p.slice(1).every(finite)||!p.slice(1,4).every(n=>Math.abs(n)<=200)||!p.slice(4).every(n=>Math.abs(n)<=2000))return fail();last=p[0];return [...p];});
 const gaps=b.gaps.map((g:unknown)=>{const x=object(g);if(!time(x.at)||typeof x.reason!=='string'||!gapReasons.includes(x.reason))return fail();return {at:x.at,reason:x.reason};});
 if(b.roads!==undefined&&(!Array.isArray(b.roads)||b.roads.length>gps.length))return fail();
 const seen=new Set<number>();const roads=(b.roads as unknown[]|undefined)?.map(value=>{const r=roadEvidence(value,gps);if(!r||seen.has(r.at))return fail();seen.add(r.at);return r;});
 return {sequence:Number(b.sequence),payload:{gps,motion,gaps,...(roads?.length?{roads}: {})}};
}
export function rideFinish(v:unknown,start:number,now=Date.now()){
 const b=object(v),s=object(b.summary);
 if(!finite(b.endedAt)||b.endedAt<start||b.endedAt>now+1000||b.endedAt>start+4*3600000||typeof b.reason!=='string'||!['manual','arrived','duration_limit','page_exit','buffer_full'].includes(b.reason))return fail();
 const summary:Record<string,unknown>={schemaVersion:1,configStatus:'provisional-not-calibrated',scoreReady:false,score:null,reason:b.reason};
 for(const k of ['observedSeconds','motionSamples','validMotionSamples','motionHz','validMotionRatio','gpsSamples','validGpsSamples','maxMotionGapMs','maxGpsGapMs','rejectedGps']){if(!finite(s[k])||s[k]<0||s[k]>1e9)return fail();summary[k]=s[k];}
 if(s.movingAt!==null&&(!finite(s.movingAt)||s.movingAt<start||s.movingAt>b.endedAt)||typeof s.backgroundInterrupted!=='boolean'||!Array.isArray(s.reasons)||s.reasons.length>12||!s.reasons.every(r=>typeof r==='string'&&['observation_too_short','motion_rate_low','motion_fields_missing','motion_gap','gps_insufficient','gps_gap','background_interruption','non_monotonic_samples'].includes(r)))return fail();
 summary.movingAt=s.movingAt;summary.backgroundInterrupted=s.backgroundInterrupted;summary.reasons=s.reasons;
 return {endedAt:b.endedAt,status:['page_exit','buffer_full','duration_limit'].includes(String(b.reason))?'interrupted':'complete',summary};
}
export async function cleanupRides(store:Database){
 // Raw GPS AND motion expire together, including abandoned sessions.
 await store.query('DELETE FROM rider_trip_chunk WHERE trip_id IN (SELECT id FROM rider_trip WHERE expires_at <= now())');
 await store.query("UPDATE rider_trip SET status='interrupted' WHERE status='recording' AND created_at < now()-interval '4 hours'");
}
export async function handleRides(store:Database,owner:string,path:string,method:string,body:unknown,env:CoachEnv={},send:typeof fetch=fetch){
 if(path==='/api/rides'){
  // Completed server analysis checks accepted samples. Prefer it over the old callback probe.
  if(method==='GET')return {trips:await store.query(`SELECT t.id,t.started_at,t.ended_at,t.expires_at,t.status,t.permission,
   CASE WHEN r.analysis IS NOT NULL THEN coalesce(t.summary,'{}'::jsonb)||jsonb_build_object('reasons',r.analysis->'reasons','distanceKm',r.analysis->'distanceKm','durationSeconds',r.analysis->'durationSeconds','score',r.analysis->'score','scoreReady',r.analysis->'scoreReady') ELSE t.summary END AS summary
   FROM rider_trip t LEFT JOIN rider_trip_report r ON r.trip_id=t.id WHERE t.user_id=$1 ORDER BY t.created_at DESC LIMIT 30`,[owner])};
  if(method!=='POST')throw new HttpError(405,'method_not_allowed');
  const b=rideStart(body);
  const rows=await store.query(`INSERT INTO rider_trip(id,user_id,started_at,permission) VALUES ($1,$2,to_timestamp($3/1000.0),$4)
   ON CONFLICT(id) DO UPDATE SET id=rider_trip.id WHERE rider_trip.user_id=$2 AND rider_trip.started_at=to_timestamp($3/1000.0) AND rider_trip.permission=$4
   RETURNING id,expires_at`,[b.id,owner,b.startedAt,b.permission]);
  if(!rows.length)throw new HttpError(409,'ride_conflict');return rows[0];
 }
 const match=/^\/api\/rides\/([^/]+)(?:\/(chunks|finish|report|coach))?$/.exec(path);if(!match)throw new HttpError(404,'not_found');
 const id=rideId(match[1]);
 const rows=await store.query('SELECT id,started_at,ended_at,expires_at,status,permission,summary,expires_at>now() AS raw_available FROM rider_trip WHERE id=$1 AND user_id=$2',[id,owner]);
 if(!rows.length)throw new HttpError(404,'not_found');const trip=rows[0];
 if(match[2]==='report'&&method==='GET')return readRideReport(store,id,owner);
 if(match[2]==='coach'&&method==='POST')return createRideCoach(store,id,owner,body,env,send);
 if(['report','coach'].includes(match[2]))throw new HttpError(405,'method_not_allowed');
 if(!match[2]&&method==='DELETE'){await store.query('DELETE FROM rider_trip WHERE id=$1 AND user_id=$2',[id,owner]);return {deleted:true};}
 if(!match[2]&&method==='GET')return {...trip,chunks:trip.raw_available?await store.query("SELECT sequence,jsonb_build_object('gps',payload->'gps','motionCount',jsonb_array_length(payload->'motion')) AS payload FROM rider_trip_chunk WHERE trip_id=$1 ORDER BY sequence",[id]):[]};
 if(method!=='POST'||!match[2])throw new HttpError(405,'method_not_allowed');
 if(!trip.raw_available)throw new HttpError(410,'ride_expired');
 const start=new Date(trip.started_at as string).getTime();
 if(match[2]==='finish'){
  const b=rideFinish(body,start);
  const changed=await store.query(`UPDATE rider_trip SET ended_at=to_timestamp($3/1000.0),status=$4,summary=$5::jsonb WHERE id=$1 AND user_id=$2 AND
   (status='recording' OR (ended_at=to_timestamp($3/1000.0) AND summary=$5::jsonb)) RETURNING id`,[id,owner,b.endedAt,b.status,JSON.stringify(b.summary)]);
  if(!changed.length)throw new HttpError(409,'ride_closed');await readRideReport(store,id,owner);return {saved:true};
 }
 const b=rideChunk(body,start);
 if(trip.permission!=='granted'&&b.payload.motion.length)throw new HttpError(400,'motion_not_authorized');
 // A chunk's local order isn't enough: reject overlap across earlier accepted sequences.
 const prior=await store.query(`SELECT
  (SELECT payload->'gps'->-1->>0 FROM rider_trip_chunk WHERE trip_id=$1 AND sequence<$2 AND jsonb_array_length(payload->'gps')>0 ORDER BY sequence DESC LIMIT 1) AS gps_at,
  (SELECT payload->'motion'->-1->>0 FROM rider_trip_chunk WHERE trip_id=$1 AND sequence<$2 AND jsonb_array_length(payload->'motion')>0 ORDER BY sequence DESC LIMIT 1) AS motion_at`,[id,b.sequence]);
 if(b.payload.gps.length&&prior[0]?.gps_at!==null&&Number(prior[0]?.gps_at)>=Number(b.payload.gps[0][0])||b.payload.motion.length&&prior[0]?.motion_at!==null&&Number(prior[0]?.motion_at)>=Number(b.payload.motion[0][0]))throw new HttpError(409,'ride_chunk_conflict');
 const saved=await store.query(`INSERT INTO rider_trip_chunk(trip_id,sequence,payload)
  SELECT id,$3,$4::jsonb FROM rider_trip WHERE id=$1 AND user_id=$2 AND status='recording' AND expires_at>now()
  AND ($3=0 OR EXISTS(SELECT 1 FROM rider_trip_chunk WHERE trip_id=$1 AND sequence=$3-1))
  ON CONFLICT(trip_id,sequence) DO UPDATE SET payload=rider_trip_chunk.payload WHERE rider_trip_chunk.payload=EXCLUDED.payload RETURNING sequence`,[id,owner,b.sequence,JSON.stringify(b.payload)]);
 if(!saved.length)throw new HttpError(409,'ride_chunk_conflict');return {saved:true,sequence:b.sequence};
}
