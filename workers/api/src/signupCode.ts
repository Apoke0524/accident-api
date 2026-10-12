import {HttpError,type Database,type Env} from './index';
import {consumeLimit} from './auth';
import {authMailEnabled,sendAuthMail,tokenIdentifier} from './authMail';

export function signupEmail(value:unknown):string {
    if(typeof value!=='string')throw new HttpError(400,'invalid_email');
    const email=value.trim().toLowerCase();
    if(email.length>254||! /^[^\s<>\r\n@]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email))throw new HttpError(400,'invalid_email');
    return email;
}
async function codeHash(secret:string,challenge:string,code:string){
    const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const digest=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(challenge+':'+code));
    return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
const identifier=async(challenge:string)=>'signup-code:'+await tokenIdentifier(challenge);
export async function resumeSignupCode(env:Env,store:Database,body:Record<string,unknown>,ip:string){
    if(!authMailEnabled(env)||!env.AUTH_SECRET)throw new HttpError(503,'auth_mail_not_configured');
    const email=signupEmail(body.email);
    if(typeof body.challenge!=='string'||! /^[a-f0-9-]{36}$/.test(body.challenge))throw new HttpError(400,'invalid_signup_code');
    if(!(await consumeLimit(store,'signup-resume-ip:'+ip,{window:600,max:60})).allowed)throw new HttpError(429,'auth_rate_limit');
    const rows=await store.query("SELECT expires_at,created_at FROM auth_verification WHERE identifier=$1 AND value::jsonb->>'email'=$2 AND expires_at>now()",[await identifier(body.challenge),email]);
    const row=rows[0];
    if(!row)return {active:false,expiresIn:0,resendAfter:0};
    const now=Date.now();
    return {active:true,expiresIn:Math.max(0,Math.ceil((new Date(row.expires_at as string).getTime()-now)/1000)),resendAfter:Math.max(0,Math.ceil((new Date(row.created_at as string).getTime()+60000-now)/1000))};
}
export async function issueSignupCode(env:Env,store:Database,value:unknown,ip:string,send:typeof fetch){
    if(!authMailEnabled(env)||!env.AUTH_SECRET)throw new HttpError(503,'auth_mail_not_configured');
    const email=signupEmail(value);
    for(const [key,rule] of [
        ['signup-mail-ip:'+ip,{window:3600,max:10}],
        ['signup-mail-target:'+email,{window:3600,max:5}],
        ['signup-mail-cooldown:'+email,{window:60,max:1}]
    ] as const)if(!(await consumeLimit(store,key,rule)).allowed)throw new HttpError(429,'auth_rate_limit');
    const challenge=crypto.randomUUID();
    let random:number;do{random=crypto.getRandomValues(new Uint32Array(1))[0];}while(random>=4294000000);
    const code=String(random%1000000).padStart(6,'0'),key=await identifier(challenge);
    await store.query("DELETE FROM auth_verification WHERE identifier LIKE 'signup-code:%' AND expires_at<=now()");
    await store.query("DELETE FROM auth_verification WHERE identifier LIKE 'signup-code:%' AND value::jsonb->>'email'=$1",[email]);
    await store.query("INSERT INTO auth_verification(id,identifier,value,expires_at,created_at,updated_at) VALUES($1,$2,$3,now()+interval '10 minutes',now(),now())",
        [crypto.randomUUID(),key,JSON.stringify({email,hash:await codeHash(env.AUTH_SECRET,challenge,code)})]);
    try{await sendAuthMail(env,store,email,'signup-code',code,send);}
    catch(error){await store.query('DELETE FROM auth_verification WHERE identifier=$1',[key]);throw error;}
    return {challenge,expiresIn:600,resendAfter:60};
}
// Verification is consumed atomically before account creation. No password, raw
// code, or plaintext challenge is stored; no account/session exists at send time.
export async function consumeSignupCode(env:Env,store:Database,body:Record<string,unknown>,ip:string){
    if(!authMailEnabled(env)||!env.AUTH_SECRET)throw new HttpError(503,'auth_mail_not_configured');
    const email=signupEmail(body.email);
    if(typeof body.password!=='string'||body.password.length<8||body.password.length>128)throw new HttpError(400,'invalid_password');
    if(typeof body.challenge!=='string'||! /^[a-f0-9-]{36}$/.test(body.challenge)||typeof body.code!=='string'||! /^[0-9]{6}$/.test(body.code))throw new HttpError(400,'invalid_signup_code');
    if(!(await consumeLimit(store,'signup-verify-ip:'+ip,{window:600,max:30})).allowed)throw new HttpError(429,'auth_rate_limit');
    const key=await identifier(body.challenge);
    const attempt=await consumeLimit(store,key,{window:600,max:5});
    if(!attempt.allowed){await store.query('DELETE FROM auth_verification WHERE identifier=$1',[key]);throw new HttpError(400,'invalid_signup_code');}
    const rows=await store.query('SELECT value FROM auth_verification WHERE identifier=$1 AND expires_at>now()',[key]);
    const value=JSON.stringify({email,hash:await codeHash(env.AUTH_SECRET,body.challenge,body.code)});
    const saved=rows[0]?.value;
    let difference=typeof saved==='string'&&saved.length===value.length?0:1;
    if(typeof saved==='string')for(let i=0;i<value.length;i++)difference|=value.charCodeAt(i)^(saved.charCodeAt(i)||0);
    if(difference)throw new HttpError(400,'invalid_signup_code');
    const consumed=await store.query('DELETE FROM auth_verification WHERE identifier=$1 AND value=$2 AND expires_at>now() RETURNING id',[key,value]);
    if(!consumed.length)throw new HttpError(400,'invalid_signup_code');
    return {email,password:body.password,name:email.split('@')[0].slice(0,80)};
}
