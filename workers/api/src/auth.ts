import {betterAuth} from 'better-auth/minimal';
import {drizzleAdapter} from '@better-auth/drizzle-adapter';
import {drizzle} from 'drizzle-orm/neon-http';
import {neon} from '@neondatabase/serverless';
import * as schema from './auth-schema';
import {HttpError,type Database,type Env} from './index';
import {authMailEnabled,sendAuthMail,tokenIdentifier} from './authMail';

export interface Identity {user:{id:string;email:string;name:string};session:{id:string}}
export interface AuthService {
    handler(request:Request):Promise<Response>;
    api:{getSession(context:{headers:Headers;query?:{disableCookieCache:boolean}}):Promise<Identity|null>};
}
export interface AuthOptions {verifiedSignup?:boolean;government?:boolean}
export type AuthFactory=(env:Env,request:Request,store:Database,options?:AuthOptions)=>AuthService;
export async function passwordInput(password:string):Promise<string> {
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(password));
    return btoa(String.fromCharCode(...new Uint8Array(digest)));
}
export function passwordFunctions(store:Database) {
    return {
        hash:async(password:string)=>{
            const rows=await store.query("SELECT crypt($1,gen_salt('bf',12)) AS hash",[await passwordInput(password)]);
            if(typeof rows[0]?.hash!=='string')throw new Error('Password hashing unavailable');
            return 'bcrypt-sha256-v1:'+rows[0].hash;
        },
        verify:async({hash,password}:{hash:string;password:string})=>{
            if(!/^bcrypt-sha256-v1:\$2[aby]\$12\$[./A-Za-z0-9]{53}$/.test(hash))return false;
            const encoded=hash.slice('bcrypt-sha256-v1:'.length);
            const rows=await store.query('SELECT crypt($1,$2) = $2 AS valid',[await passwordInput(password),encoded]);
            return rows[0]?.valid===true;
        }
    };
}
export async function consumeLimit(store:Database,key:string,rule:{window:number;max:number}) {
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
    const bucket=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
    const now=Date.now(),window=rule.window*1000;
    const rows=await store.query(`INSERT INTO auth_rate_limit (key,count,start_ms) VALUES ($1,1,$2)
        ON CONFLICT (key) DO UPDATE SET
        count=CASE WHEN auth_rate_limit.start_ms <= $2-$3 THEN 1 ELSE auth_rate_limit.count+1 END,
        start_ms=CASE WHEN auth_rate_limit.start_ms <= $2-$3 THEN $2 ELSE auth_rate_limit.start_ms END
        RETURNING count,start_ms`,[bucket,now,window]);
    if(!rows.length)throw new Error('Rate limit unavailable');
    const allowed=Number(rows[0].count)<=rule.max;
    return {allowed,retryAfter:allowed?null:Math.max(1,Math.ceil((Number(rows[0].start_ms)+window-now)/1000))};
}
export function authOrigins(env:Env,request:Request) {
    return [...new Set([new URL(request.url).origin,...(env.ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean)])];
}
export const createAuth:AuthFactory=(env,request,store,options)=>{
    if(!env.AUTH_SECRET||env.AUTH_SECRET.length<32||!env.DATABASE_URL)throw new HttpError(503,'auth_not_configured');
    return createAuthWithDatabase(env,request,store,drizzle(neon(env.DATABASE_URL)),fetch,options);
};
export function createAuthWithDatabase(env:Env,request:Request,store:Database,database:Parameters<typeof drizzleAdapter>[0],mailFetch:typeof fetch=fetch,options?:AuthOptions):AuthService {
    if(!env.AUTH_SECRET||env.AUTH_SECRET.length<32)throw new HttpError(503,'auth_not_configured');
    const origins=authOrigins(env,request);
    // Vercel's exact-host rewrite keeps cookies first-party. Never accept arbitrary forwarded hosts.
    const forwarded=request.headers.get('X-Forwarded-Host');
    const origin=forwarded&&origins.includes('https://'+forwarded)?'https://'+forwarded:new URL(request.url).origin;
    const government=options?.government===true,mail=!government&&authMailEnabled(env);
    const emailLink=(kind:string,token:string)=>origin+'/#'+kind+'='+encodeURIComponent(token);
    const auth=betterAuth({
        appName:government?'通報示範管理':'機車安全預警',baseURL:origin,basePath:'/api/auth',secret:government?env.AUTH_SECRET+':government-demo':env.AUTH_SECRET,
        database:drizzleAdapter(database,{provider:'pg',schema}),
        trustedOrigins:origins,
        databaseHooks:{user:{create:{before:async(user,context)=>options?.verifiedSignup&&context?.path==='/sign-up/email'?{data:{...user,emailVerified:true}}:undefined}},
            // Better Auth's rememberMe:false otherwise uses a fixed 24-hour expiry.
            session:{create:{before:async(session)=>government?{data:{...session,expiresAt:new Date(Date.now()+8*3600_000)}}:undefined}}},
        emailAndPassword:{enabled:true,disableSignUp:government,minPasswordLength:8,maxPasswordLength:128,
            requireEmailVerification:false,autoSignIn:true,password:passwordFunctions(store),
            resetPasswordTokenExpiresIn:900,revokeSessionsOnPasswordReset:true,
            ...(mail?{sendResetPassword:async({user,token}:{user:{id:string;email:string};token:string})=>{
                // Never turn a Google-only account into a password account via reset.
                const credential=await store.query("SELECT id FROM auth_account WHERE user_id=$1 AND provider_id='credential' AND password IS NOT NULL",[user.id]);
                if(credential.length)await sendAuthMail(env,store,user.email,'reset',emailLink('password-reset',token),mailFetch);
            }}:{})},
        verification:{storeIdentifier:{default:'plain',overrides:{'reset-password:':'hashed'}}},
        ...(mail?{emailVerification:{expiresIn:1800,sendOnSignUp:false,sendOnSignIn:false,autoSignInAfterVerification:false,
            // Legacy password accounts may explicitly request a verification link.
            sendVerificationEmail:async({user,token}:{user:{id:string;email:string};token:string})=>{
                const identifier=await tokenIdentifier(token);
                try{
                    await store.query("INSERT INTO auth_verification(id,identifier,value,expires_at,created_at,updated_at) VALUES($1,$2,$3,now()+interval '30 minutes',now(),now())",[crypto.randomUUID(),identifier,user.id]);
                    await sendAuthMail(env,store,user.email,'verify',emailLink('verify-email',token),mailFetch);
                }catch(error){
                    await store.query('DELETE FROM auth_verification WHERE identifier=$1',[identifier]).catch(()=>{});
                    throw error;
                }
            }}}:{}),
        socialProviders:!government&&env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET?{
            google:{clientId:env.GOOGLE_CLIENT_ID,clientSecret:env.GOOGLE_CLIENT_SECRET}
        }:{},
        account:{accountLinking:{enabled:false},encryptOAuthTokens:true},
        session:{expiresIn:government?8*3600:7*24*3600,updateAge:government?3600:24*3600,cookieCache:{enabled:false}},
        advanced:{useSecureCookies:origin.startsWith('https:'),cookiePrefix:government?'accident-government':'accident',
            defaultCookieAttributes:{httpOnly:true,sameSite:'lax',path:government?'/api/government':'/'},
            ipAddress:{ipAddressHeaders:['cf-connecting-ip']}},
        rateLimit:{enabled:true,window:60,max:60,customStorage:{consume:(key,rule)=>consumeLimit(store,key,rule)},
            customRules:{'/sign-in/email':{window:600,max:10},'/sign-up/email':{window:900,max:5},
                '/sign-in/social':{window:600,max:10},'/request-password-reset':{window:3600,max:10},
                '/reset-password':{window:600,max:10},'/send-verification-email':{window:600,max:5},'/get-session':false}},
        logger:{disabled:true}
    });
    return auth as unknown as AuthService;
};
