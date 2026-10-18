import { neon } from '@neondatabase/serverless';
import {imageKey, saveMultipart, type ImageStore} from './photos';
import {createAuth,consumeLimit,type AuthFactory} from './auth';
import {profileBody} from './profile';
import {storeAvatar} from './avatar';
import {resolutionThreshold,isModerator,voteResolved,changeReportState} from './moderation';
import {RoutingError,routeInput,routeCandidates,providerURL,createRoutingLimiter,type RoutingEnv} from './routing';
import {PlacesError,placesConfig,placesInput,searchPlaces,createPlacesLimiter,type PlacesEnv} from './places';
import {cleanupRides,handleRides} from './rides';
import {exportRide} from './rideExport';
import {type PdfEnv} from './ridePdf';
import {type CoachEnv} from './rideCoach';
import {authMailEnabled,tokenIdentifier,type AuthMailEnv} from './authMail';
import {issueSignupCode,consumeSignupCode,resumeSignupCode} from './signupCode';
import {protectReport} from './reportSubmission';
import {governmentEnabled,handleGovernment,demoJoin,demoVisible,demoColumns,publicProgress} from './government';

export interface Env extends RoutingEnv,PlacesEnv,CoachEnv,AuthMailEnv,PdfEnv { DATABASE_URL?: string; ALLOWED_ORIGINS?: string; SOURCE_VERSION?: string; IMAGES?: ImageStore; AUTH_SECRET?:string; GOOGLE_CLIENT_ID?:string; GOOGLE_CLIENT_SECRET?:string; DATABASE_MAINTENANCE?:string; RIDES_ENABLED?:string; GOVERNMENT_DEMO_ENABLED?:string }
export interface Database { query(text: string, values?: unknown[]): Promise<Record<string, unknown>[]> }
export class HttpError extends Error { constructor(public status: number, public code: string) { super(code); } }

export function database(env: Env): Database {
    if (!env.DATABASE_URL) throw new HttpError(503, 'database_not_configured');
    const sql = neon(env.DATABASE_URL);
    return { query: async (text, values = []) => await sql.query(text, values, { fetchOptions: { signal: AbortSignal.timeout(12000) } }) };
}

export async function limitedBody(request: Request, limit = 5 * 1024 * 1024): Promise<Uint8Array> {
    if (Number(request.headers.get('Content-Length')) > limit) throw new HttpError(413, 'report_too_large');
    const reader = request.body?.getReader();
    if (!reader) return new Uint8Array();
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
        while (true) {
            const {value, done} = await reader.read();
            if (done) break;
            length += value.length;
            if (length > limit) { await reader.cancel(); throw new HttpError(413, 'report_too_large'); }
            chunks.push(value);
        }
    } finally { reader.releaseLock(); }
    const body = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
    return body;
}

export function reportBody(value: unknown) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'invalid_report_request');
    const body = value as Record<string, unknown>;
    const text = (key: string, fallback: string) => {
        if (body[key] == null) return fallback;
        if (typeof body[key] !== 'string') throw new HttpError(400, 'invalid_report_request');
        return body[key] as string;
    };
    const coordinate = (key: string, limit: number) => {
        if (typeof body[key] !== 'number' || !Number.isFinite(body[key]) || Math.abs(body[key] as number) > limit) throw new HttpError(400, 'invalid_report_request');
        return body[key] as number;
    };
    const type = text('type', '').trim();
    if (!['車禍','施工','障礙物','塞車','其他'].includes(type)) throw new HttpError(400, 'invalid_report_type');
    const imageUrl = text('imageUrl', '');
    if (imageUrl && !/^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[a-zA-Z0-9+/=\r\n]+$/.test(imageUrl)) throw new HttpError(400, 'invalid_image');
    const location=text('location','自訂地點'), situation=text('situation','待確認'), description=text('description','');
    if(location.length>255||situation.length>100||description.length>1000)throw new HttpError(400,'report_text_too_long');
    return { type, location, situation, description,
        latitude: coordinate('latitude', 90), longitude: coordinate('longitude', 180), imageUrl };
}

export function reportId(value: string): number {
    if (!/^[1-9][0-9]*$/.test(value) || Number(value) > 2147483647) throw new HttpError(400, 'invalid_report_request');
    return Number(value);
}

export function createApp(connect: (env: Env) => Database = database,authFactory:AuthFactory=createAuth,routeFetch:typeof fetch=fetch) {
    const routingLimit=createRoutingLimiter();
    const placesLimit=createPlacesLimiter();
    return {
        async scheduled(_event:unknown,env:Env){if(env.RIDES_ENABLED==='1'&&env.DATABASE_MAINTENANCE!=='1')await cleanupRides(connect(env));},
        async fetch(request: Request, env: Env): Promise<Response> {
            const origin = request.headers.get('Origin');
            const allowed = [...(env.ALLOWED_ORIGINS || 'https://accident-api.vercel.app').split(',').map(item => item.trim()), new URL(request.url).origin];
            const headers = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Vary': 'Origin' });
            if (origin && allowed.includes(origin)) headers.set('Access-Control-Allow-Origin', origin);
            const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
            if (origin && !allowed.includes(origin)) return json({error:'origin_not_allowed'}, 403);
            if (request.method === 'OPTIONS') {
                headers.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
                headers.set('Access-Control-Allow-Headers', 'Content-Type');
                return new Response(null, { status:204, headers });
            }
            try {
                const url = new URL(request.url);
                // Session reads can update expiration dates; pause them during a database cutover too.
                if(env.DATABASE_MAINTENANCE==='1'&&url.pathname.startsWith('/api/')&&(
                    (url.pathname.startsWith('/api/auth/')&&url.pathname!=='/api/auth/config')||
                    url.pathname.startsWith('/api/profile')||url.pathname.startsWith('/api/account/')||url.pathname.startsWith('/api/moderation/')||url.pathname.startsWith('/api/government/')||url.pathname.startsWith('/api/my-reports')||url.pathname.startsWith('/api/rides')||!['GET','HEAD'].includes(request.method))) {
                    headers.set('Retry-After','60');
                    return json({error:'database_maintenance'},503);
                }
                if(url.pathname==='/api/auth/config'&&request.method==='GET')return json({
                    emailEnabled:Boolean(env.AUTH_SECRET&&env.DATABASE_URL),signupCodeEnabled:authMailEnabled(env)&&Boolean(env.AUTH_SECRET&&env.DATABASE_URL),googleEnabled:Boolean(env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET),passwordResetEnabled:authMailEnabled(env),emailVerificationEnabled:authMailEnabled(env)});
                if(url.pathname==='/api/reports/config'&&request.method==='GET')return json({progressEnabled:governmentEnabled(env),historyEnabled:governmentEnabled(env)});
                if(url.pathname.startsWith('/api/government/')||url.pathname==='/api/my-reports'||url.pathname.startsWith('/api/my-reports/')){
                    const response=await handleGovernment(request,env,connect(env),authFactory);
                    return response;
                }
                if(url.pathname==='/api/account/security'&&request.method==='GET'){
                    const store=connect(env),identity=await authFactory(env,request,store).api.getSession({headers:request.headers,query:{disableCookieCache:true}});
                    if(!identity)return json({error:'sign_in_required'},401);
                    const rows=await store.query("SELECT u.email_verified,EXISTS(SELECT 1 FROM auth_account a WHERE a.user_id=u.id AND a.provider_id='credential' AND a.password IS NOT NULL) AS has_password FROM auth_user u WHERE u.id=$1",[identity.user.id]);
                    return json({emailVerified:rows[0]?.email_verified===true,passwordAccount:rows[0]?.has_password===true,mailEnabled:authMailEnabled(env)});
                }
                if(url.pathname==='/api/places/config'&&request.method==='GET')return json(placesConfig(env));
                if(url.pathname==='/api/rides/config'&&request.method==='GET')return json({enabled:env.RIDES_ENABLED==='1',retentionDays:10});
                if(url.pathname==='/api/rides'||url.pathname.startsWith('/api/rides/')){
                    if(env.RIDES_ENABLED!=='1')return json({error:'rides_not_enabled'},503);
                    if(!['GET','POST','DELETE'].includes(request.method))return json({error:'method_not_allowed'},405);
                    if(request.method!=='GET'&&!origin)return json({error:'origin_required'},403);
                    const store=connect(env),identity=await authFactory(env,request,store).api.getSession({headers:request.headers,query:{disableCookieCache:true}});
                    if(!identity)return json({error:'sign_in_required'},401);
                    if(request.method==='POST'){
                        const budget=await consumeLimit(store,'ride-write:'+identity.user.id,{window:60,max:20});
                        if(!budget.allowed)return json({error:'ride_rate_limit'},429);
                        if(url.pathname==='/api/rides'&&!(await consumeLimit(store,'ride-create:'+identity.user.id,{window:86400,max:20})).allowed)return json({error:'ride_rate_limit'},429);
                    }
                    let body:unknown;
                    if(request.method==='POST'){try{body=JSON.parse(new TextDecoder().decode(await limitedBody(request,192*1024)));}catch(error){if(error instanceof HttpError)throw error;throw new HttpError(400,'invalid_ride_request');}}
                    const exporting=/^\/api\/rides\/([^/]+)\/(pdf|email)$/.exec(url.pathname);
                    if(exporting){
                        const action=exporting[2] as 'pdf'|'email';
                        if(request.method!==(action==='pdf'?'GET':'POST'))throw new HttpError(405,'method_not_allowed');
                        if(action==='email'&&!(await consumeLimit(store,'ride-mail-ip:'+(request.headers.get('cf-connecting-ip')||'unknown'),{window:3600,max:10})).allowed)throw new HttpError(429,'report_mail_rate_limit');
                        const result=await exportRide(store,identity.user.id,exporting[1],action,body,env,routeFetch);
                        if(result instanceof Uint8Array){
                            const pdfHeaders=new Headers(headers);pdfHeaders.set('Content-Type','application/pdf');pdfHeaders.set('Content-Disposition','attachment; filename="riding-report.pdf"');
                            return new Response(new Uint8Array(result).buffer,{headers:pdfHeaders});
                        }
                        return json(result);
                    }
                    return json(await handleRides(store,identity.user.id,url.pathname,request.method,body,env,routeFetch));
                }
                if(url.pathname==='/api/places/search'){
                    if(request.method!=='POST'){headers.set('Allow','POST');return json({error:'method_not_allowed'},405);}
                    if(!origin)return json({error:'origin_required'},403);
                    if(!placesConfig(env).enabled||env.PLACES_PROVIDER!=='tomtom')throw new PlacesError(503,'places_not_configured');
                    const store=connect(env);
                    const identity=await authFactory(env,request,store).api.getSession({headers:request.headers,query:{disableCookieCache:true}});
                    if(!identity)return json({error:'sign_in_required'},401);
                    let value:unknown;
                    try{value=JSON.parse(new TextDecoder().decode(await limitedBody(request,1024)));}
                    catch(error){if(error instanceof HttpError)throw error;throw new PlacesError(400,'invalid_search_request');}
                    const input=placesInput(value);placesLimit(identity.user.id);
                    // Atomic project-wide calendar-month ceiling, below the published 5K free allowance.
                    const budget=await consumeLimit(store,'places-discover:'+new Date().toISOString().slice(0,7),{window:32*86400,max:4900});
                    if(!budget.allowed)throw new PlacesError(429,'places_quota_exceeded');
                    return json(await searchPlaces(input,env,routeFetch,request.signal));
                }
                if(url.pathname==='/api/routes/candidates') {
                    if(request.method!=='POST'){headers.set('Allow','POST');return json({error:'method_not_allowed'},405);}
                    if(!origin)return json({error:'origin_required'},403);
                    providerURL(env);
                    const identity=await authFactory(env,request,connect(env)).api.getSession({headers:request.headers,query:{disableCookieCache:true}});
                    if(!identity)return json({error:'sign_in_required'},401);
                    let value:unknown;
                    try{value=JSON.parse(new TextDecoder().decode(await limitedBody(request,4096)));}
                    catch(error){if(error instanceof HttpError)throw error;throw new RoutingError(400,'invalid_route_request');}
                    const input=routeInput(value);routingLimit(identity.user.id);
                    // A shared database budget bounds the small public-demo pilot across isolates.
                    const routeDay=new Date().toISOString().slice(0,10);
                    const routeBudget=await consumeLimit(connect(env),'routing-pilot:'+routeDay,{window:86400,max:100});
                    if(!routeBudget.allowed)throw new RoutingError(429,'routing_rate_limited');
                    // No location persistence or request logging; no cookie is forwarded.
                    return json(await routeCandidates(input,env,routeFetch,request.signal));
                }
                if(url.pathname.startsWith('/api/auth/')) {
                    if(url.pathname==='/api/auth/signup-code'||url.pathname==='/api/auth/signup-code/resume'||url.pathname==='/api/auth/sign-up/email'){
                        if(request.method!=='POST')return json({error:'method_not_allowed'},405);
                        if(!origin)return json({error:'origin_required'},403);
                        let body:Record<string,unknown>;
                        try{body=JSON.parse(new TextDecoder().decode(await limitedBody(request,4096)));if(!body||typeof body!=='object'||Array.isArray(body))throw Error();}
                        catch(error){if(error instanceof HttpError)throw error;throw new HttpError(400,'invalid_auth_request');}
                        const store=connect(env),ip=request.headers.get('cf-connecting-ip')||'unknown';
                        if(url.pathname==='/api/auth/signup-code')return json(await issueSignupCode(env,store,body.email,ip,routeFetch));
                        if(url.pathname==='/api/auth/signup-code/resume')return json(await resumeSignupCode(env,store,body,ip));
                        const credentials=await consumeSignupCode(env,store,body,ip);
                        const internal=new Request(request.url,{method:'POST',headers:request.headers,body:JSON.stringify(credentials)});
                        const response=await authFactory(env,internal,store,{verifiedSignup:true}).handler(internal);
                        const authHeaders=new Headers(response.headers);authHeaders.set('Cache-Control','no-store');authHeaders.set('X-Content-Type-Options','nosniff');
                        return new Response(response.body,{status:response.status,headers:authHeaders});
                    }
                    const mailEndpoint=/^\/api\/auth\/(?:request-password-reset|reset-password|send-verification-email|verify-email)$/.test(url.pathname);
                    if(!mailEndpoint&&!/^\/api\/auth\/(?:sign-up\/email|sign-in\/email|sign-in\/social|get-session|sign-out|callback\/google)$/.test(url.pathname))return json({error:'feature_not_available'},501);
                    if(mailEndpoint&&!authMailEnabled(env))return json({error:'auth_mail_not_configured'},503);
                    if(mailEndpoint&&request.method!=='POST')return json({error:'method_not_allowed'},405);
                    if(request.method==='POST'&&(!origin||!allowed.includes(origin)))return json({error:'origin_required'},403);
                    await limitedBody(request.clone(),16*1024);
                    const store=connect(env),auth=authFactory(env,request,store);
                    let authRequest=request;
                    if(mailEndpoint){
                        let body:Record<string,unknown>;
                        try{body=await request.clone().json();if(!body||typeof body!=='object'||Array.isArray(body))throw Error();}catch{throw new HttpError(400,'invalid_auth_request');}
                        if(!(await consumeLimit(store,'auth-mail-ip:'+ (request.headers.get('cf-connecting-ip')||'unknown'),{window:3600,max:10})).allowed)return json({error:'auth_rate_limit'},429);
                        if(url.pathname.endsWith('/request-password-reset')||url.pathname.endsWith('/send-verification-email')){
                            if(typeof body.email!=='string'||body.email.length>254||! /^[^\s<>\r\n@]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(body.email))throw new HttpError(400,'invalid_email');
                            if(!(await consumeLimit(store,'auth-mail-target:'+body.email.toLowerCase(),{window:600,max:2})).allowed)return json({error:'auth_rate_limit'},429);
                            // No client-chosen redirects: mail links return to this app's root using a fragment.
                            if(body.redirectTo!==undefined||body.callbackURL!==undefined)throw new HttpError(400,'invalid_auth_redirect');
                        }
                        if(url.pathname.endsWith('/send-verification-email')){
                            const identity=await auth.api.getSession({headers:request.headers,query:{disableCookieCache:true}});
                            if(!identity)return json({error:'sign_in_required'},401);
                            if(body.email!==identity.user.email)return json({error:'email_mismatch'},403);
                            const credential=await store.query("SELECT id FROM auth_account WHERE user_id=$1 AND provider_id='credential' AND password IS NOT NULL",[identity.user.id]);
                            if(!credential.length)return json({error:'password_account_required'},400);
                        }
                        if(url.pathname.endsWith('/verify-email')){
                            if(typeof body.token!=='string'||body.token.length>4096)throw new HttpError(400,'invalid_auth_token');
                            const consumed=await store.query('DELETE FROM auth_verification WHERE identifier=$1 AND expires_at>now() RETURNING value',[await tokenIdentifier(body.token)]);
                            if(!consumed.length)return json({error:'invalid_auth_token'},400);
                            const internal=new URL(request.url);internal.search='';internal.searchParams.set('token',body.token);
                            authRequest=new Request(internal,{method:'GET',headers:request.headers});
                        }
                        if(url.pathname.endsWith('/request-password-reset')){
                            // Same response for absent accounts, Google-only accounts and provider failures.
                            // Do not claim guaranteed delivery or reveal which addresses are registered.
                            try{await auth.handler(authRequest);}catch{}
                            return json({status:true,message:'If a password account exists, delivery will be attempted.'});
                        }
                    }
                    const response=await auth.handler(authRequest);
                    const authHeaders=new Headers(response.headers);
                    authHeaders.set('Cache-Control','no-store');authHeaders.set('X-Content-Type-Options','nosniff');
                    // Passwords and authentication responses are never written to logs.
                    return new Response(response.body,{status:response.status,headers:authHeaders});
                }
                if (url.pathname === '/health/ready' && request.method === 'GET') {
                    const store=connect(env);await store.query('SELECT 1 AS ready');
                    await store.query('SELECT report_id FROM government_report_progress LIMIT 1');
                    return json({status:'ready',database:'reachable',photos:env.IMAGES?'configured':'unconfigured',version:env.SOURCE_VERSION||'development'});
                }
                if (url.pathname === '/health' && request.method === 'GET') return json({ service:'accident-api', version:env.SOURCE_VERSION || 'development',
                    status:env.DATABASE_URL ? 'configured' : 'unconfigured' }, env.DATABASE_URL ? 200 : 503);
                if (url.pathname === '/api/capabilities' && request.method === 'GET') return json({ photoUpload:env.IMAGES ? 'multipart' : 'base64', legacyPhotoSupported:true, resolutionThreshold });
                if (url.pathname.startsWith('/api/images/') && request.method === 'GET') {
                    const key = url.pathname.slice('/api/images/'.length);
                    if (!imageKey.test(key)) return json({error:'not_found'},404);
                    if (!env.IMAGES) throw new HttpError(503,'images_not_configured');
                    const rows = await connect(env).query(`SELECT r.id FROM report_catalog r LEFT JOIN report_moderation m ON m.report_id=r.id ${demoJoin} WHERE r.photo_key=$1 AND COALESCE(m.status,'active')='active' ${demoVisible} LIMIT 1`,['kv:'+key]);
                    if (!rows.length) return json({error:'not_found'},404);
                    let bytes: ArrayBuffer | null;
                    try {bytes = await env.IMAGES.get(key,'arrayBuffer');} catch {throw new HttpError(503,'image_storage_unavailable');}
                    if (!bytes) { headers.set('Retry-After','60'); return json({error:'photo_pending_sync'},503); }
                    headers.set('Content-Type','image/jpeg');
                    return new Response(bytes,{headers});
                }
                if(url.pathname==='/api/profile/avatar') {
                    if(!['GET','POST','DELETE'].includes(request.method)){headers.set('Allow','GET, POST, DELETE');return json({error:'method_not_allowed'},405);}
                    if(request.method!=='GET'&&!origin)return json({error:'origin_required'},403);
                    const store=connect(env);
                    const identity=await authFactory(env,request,store).api.getSession({headers:request.headers,query:{disableCookieCache:true}});
                    if(!identity)return json({error:'sign_in_required'},401);
                    if(request.method==='POST') {
                        if(!env.IMAGES)throw new HttpError(503,'images_not_configured');
                        return json(await storeAvatar(request,store,env.IMAGES,identity.user.id));
                    }
                    if(request.method==='DELETE'){
                        await limitedBody(request,1024);
                        await store.query("UPDATE rider_profile SET avatar_key='',avatar_updated_at=now(),updated_at=now() WHERE user_id=$1",[identity.user.id]);
                        return json({hasAvatar:false,avatarVersion:''});
                    }
                    const rows=await store.query('SELECT avatar_key FROM rider_profile WHERE user_id=$1',[identity.user.id]);
                    const key=rows[0]?.avatar_key;
                    if(typeof key!=='string'||!/^avatars\/[a-f0-9]{64}\/[a-f0-9]{64}\.jpg$/.test(key))return json({error:'not_found'},404);
                    if(!env.IMAGES)throw new HttpError(503,'images_not_configured');
                    let bytes:ArrayBuffer|null;
                    try{bytes=await env.IMAGES.get(key,'arrayBuffer');}catch{throw new HttpError(503,'image_storage_unavailable');}
                    if(!bytes){headers.set('Retry-After','5');return json({error:'avatar_pending_sync'},503);}
                    headers.set('Content-Type','image/jpeg');headers.set('Content-Security-Policy',"default-src 'none'; sandbox");
                    return new Response(bytes,{headers});
                }
                if(url.pathname==='/api/profile') {
                    if(!['GET','POST'].includes(request.method)){headers.set('Allow','GET, POST');return json({error:'method_not_allowed'},405);}
                    if(request.method==='POST'&&!origin)return json({error:'origin_required'},403);
                    const store=connect(env);
                    const identity=await authFactory(env,request,store).api.getSession({headers:request.headers,query:{disableCookieCache:true}});
                    if(!identity)return json({error:'sign_in_required'},401);
                    if(request.method==='POST') {
                        let value:unknown;
                        try{value=JSON.parse(new TextDecoder().decode(await limitedBody(request,4096)));}
                        catch(error){if(error instanceof HttpError)throw error;throw new HttpError(400,'invalid_profile');}
                        const body=profileBody(value);
                        await store.query(`WITH saved AS (
                            INSERT INTO rider_profile(user_id,commute_out,commute_back,motorcycle_brand,motorcycle_model,motorcycle_age,fuel_option_id,fuel_economy_kml)
                            VALUES($1,$3,$4,$5,$6,$7,$9,$10) ON CONFLICT(user_id) DO UPDATE SET
                            commute_out=EXCLUDED.commute_out,commute_back=EXCLUDED.commute_back,
                            motorcycle_brand=EXCLUDED.motorcycle_brand,motorcycle_model=EXCLUDED.motorcycle_model,
                            motorcycle_age=CASE WHEN $8 THEN EXCLUDED.motorcycle_age ELSE rider_profile.motorcycle_age END,
                            fuel_option_id=CASE WHEN $11 THEN EXCLUDED.fuel_option_id WHEN rider_profile.motorcycle_brand=$5 AND rider_profile.motorcycle_model=$6 THEN rider_profile.fuel_option_id ELSE '' END,
                            fuel_economy_kml=CASE WHEN $12 THEN EXCLUDED.fuel_economy_kml WHEN rider_profile.motorcycle_brand=$5 AND rider_profile.motorcycle_model=$6 THEN rider_profile.fuel_economy_kml ELSE NULL END,updated_at=now()
                            RETURNING user_id)
                            UPDATE auth_user SET name=$2,updated_at=now() WHERE id=$1 AND EXISTS(SELECT 1 FROM saved)`,
                            [identity.user.id,body.nickname,body.commuteOut,body.commuteBack,body.motorcycleBrand,body.motorcycleModel,body.motorcycleAge??null,body.motorcycleAge!==undefined,body.fuelOptionId??'',body.fuelEconomyKmL??null,body.fuelOptionId!==undefined,body.fuelEconomyKmL!==undefined]);
                    }
                    const rows=await store.query(`SELECT u.name AS nickname,u.email,
                        COALESCE(p.commute_out,'') AS "commuteOut",COALESCE(p.commute_back,'') AS "commuteBack",
                        COALESCE(p.motorcycle_brand,'') AS "motorcycleBrand",COALESCE(p.motorcycle_model,'') AS "motorcycleModel",
                        p.motorcycle_age::float AS "motorcycleAge",COALESCE(p.fuel_option_id,'') AS "fuelOptionId",p.fuel_economy_kml::float AS "fuelEconomyKmL",COALESCE(p.avatar_key<>'',false) AS "hasAvatar",COALESCE(p.avatar_updated_at::text,'') AS "avatarVersion"
                        FROM auth_user u LEFT JOIN rider_profile p ON p.user_id=u.id WHERE u.id=$1`,[identity.user.id]);
                    if(!rows.length)return json({error:'sign_in_required'},401);
                    return json(rows[0]);
                }
                if(url.pathname.startsWith('/api/moderation/')) {
                    const store=connect(env);
                    const identity=await authFactory(env,request,store).api.getSession({headers:request.headers,query:{disableCookieCache:true}});
                    if(!identity)return json({error:'sign_in_required'},401);
                    const authorized=await isModerator(store,identity.user.id);
                    if(url.pathname==='/api/moderation/access'&&request.method==='GET')return json({canModerate:authorized});
                    if(!authorized)return json({error:'moderator_required'},403);
                    if(url.pathname==='/api/moderation/reports'&&request.method==='GET') {
                        return json(await store.query(`SELECT r.id,r.type,r.description,COALESCE(m.status,'active') AS status,r.created_at AS "createdAt",r.expires_at AS "expiresAt",
                            COALESCE(m.vote_count,0) AS "resolutionVotes",m.updated_at AS "updatedAt"
                            FROM report_catalog r LEFT JOIN report_moderation m ON m.report_id=r.id ORDER BY r.id DESC`));
                    }
                    const action=url.pathname.match(/^\/api\/moderation\/reports\/([^/]+)\/(resolve|restore)$/);
                    if(action&&request.method==='POST') {
                        if(!origin)return json({error:'origin_required'},403);
                        let value:unknown;
                        try{value=JSON.parse(new TextDecoder().decode(await limitedBody(request,4096)));}
                        catch(error){if(error instanceof HttpError)throw error;throw new HttpError(400,'invalid_moderation_reason');}
                        const reason=value&&typeof value==='object'&&!Array.isArray(value)?(value as Record<string,unknown>).reason:null;
                        if(typeof reason!=='string'||!reason.trim()||reason.length>500)throw new HttpError(400,'invalid_moderation_reason');
                        return json(await changeReportState(store,reportId(action[1]),identity.user.id,action[2]==='restore'?'moderator_restored':'moderator_resolved',reason.trim()));
                    }
                    return json({error:'not_found'},404);
                }
                if (!/^\/api\/(reports(?:\/[^/]+(?:\/resolution-votes)?)?|get-reports)$/.test(url.pathname)) return json({error:'not_found'}, 404);
                const store = connect(env);
                if (request.method === 'GET' && !url.pathname.startsWith('/api/reports/')) {
                    if (url.searchParams.has('id')) {
                        const rows = await store.query(`SELECT r.image_url,r.photo_key FROM report_catalog r LEFT JOIN report_moderation m ON m.report_id=r.id ${demoJoin} WHERE r.id=$1 AND COALESCE(m.status,'active')='active' ${demoVisible}`, [reportId(url.searchParams.get('id')!)]);
                        if (!rows.length) return json({error:'report_not_found'}, 404);
                        const reference = String(rows[0].photo_key || rows[0].image_url || '');
                        return json({imageUrl:reference.startsWith('kv:') ? '/api/images/'+reference.slice(3) : reference});
                    }
                    const identity=request.headers.has('Cookie')?await authFactory(env,request,store).api.getSession({headers:request.headers,query:{disableCookieCache:true}}):null;
                    const rows = await store.query(`SELECT r.id,r.type,r.description,r.latitude,r.longitude,r.user_id,r.created_at AS "createdAt",r.expires_at AS "expiresAt",
                        COALESCE(m.vote_count,0) AS "resolutionVotes",
                        EXISTS(SELECT 1 FROM report_resolution_votes v WHERE v.report_id=r.id AND v.round=m.round AND v.user_id=$1) AS "hasVoted" ${governmentEnabled(env)?demoColumns:''}
                        FROM report_catalog r LEFT JOIN report_moderation m ON m.report_id=r.id
                        ${demoJoin} WHERE COALESCE(m.status,'active')='active' ${demoVisible} ORDER BY r.id DESC`,[identity?.user.id||null]);
                    // Keep approved, unresolved reports visible. Expiry changes their
                    // freshness, not their existence; clients exclude history from alerts.
                    return json(rows.map(({user_id,...row})=>({...publicProgress(row),freshness:row.expiresAt&&new Date(row.expiresAt as string).getTime()>Date.now()?'current':'historical',canResolve:Boolean(identity&&user_id===identity.user.id),canVote:Boolean(identity),resolutionThreshold,latitude:Number(row.latitude),longitude:Number(row.longitude)})));
                }
                if(!['POST','DELETE'].includes(request.method)){headers.set('Allow','GET, POST, DELETE, OPTIONS');return json({error:'method_not_allowed'},405);}
                if(!origin||!allowed.includes(origin))return json({error:'origin_required'},403);
                const identity=await authFactory(env,request,store).api.getSession({headers:request.headers,query:{disableCookieCache:true}});
                if(!identity)return json({error:'sign_in_required'},401);
                const vote=url.pathname.match(/^\/api\/reports\/([^/]+)\/resolution-votes$/);
                if(vote&&request.method==='POST') {
                    await limitedBody(request,1024);
                    return json(await voteResolved(store,reportId(vote[1]),identity.user.id));
                }
                if (request.method === 'POST' && url.pathname === '/api/reports') {
                    if (request.headers.get('Content-Type')?.startsWith('multipart/form-data')) {
                        if (!env.IMAGES) throw new HttpError(503,'images_not_configured');
                        return json(await saveMultipart(request,store,env.IMAGES,identity.user.id,body=>protectReport(store,identity.user.id,request.headers.get('cf-connecting-ip')||'unknown',body)));
                    }
                    let value: unknown;
                    try { value = JSON.parse(new TextDecoder().decode(await limitedBody(request))); }
                    catch (error) { if (error instanceof HttpError) throw error; throw new HttpError(400, 'invalid_report_request'); }
                    const body = reportBody(value);
                    const dedupe=await protectReport(store,identity.user.id,request.headers.get('cf-connecting-ip')||'unknown',body);
                    const rows = await store.query('INSERT INTO auth_reports (accident_type, location_name, situation, description, image_url, latitude, longitude, user_id,dedupe_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id',
                        [body.type, body.location, body.situation, body.description, body.imageUrl, body.latitude, body.longitude,identity.user.id,dedupe]);
                    if (!rows.length || !Number.isInteger(rows[0].id) || (rows[0].id as number) <= 0) throw new HttpError(503, 'report_not_saved');
                    return json({status:body.type==='其他'?'pending':'success', id:rows[0].id});
                }
                if (request.method === 'DELETE' && /^\/api\/reports\/[^/]+$/.test(url.pathname)) {
                    const id=reportId(url.pathname.split('/').pop()!);
                    const state=await changeReportState(store,id,identity.user.id,'owner_resolved');
                    return json({...state,status:'resolved'});
                }
                headers.set('Allow', 'GET, POST, DELETE, OPTIONS');
                return json({error:'method_not_allowed'}, 405);
            } catch (error) {
                if((error as {code?:string;constraint?:string})?.code==='23505'&&(error as {constraint?:string}).constraint==='auth_reports_dedupe_idx')return json({error:'report_duplicate'},409);
                if(error instanceof HttpError&&error.code==='report_rate_limited')headers.set('Retry-After','60');
                if (!(error instanceof HttpError)&&/^\/api\/rides\/[^/]+\/coach$/.test(new URL(request.url).pathname)) {
                    const sqlState=(error as {code?:unknown})?.code;
                    console.warn('Ride coach request failure',JSON.stringify({code:error instanceof HttpError?error.code:'database_unavailable',reason:error instanceof SyntaxError?'invalid_payload':'internal',sqlState:typeof sqlState==='string'&&/^[0-9A-Z]{5}$/.test(sqlState)?sqlState:undefined}));
                }
                if(error instanceof PlacesError){if(error.status===429)headers.set('Retry-After','60');return json({error:error.code},error.status);}
                if(error instanceof RoutingError){if(error.status===429)headers.set('Retry-After','60');return json({error:error.code},error.status);}
                return json({ error:error instanceof HttpError ? error.code : 'database_unavailable' }, error instanceof HttpError ? error.status : 503);
            }
        }
    };
}
export default createApp();
