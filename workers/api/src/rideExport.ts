import {HttpError,type Database} from './index';
import {consumeLimit} from './auth';
import {readRideReport} from './rideReport';
import {rideId} from './rides';
import {reportFont,ridePdf,type PdfEnv} from './ridePdf';
import {authMailEnabled,sendReportMail,type AuthMailEnv} from './authMail';

export async function exportRide(store:Database,owner:string,id:string,action:'pdf'|'email',body:unknown,env:PdfEnv&AuthMailEnv,send:typeof fetch=fetch,fontLoader=reportFont){
 rideId(id);
 // Check ownership before exposing a recipient or spending any mail quota.
 const trip=(await store.query('SELECT started_at,ended_at,status FROM rider_trip WHERE id=$1 AND user_id=$2',[id,owner]))[0];
 if(!trip)throw new HttpError(404,'not_found');
 if(trip.status==='recording'||!trip.ended_at)throw new HttpError(409,'ride_not_finished');
 let email='';
 if(action==='email'){
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>k!=='consent')||(body as {consent?:boolean}).consent!==true)throw new HttpError(400,'report_mail_consent_required');
  const user=(await store.query('SELECT email,email_verified FROM auth_user WHERE id=$1',[owner]))[0];
  if(user?.email_verified!==true||typeof user.email!=='string')throw new HttpError(403,'report_email_unverified');
  if(!authMailEnabled(env))throw new HttpError(503,'auth_mail_not_configured');
  email=user.email;
  for(const [key,window,max]of [['ride-mail-user:'+owner,3600,5],['ride-mail-trip:'+id,600,1]] as const)
   if(!(await consumeLimit(store,key,{window,max})).allowed)throw new HttpError(429,'report_mail_rate_limit');
 }else if(!(await consumeLimit(store,'ride-pdf:'+owner,{window:60,max:10})).allowed)throw new HttpError(429,'report_export_rate_limit');
 const report=await readRideReport(store,id,owner);
 const pdf=ridePdf(await fontLoader(env),trip as {started_at:unknown;ended_at:unknown;status:unknown},report as {analysis:unknown;coach?:unknown;coach_status?:unknown});
 if(action==='pdf')return pdf;
 // No automatic retry: an interrupted response might already have delivered mail.
 await sendReportMail(env,store,email,pdf,send);
 return {accepted:true};
}
