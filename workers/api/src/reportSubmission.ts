import {consumeLimit} from './auth';
import {HttpError,type Database,reportBody} from './index';
import {hash} from './photos';

export async function protectReport(store:Database,owner:string,ip:string,body:ReturnType<typeof reportBody>){
 const duplicate=await store.query(`SELECT id FROM auth_reports WHERE user_id=$1 AND accident_type=$2
  AND round(latitude::numeric,5)=$3::numeric AND round(longitude::numeric,5)=$4::numeric
  AND created_at>now()-interval '2 minutes' LIMIT 1`,[owner,body.type,body.latitude.toFixed(5),body.longitude.toFixed(5)]);
 if(duplicate.length)throw new HttpError(409,'report_duplicate');
 for(const [key,max]of [['report-user:'+owner,5],['report-ip:'+ip,20]] as const){
  if(!(await consumeLimit(store,key,{window:60,max})).allowed)throw new HttpError(429,'report_rate_limited');
 }
 // A unique server fingerprint also prevents parallel submissions from bypassing
 // the preflight duplicate check. Provider credentials and free text aren't keys.
 return hash(new TextEncoder().encode([owner,body.type,body.latitude.toFixed(5),body.longitude.toFixed(5),Math.floor(Date.now()/120000)].join(':')));
}
