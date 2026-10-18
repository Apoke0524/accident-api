import {HttpError,limitedBody,reportId,type Database,type Env} from './index';
import {consumeLimit,type AuthFactory,type Identity} from './auth';
import {imageKey} from './photos';

const stages=['none','accepted','processing','closed'];
const rank=(s:unknown)=>stages.indexOf(String(s));
export const governmentEnabled=(env:Env)=>env.GOVERNMENT_DEMO_ENABLED==='1';
export const demoJoin=" LEFT JOIN government_report_progress gp ON gp.report_id=r.id ";
export const demoVisible=" AND coalesce(gp.stage,'none')<>'closed' ";
export const demoColumns=`,coalesce(gp.stage,'none') AS "demoStage",gp.updated_at AS "demoUpdatedAt",
 (SELECT coalesce(jsonb_agg(x ORDER BY x.id DESC),'[]'::jsonb) FROM
  (SELECT e.id,e.public_message AS text,e.created_at AS at FROM government_report_events e
   WHERE e.report_id=r.id AND e.public_message<>'' ORDER BY e.id DESC LIMIT 20) x) AS "demoMessages"`;
export function publicProgress(row:Record<string,unknown>){
 if(!('demoStage' in row))return row;
 const {demoStage,demoUpdatedAt,demoMessages,...rest}=row;
 return {...rest,progress:{mode:'demo',stage:demoStage||'none',updatedAt:demoUpdatedAt||null,messages:demoMessages||[]}};
}
const catalog=` FROM report_catalog r LEFT JOIN report_moderation m ON m.report_id=r.id
 LEFT JOIN government_report_source s ON s.id=r.id ${demoJoin}`;
const latestModerationAction="(SELECT e.action FROM report_moderation_events e WHERE e.report_id=r.id ORDER BY e.id DESC LIMIT 1)";
const ownerRemoved="(coalesce(m.status,'active')='resolved' AND coalesce("+latestModerationAction+",'')='owner_resolved')";
const overview=`SELECT r.id,r.type,r.description,r.created_at AS "createdAt",r.expires_at AS "expiresAt",
 r.latitude,r.longitude,s.location_name AS location,s.situation,coalesce(m.status,'active') AS "moderationStatus",
 coalesce(m.vote_count,0) AS "resolutionVotes",coalesce(gp.stage,'none') AS stage,coalesce(gp.revision,0) AS revision,
 gp.updated_at AS "updatedAt",gp.before_close AS "beforeClose",gp.closed_by AS "closedBy",
 (r.photo_key IS NOT NULL AND r.photo_key<>'') OR (r.image_url IS NOT NULL AND r.image_url<>'') AS "hasPhoto",
 government_address_region(s.location_name) AS region,
 ${latestModerationAction} AS "moderationAction"`;
function present(row:Record<string,unknown>,admin:boolean){
 const current=Boolean(row.expiresAt&&new Date(row.expiresAt as string).getTime()>Date.now());
 const closed=row.stage==='closed',hidden=row.moderationStatus==='resolved'||row.moderationStatus==='pending'||closed;
 const {closedBy,moderationAction,moderationStatus,...rest}=row;
 return {...rest,visibility:hidden?'removed':current?'current':'earlier',removalSource:
  moderationStatus==='pending'?'pending':moderationStatus==='resolved'?(moderationAction||'moderation_resolved'):closed?'demo_closed':null,
  ...(admin?{closedBy,moderationStatus}:{}),mode:'demo'};
}
async function adminIdentity(store:Database,auth:ReturnType<AuthFactory>,request:Request){
 const identity=await auth.api.getSession({headers:request.headers,query:{disableCookieCache:true}});
 if(!identity)throw new HttpError(401,'government_sign_in_required');
 if(!(await store.query('SELECT user_id FROM government_demo_admin WHERE user_id=$1',[identity.user.id])).length)throw new HttpError(403,'government_admin_required');
 return identity;
}
async function body(request:Request){try{const value=JSON.parse(new TextDecoder().decode(await limitedBody(request,8192)));if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value as Record<string,unknown>;}catch(e){if(e instanceof HttpError)throw e;throw new HttpError(400,'invalid_government_request');}}
function text(b:Record<string,unknown>,key:string,max:number){const v=b[key]??'';if(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v))throw new HttpError(400,'invalid_government_request');return v.trim();}
function cursor(url:URL,key:string){const value=url.searchParams.get(key);return value?reportId(value):null;}

export async function updateProgress(store:Database,id:number,actor:string,b:Record<string,unknown>,undo=false){
 if(!Number.isSafeInteger(b.revision)||Number(b.revision)<0)throw new HttpError(400,'invalid_government_revision');
 if(Object.keys(b).some(k=>!['revision','stage','internalNote','publicMessage','reason'].includes(k)))throw new HttpError(400,'invalid_government_request');
 const note=text(b,'internalNote',1000),message=text(b,'publicMessage',1000),reason=text(b,'reason',500);
 if(undo&&!reason)throw new HttpError(400,'correction_reason_required');
 if(!undo&&(typeof b.stage!=='string'||!stages.includes(b.stage)))throw new HttpError(400,'invalid_government_stage');
 const rows=await store.query(`SELECT r.id,coalesce(m.status,'active') AS status,gp.stage,gp.revision,gp.closed_by,${latestModerationAction} AS "moderationAction" ${catalog} WHERE r.id=$1 AND coalesce(m.status,'active')<>'pending'`,[id]);
 if(!rows.length)throw new HttpError(404,'report_not_found');
 const previous=rows[0],old=String(previous.stage||'none');
 if(Number(previous.revision||0)!==b.revision)throw new HttpError(409,'government_revision_conflict');
 if(undo){if(old!=='closed'||previous.closed_by!==actor)throw new HttpError(409,'government_cannot_undo');}
 else if((previous.status!=='active'&&!(previous.status==='resolved'&&previous.moderationAction==='owner_resolved'))||old==='closed')throw new HttpError(409,'report_not_public');
 else if(rank(b.stage)<rank(old)||b.stage===old&&!note&&!message)throw new HttpError(409,'government_stage_conflict');
 await store.query(`INSERT INTO report_moderation(report_id) SELECT id FROM report_catalog WHERE id=$1 ON CONFLICT DO NOTHING`,[id]);
 await store.query(`INSERT INTO government_report_progress(report_id) VALUES($1) ON CONFLICT DO NOTHING`,[id]);
 // Lock the existing moderation row before writing. Independent owner/community
 // resolution stays effective even if it arrives during closing/undoing a demo case.
 const changed=await store.query(`WITH locked AS (
  UPDATE report_moderation m SET updated_at=m.updated_at WHERE m.report_id=$1 AND
   ($8::boolean OR m.status='active' OR (m.status='resolved' AND
    (SELECT e.action FROM report_moderation_events e WHERE e.report_id=m.report_id ORDER BY e.id DESC LIMIT 1)='owner_resolved'))
   RETURNING m.report_id
 ), changed AS (
  UPDATE government_report_progress gp SET
   stage=CASE WHEN $8::boolean THEN gp.before_close ELSE $4 END,
   before_close=CASE WHEN $8::boolean THEN NULL WHEN $4='closed' THEN gp.stage ELSE gp.before_close END,
   closed_by=CASE WHEN $8::boolean THEN NULL WHEN $4='closed' THEN $3 ELSE gp.closed_by END,
   revision=gp.revision+1,updated_at=now()
  FROM locked l WHERE gp.report_id=l.report_id AND gp.revision=$2 AND
   CASE WHEN $8::boolean THEN gp.stage='closed' AND gp.closed_by=$3
    ELSE gp.stage<>'closed' AND array_position(ARRAY['none','accepted','processing','closed'],gp.stage)<=array_position(ARRAY['none','accepted','processing','closed'],$4) END
  RETURNING gp.report_id,gp.stage,gp.revision
 ) INSERT INTO government_report_events(report_id,action,old_stage,new_stage,actor_id,internal_note,public_message,correction_reason)
  SELECT report_id,CASE WHEN $8::boolean THEN 'undo_close' ELSE 'update' END,$9,stage,$3,$5,$6,$7 FROM changed RETURNING id`,
 [id,b.revision,actor,String(b.stage||old),note,message,reason,undo,old]);
 if(!changed.length)throw new HttpError(409,'government_revision_conflict');
 return {ok:true};
}

async function photo(store:Database,env:Env,id:number,owner:string|null){
 const rows=await store.query(`SELECT r.image_url,r.photo_key ${catalog} WHERE r.id=$1 ${owner?'AND r.user_id=$2':"AND coalesce(m.status,'active')<>'pending'"}`,[id,...(owner?[owner]:[])]);
 if(!rows.length)throw new HttpError(404,'report_not_found');
 const reference=String(rows[0].photo_key||rows[0].image_url||'');let bytes:Uint8Array|ArrayBuffer;
 if(reference.startsWith('kv:')){
  if(!imageKey.test(reference.slice(3)))throw new HttpError(404,'photo_not_found');
  if(!env.IMAGES)throw new HttpError(503,'images_not_configured');
  const value=await env.IMAGES.get(reference.slice(3),'arrayBuffer');if(!value)throw new HttpError(503,'photo_pending_sync');bytes=value;
 }else{
  if(!reference)throw new HttpError(404,'photo_not_found');
  const base64=reference.replace(/^data:image\/(?:jpeg|jpg|png|webp|gif);base64,/,'');
  if(!/^[a-zA-Z0-9+/=\r\n]+$/.test(base64))throw new HttpError(404,'photo_not_found');
  try{bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));}catch{throw new HttpError(404,'photo_not_found');}
 }
 const data=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
 const kind=data[0]===137&&data[1]===80?'image/png':data[0]===71&&data[1]===73?'image/gif':data[0]===82&&data[1]===73?'image/webp':'image/jpeg';
 return new Response(data as BodyInit,{headers:{'Content-Type':kind,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
}
export async function reportDetail(store:Database,id:number,admin:boolean,owner:string|null){
 const rows=await store.query(`${overview}${catalog} WHERE r.id=$1 ${owner?'AND r.user_id=$2':"AND coalesce(m.status,'active')<>'pending'"}`,[id,...(owner?[owner]:[])]);
 if(!rows.length)throw new HttpError(404,'report_not_found');
 const events=admin?await store.query(`SELECT id,action,old_stage AS "oldStage",new_stage AS "newStage",actor_id AS actor,internal_note AS "internalNote",public_message AS "publicMessage",correction_reason AS reason,created_at AS at FROM government_report_events WHERE report_id=$1 ORDER BY id DESC LIMIT 101`,[id]):[];
 const messages=await store.query(`SELECT id,public_message AS text,created_at AS at FROM government_report_events WHERE report_id=$1 AND public_message<>'' ORDER BY id DESC LIMIT 20`,[id]);
 return {...present(rows[0],admin),messages,...(admin?{events:events.slice(0,100),moreEvents:events.length>100}:{}),photoUrl:rows[0].hasPhoto?`/api/${admin?'government/reports':'my-reports'}/${id}/photo`:null};
}
export async function handleGovernment(request:Request,env:Env,store:Database,authFactory:AuthFactory){
 if(!governmentEnabled(env))throw new HttpError(503,'government_not_enabled');
 const url=new URL(request.url),own=url.pathname.startsWith('/api/my-reports'),method=request.method;
 const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 const auth=authFactory(env,request,store,own?undefined:{government:true});
 if(url.pathname==='/api/government/session'&&method==='GET'){
  const configured=(await store.query('SELECT user_id FROM government_demo_admin')).length===1;
  try{await adminIdentity(store,auth,request);return json({authenticated:true,configured,mode:'demo'});}catch(e){if(e instanceof HttpError&&(e.status===401||e.status===403))return json({authenticated:false,configured,mode:'demo'});throw e;}
 }
 if(method!=='GET'&&!request.headers.get('Origin'))throw new HttpError(403,'origin_required');
 if(url.pathname==='/api/government/login'&&method==='POST'){
  const b=await body(request),username=text(b,'username',32),password=b.password;
  if(typeof password!=='string'||password.length>128)throw new HttpError(400,'invalid_government_request');
  if(!(await consumeLimit(store,'government-login:'+(request.headers.get('cf-connecting-ip')||'unknown'),{window:600,max:10})).allowed)throw new HttpError(429,'government_login_limited');
  const admins=await store.query('SELECT u.email FROM government_demo_admin a JOIN auth_user u ON u.id=a.user_id WHERE a.login_name=$1',[username.toLowerCase()]);
  if(!admins.length||password.length<8)throw new HttpError(401,'government_login_failed');
  const target=new URL('/api/auth/sign-in/email',request.url);
  const loginHeaders=new Headers(request.headers);loginHeaders.set('Content-Type','application/json');loginHeaders.delete('Content-Length');
  const response=await auth.handler(new Request(target,{method:'POST',headers:loginHeaders,body:JSON.stringify({email:admins[0].email,password,rememberMe:false})}));
  if(!response.ok)throw new HttpError(response.status===429?429:401,'government_login_failed');
  const headers=new Headers(response.headers);headers.set('Content-Type','application/json');headers.set('Cache-Control','private, no-store');
  return new Response(JSON.stringify({ok:true,mode:'demo'}),{headers});
 }
 if(url.pathname==='/api/government/logout'&&method==='POST'){
  await adminIdentity(store,auth,request);
  return auth.handler(new Request(new URL('/api/auth/sign-out',request.url),{method:'POST',headers:request.headers,body:'{}'}));
 }
 const identity:Identity=own?await auth.api.getSession({headers:request.headers,query:{disableCookieCache:true}}) as Identity:await adminIdentity(store,auth,request);
 if(!identity)throw new HttpError(401,'sign_in_required');
 const base=own?'/api/my-reports':'/api/government/reports';
 const match=url.pathname.slice(base.length).match(/^\/([1-9][0-9]*)(?:\/(photo|events|progress|undo-close))?$/);
 if(url.pathname===base&&method==='GET'){
  const values:unknown[]=[],conditions=[own?'r.user_id=$1':"coalesce(m.status,'active')<>'pending'"];if(own)values.push(identity.user.id);
  const add=(sql:string,value:unknown)=>{values.push(value);conditions.push(sql.replace('?',`$${values.length}`));};
  const before=cursor(url,'before');if(before)add('r.id<?',before);
  if(!own){
   const view=url.searchParams.get('view')||'current';if(!['current','owner-removed','history'].includes(view))throw new HttpError(400,'invalid_government_filter');
   conditions.push(view==='current'?"coalesce(m.status,'active')='active' AND coalesce(gp.stage,'none')<>'closed' AND r.expires_at>now()":view==='owner-removed'?ownerRemoved:
    `(NOT ${ownerRemoved} AND (coalesce(m.status,'active')='resolved' OR gp.stage='closed' OR r.expires_at<=now() OR r.expires_at IS NULL))`);
   const stage=url.searchParams.get('stage'),type=url.searchParams.get('type'),id=url.searchParams.get('id');
   if(stage){if(!stages.includes(stage))throw new HttpError(400,'invalid_government_filter');add("coalesce(gp.stage,'none')=?",stage);}
   if(type)add('r.type=?',type);
   if(id)add('r.id=?',reportId(id));
   for(const key of ['county','district']){const v=url.searchParams.get(key);if(v)add(`coalesce(government_address_region(s.location_name)->>'${key}','unknown')=?`,v);}
  }
  const rows=await store.query(`${overview}${catalog} WHERE ${conditions.join(' AND ')} ORDER BY r.id DESC LIMIT 101`,values);
  return json({reports:rows.slice(0,100).map(r=>present(r,!own)),nextBefore:rows.length>100?rows[99].id:null,syncedAt:new Date().toISOString(),mode:'demo'});
 }
 if(!match)throw new HttpError(404,'not_found');const id=reportId(match[1]),action=match[2];
 if(action==='photo'&&method==='GET')return photo(store,env,id,own?identity.user.id:null);
 if(!action&&method==='GET')return json(await reportDetail(store,id,!own,own?identity.user.id:null));
 if(!own&&action==='events'&&method==='GET'){
  await reportDetail(store,id,true,null);const before=cursor(url,'before');
  const events=await store.query(`SELECT id,action,old_stage AS "oldStage",new_stage AS "newStage",actor_id AS actor,internal_note AS "internalNote",public_message AS "publicMessage",correction_reason AS reason,created_at AS at FROM government_report_events WHERE report_id=$1 ${before?'AND id<$2':''} ORDER BY id DESC LIMIT 101`,[id,...(before?[before]:[])]);
  return json({events:events.slice(0,100),nextBefore:events.length>100?events[99].id:null});
 }
 if(!own&&['progress','undo-close'].includes(action||'')&&method==='POST'){
  if(!(await consumeLimit(store,'government-write:'+identity.user.id,{window:60,max:20})).allowed)throw new HttpError(429,'government_write_limited');
  return json(await updateProgress(store,id,identity.user.id,await body(request),action==='undo-close'));
 }
 throw new HttpError(405,'method_not_allowed');
}
