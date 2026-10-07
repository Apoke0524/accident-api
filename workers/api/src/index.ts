import { neon } from '@neondatabase/serverless';
import {imageKey, saveMultipart, type ImageStore} from './photos';
import {createAuth,type AuthFactory} from './auth';
import {profileBody} from './profile';

export interface Env { DATABASE_URL?: string; ALLOWED_ORIGINS?: string; SOURCE_VERSION?: string; IMAGES?: ImageStore; AUTH_SECRET?:string; GOOGLE_CLIENT_ID?:string; GOOGLE_CLIENT_SECRET?:string; DATABASE_MAINTENANCE?:string }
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
    if (!type || type.length > 50) throw new HttpError(400, 'invalid_report_request');
    const imageUrl = text('imageUrl', '');
    if (imageUrl && !/^data:image\/(?:jpeg|jpg|png|webp|gif);base64,[a-zA-Z0-9+/=\r\n]+$/.test(imageUrl)) throw new HttpError(400, 'invalid_image');
    const location=text('location','自訂地點'), situation=text('situation','待確認'), description=text('description','');
    if(location.length>255||situation.length>100||description.length>10000)throw new HttpError(400,'report_text_too_long');
    return { type, location, situation, description,
        latitude: coordinate('latitude', 90), longitude: coordinate('longitude', 180), imageUrl };
}

export function reportId(value: string): number {
    if (!/^[1-9][0-9]*$/.test(value) || Number(value) > 2147483647) throw new HttpError(400, 'invalid_report_request');
    return Number(value);
}

export function createApp(connect: (env: Env) => Database = database,authFactory:AuthFactory=createAuth) {
    return {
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
                    url.pathname==='/api/profile'||!['GET','HEAD'].includes(request.method))) {
                    headers.set('Retry-After','60');
                    return json({error:'database_maintenance'},503);
                }
                if(url.pathname==='/api/auth/config'&&request.method==='GET')return json({
                    emailEnabled:Boolean(env.AUTH_SECRET&&env.DATABASE_URL),googleEnabled:Boolean(env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET),passwordResetEnabled:false});
                if(url.pathname.startsWith('/api/auth/')) {
                    if(!/^\/api\/auth\/(?:sign-up\/email|sign-in\/email|sign-in\/social|get-session|sign-out|callback\/google)$/.test(url.pathname))return json({error:'feature_not_available'},501);
                    if(request.method==='POST'&&(!origin||!allowed.includes(origin)))return json({error:'origin_required'},403);
                    await limitedBody(request.clone(),16*1024);
                    const response=await authFactory(env,request,connect(env)).handler(request);
                    const authHeaders=new Headers(response.headers);
                    authHeaders.set('Cache-Control','no-store');authHeaders.set('X-Content-Type-Options','nosniff');
                    // Passwords and authentication responses are never written to logs.
                    return new Response(response.body,{status:response.status,headers:authHeaders});
                }
                if (url.pathname === '/health/ready' && request.method === 'GET') {
                    await connect(env).query('SELECT 1 AS ready');
                    return json({status:'ready',database:'reachable',photos:env.IMAGES?'configured':'unconfigured',version:env.SOURCE_VERSION||'development'});
                }
                if (url.pathname === '/health' && request.method === 'GET') return json({ service:'accident-api', version:env.SOURCE_VERSION || 'development',
                    status:env.DATABASE_URL ? 'configured' : 'unconfigured' }, env.DATABASE_URL ? 200 : 503);
                if (url.pathname === '/api/capabilities' && request.method === 'GET') return json({ photoUpload:env.IMAGES ? 'multipart' : 'base64', legacyPhotoSupported:true });
                if (url.pathname.startsWith('/api/images/') && request.method === 'GET') {
                    const key = url.pathname.slice('/api/images/'.length);
                    if (!imageKey.test(key)) return json({error:'not_found'},404);
                    if (!env.IMAGES) throw new HttpError(503,'images_not_configured');
                    const rows = await connect(env).query('SELECT id FROM auth_reports WHERE photo_key = $1 UNION ALL SELECT id FROM user_reports WHERE photo_key = $1 LIMIT 1',['kv:'+key]);
                    if (!rows.length) return json({error:'not_found'},404);
                    let bytes: ArrayBuffer | null;
                    try {bytes = await env.IMAGES.get(key,'arrayBuffer');} catch {throw new HttpError(503,'image_storage_unavailable');}
                    if (!bytes) { headers.set('Retry-After','60'); return json({error:'photo_pending_sync'},503); }
                    headers.set('Content-Type','image/jpeg');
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
                            INSERT INTO rider_profile(user_id,commute_out,commute_back,motorcycle_brand,motorcycle_model)
                            VALUES($1,$3,$4,$5,$6) ON CONFLICT(user_id) DO UPDATE SET
                            commute_out=EXCLUDED.commute_out,commute_back=EXCLUDED.commute_back,
                            motorcycle_brand=EXCLUDED.motorcycle_brand,motorcycle_model=EXCLUDED.motorcycle_model,updated_at=now()
                            RETURNING user_id)
                            UPDATE auth_user SET name=$2,updated_at=now() WHERE id=$1 AND EXISTS(SELECT 1 FROM saved)`,
                            [identity.user.id,body.nickname,body.commuteOut,body.commuteBack,body.motorcycleBrand,body.motorcycleModel]);
                    }
                    const rows=await store.query(`SELECT u.name AS nickname,u.email,
                        COALESCE(p.commute_out,'') AS "commuteOut",COALESCE(p.commute_back,'') AS "commuteBack",
                        COALESCE(p.motorcycle_brand,'') AS "motorcycleBrand",COALESCE(p.motorcycle_model,'') AS "motorcycleModel"
                        FROM auth_user u LEFT JOIN rider_profile p ON p.user_id=u.id WHERE u.id=$1`,[identity.user.id]);
                    if(!rows.length)return json({error:'sign_in_required'},401);
                    return json(rows[0]);
                }
                if (!/^\/api\/(reports(?:\/[^/]+)?|get-reports)$/.test(url.pathname)) return json({error:'not_found'}, 404);
                const store = connect(env);
                if (request.method === 'GET' && !url.pathname.startsWith('/api/reports/')) {
                    if (url.searchParams.has('id')) {
                        const rows = await store.query('SELECT image_url, photo_key FROM auth_reports WHERE id = $1 UNION ALL SELECT image_url, photo_key FROM user_reports WHERE id = $1', [reportId(url.searchParams.get('id')!)]);
                        if (!rows.length) return json({error:'report_not_found'}, 404);
                        const reference = String(rows[0].photo_key || rows[0].image_url || '');
                        return json({imageUrl:reference.startsWith('kv:') ? '/api/images/'+reference.slice(3) : reference});
                    }
                    const identity=request.headers.has('Cookie')?await authFactory(env,request,store).api.getSession({headers:request.headers,query:{disableCookieCache:true}}):null;
                    const rows = await store.query('SELECT id, accident_type AS type, description, latitude, longitude, user_id FROM auth_reports UNION ALL SELECT id, accident_type AS type, description, latitude, longitude, NULL::text AS user_id FROM user_reports ORDER BY id DESC');
                    return json(rows.map(({user_id,...row})=>({...row,canResolve:Boolean(identity&&user_id===identity.user.id),latitude:Number(row.latitude),longitude:Number(row.longitude)})));
                }
                if(!['POST','DELETE'].includes(request.method)){headers.set('Allow','GET, POST, DELETE, OPTIONS');return json({error:'method_not_allowed'},405);}
                if(!origin||!allowed.includes(origin))return json({error:'origin_required'},403);
                const identity=await authFactory(env,request,store).api.getSession({headers:request.headers,query:{disableCookieCache:true}});
                if(!identity)return json({error:'sign_in_required'},401);
                if (request.method === 'POST' && url.pathname === '/api/reports') {
                    if (request.headers.get('Content-Type')?.startsWith('multipart/form-data')) {
                        if (!env.IMAGES) throw new HttpError(503,'images_not_configured');
                        return json(await saveMultipart(request,store,env.IMAGES,identity.user.id));
                    }
                    let value: unknown;
                    try { value = JSON.parse(new TextDecoder().decode(await limitedBody(request))); }
                    catch (error) { if (error instanceof HttpError) throw error; throw new HttpError(400, 'invalid_report_request'); }
                    const body = reportBody(value);
                    const rows = await store.query('INSERT INTO auth_reports (accident_type, location_name, situation, description, image_url, latitude, longitude, user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',
                        [body.type, body.location, body.situation, body.description, body.imageUrl, body.latitude, body.longitude,identity.user.id]);
                    if (!rows.length || !Number.isInteger(rows[0].id) || (rows[0].id as number) <= 0) throw new HttpError(503, 'report_not_saved');
                    return json({status:'success', id:rows[0].id});
                }
                if (request.method === 'DELETE' && url.pathname.startsWith('/api/reports/')) {
                    const id=reportId(url.pathname.split('/').pop()!);
                    const rows = await store.query('DELETE FROM auth_reports WHERE id = $1 AND user_id = $2 RETURNING id', [id,identity.user.id]);
                    if(rows.length)return json({status:'deleted'});
                    const exists=await store.query('SELECT id FROM auth_reports WHERE id=$1 UNION ALL SELECT id FROM user_reports WHERE id=$1',[id]);
                    return json({error:exists.length?'report_not_owned':'report_not_found'},exists.length?403:404);
                }
                headers.set('Allow', 'GET, POST, DELETE, OPTIONS');
                return json({error:'method_not_allowed'}, 405);
            } catch (error) {
                return json({ error:error instanceof HttpError ? error.code : 'database_unavailable' }, error instanceof HttpError ? error.status : 503);
            }
        }
    };
}
export default createApp();
