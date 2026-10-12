import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drizzle} from 'drizzle-orm/pglite';
import {prepareDatabase} from './fixtures';
import {createApp,type Database,type Env} from '../src/index';
import {createAuthWithDatabase} from '../src/auth';
import {authMailBudget,authMailEnabled,mailContent,sendAuthMail} from '../src/authMail';
import * as schema from '../src/auth-schema';

const mailEnv={AUTH_MAIL_ENABLED:'1',GMAIL_CLIENT_ID:'test-client',GMAIL_CLIENT_SECRET:'test-client-secret',GMAIL_REFRESH_TOKEN:'test-refresh-token'};
function decode(raw:string){return Buffer.from(Buffer.from(raw,'base64url').toString().split('\r\n\r\n')[1].replace(/\r\n/g,''),'base64').toString();}
async function fixture(){
 const pg=await prepareDatabase(),store:Database={query:async(text,values=[])=> (await pg.query<Record<string,unknown>>(text,values)).rows},db=drizzle(pg,{schema}),sent:string[]=[];
 let failing=false;
 const send:typeof fetch=async(url,options)=>{
  assert.equal(options?.redirect,'manual');assert.ok(options?.signal);assert.equal(new Headers(options?.headers).has('Cookie'),false);
  if(String(url)==='https://oauth2.googleapis.com/token')return failing?new Response(null,{status:503}):Response.json({access_token:'test-access',token_type:'Bearer'});
  assert.equal(String(url),'https://gmail.googleapis.com/gmail/v1/users/accidentapi.notify%40gmail.com/messages/send');
  sent.push(decode(JSON.parse(String(options?.body)).raw));return Response.json({id:'fixture-only'});
 };
 const env:Env={...mailEnv,AUTH_SECRET:'isolated-mail-tests-secret-at-least-32-characters',DATABASE_URL:'isolated',ALLOWED_ORIGINS:'https://worker.test'};
 const app=createApp(()=>store,(env,request,store,options)=>createAuthWithDatabase(env,request,store,db,send,options),send);
 const call=(path:string,body?:unknown,cookie?:string,ip='fixture-ip')=>app.fetch(new Request('https://worker.test'+path,{method:body===undefined?'GET':'POST',headers:{Origin:'https://worker.test','cf-connecting-ip':ip,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)}),env);
 const credentials={email:'mail-rider@example.invalid',password:'original-test-password',name:'Rider'};
 const issued=await call('/api/auth/signup-code',{email:credentials.email});assert.equal(issued.status,200);
 const challenge=(await issued.json() as {challenge:string}).challenge,code=sent.at(-1)!.match(/驗證碼是：([0-9]{6})/)![1];
 const signup=await call('/api/auth/sign-up/email',{...credentials,challenge,code});assert.equal(signup.status,200);const cookie=signup.headers.get('set-cookie')!.split(';')[0];
 const signupMail=sent.splice(0);
 return {pg,store,sent,signupMail,env,send,call,credentials,cookie,fail(){failing=true;},recover(){failing=false;},async clearLimits(){await pg.exec('DELETE FROM auth_rate_limit');}};
}
const lastToken=(sent:string[],kind:string)=>new URLSearchParams(new URL(sent.at(-1)!.match(/https:\/\/worker\.test\/#[^\s]+/)![0]).hash.slice(1)).get(kind)!;

test('Resuming validates the pending challenge without mail, passwords, accounts or verification guesses',async()=>{
 const f=await fixture();try{
  await f.clearLimits();const email='resume@example.invalid';
  const {challenge}=await (await f.call('/api/auth/signup-code',{email})).json() as {challenge:string};
  const code=f.sent.at(-1)!.match(/驗證碼是：([0-9]{6})/)![1],sent=f.sent.length;
  const resume=await f.call('/api/auth/signup-code/resume',{email,challenge});assert.equal(resume.status,200);
  assert.equal(resume.headers.get('cache-control'),'no-store');assert.equal(resume.headers.has('set-cookie'),false);
  const state=await resume.json() as {active:boolean;expiresIn:number;resendAfter:number};
  assert.equal(state.active,true);assert.ok(state.expiresIn>0&&state.expiresIn<=600);assert.ok(state.resendAfter>0&&state.resendAfter<=60);
  assert.equal(f.sent.length,sent);assert.equal((await f.pg.query('SELECT id FROM auth_user WHERE email=$1',[email])).rows.length,0);
  assert.equal((await f.pg.query("SELECT key FROM auth_rate_limit WHERE key LIKE 'signup-code:%'")).rows.length,0);
  assert.deepEqual(await (await f.call('/api/auth/signup-code/resume',{email:'other@example.invalid',challenge})).json(),{active:false,expiresIn:0,resendAfter:0});
  assert.equal((await f.call('/api/auth/signup-code/resume',{email,challenge:'invalid'})).status,400);
  assert.equal((await f.call('/api/auth/sign-up/email',{email,password:'12345678',challenge,code})).status,200);
  assert.deepEqual(await (await f.call('/api/auth/signup-code/resume',{email,challenge})).json(),{active:false,expiresIn:0,resendAfter:0});
  await f.clearLimits();const expired=await (await f.call('/api/auth/signup-code',{email:'expired-resume@example.invalid'})).json() as {challenge:string};
  await f.pg.exec("UPDATE auth_verification SET expires_at=now()-interval '1 second'");
  assert.deepEqual(await (await f.call('/api/auth/signup-code/resume',{email:'expired-resume@example.invalid',challenge:expired.challenge})).json(),{active:false,expiresIn:0,resendAfter:0});
 }finally{await f.pg.close();}
});
test('Signup verifies before account creation and mail outages never create accounts',async()=>{
 const f=await fixture();try{
  assert.equal(f.signupMail.length,1);assert.match(f.signupMail[0],/驗證碼是：[0-9]{6}/);assert.doesNotMatch(f.signupMail[0],/verify-email/);
  assert.equal((await f.pg.query<{email_verified:boolean}>('SELECT email_verified FROM auth_user WHERE email=$1',[f.credentials.email])).rows[0].email_verified,true);
  await f.clearLimits();f.fail();const credentials={email:'second-rider@example.invalid',password:'12345678',name:'Rider 2'};
  assert.equal((await f.call('/api/auth/signup-code',{email:credentials.email})).status,503);
  assert.equal((await f.pg.query('SELECT id FROM auth_user WHERE email=$1',[credentials.email])).rows.length,0);
  assert.equal((await f.call('/api/auth/sign-up/email',{...credentials,emailVerified:true})).status,400);
  assert.equal((await f.call('/api/auth/sign-in/email',credentials)).status,401);
 }finally{await f.pg.close();}
});

test('Codes bind the email, expire, reject replay and permit only five guesses; 8-character passwords work',async()=>{
 const f=await fixture();try{
  await f.clearLimits();const email='code-rider@example.invalid',credentials={email,password:'12345678'};
  const issue=await f.call('/api/auth/signup-code',{email});assert.equal(issue.status,200);assert.equal(issue.headers.has('set-cookie'),false);
  const {challenge}=await issue.json() as {challenge:string},code=f.sent.at(-1)!.match(/驗證碼是：([0-9]{6})/)![1];
  assert.equal((await f.pg.query('SELECT id FROM auth_user WHERE email=$1',[email])).rows.length,0);
  const rows=(await f.pg.query<{value:string;identifier:string}>('SELECT identifier,value FROM auth_verification')).rows;
  assert.ok(rows.every(r=>!r.value.includes(code)&&!r.value.includes(credentials.password)&&!r.identifier.includes(challenge)));
  assert.equal((await f.call('/api/auth/signup-code',{email})).status,429);
  assert.equal((await f.call('/api/auth/sign-up/email',{...credentials,challenge,code,password:'1234567'})).status,400);
  assert.equal((await f.call('/api/auth/sign-up/email',{...credentials,challenge,code,email:'other@example.invalid'})).status,400);
  const responses=await Promise.all([1,2].map(()=>f.call('/api/auth/sign-up/email',{...credentials,challenge,code})));
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,400]);
  const success=responses.find(r=>r.status===200)!;assert.ok(success.headers.get('set-cookie'));
  assert.equal((await success.json() as {user:{emailVerified:boolean}}).user.emailVerified,true);
  assert.equal((await f.call('/api/auth/sign-up/email',{...credentials,challenge,code})).status,400);
  await f.clearLimits();
  const expired=await (await f.call('/api/auth/signup-code',{email:'expired@example.invalid'})).json() as {challenge:string};
  const expiredCode=f.sent.at(-1)!.match(/驗證碼是：([0-9]{6})/)![1];
  await f.pg.exec("UPDATE auth_verification SET expires_at=now()-interval '1 second'");
  assert.equal((await f.call('/api/auth/sign-up/email',{email:'expired@example.invalid',password:'12345678',challenge:expired.challenge,code:expiredCode})).status,400);
  const pending=await (await f.call('/api/auth/signup-code',{email:'attempts@example.invalid'})).json() as {challenge:string};
  const correct=f.sent.at(-1)!.match(/驗證碼是：([0-9]{6})/)![1],wrong=correct==='000000'?'111111':'000000';
  for(let i=0;i<5;i++)assert.equal((await f.call('/api/auth/sign-up/email',{email:'attempts@example.invalid',password:'12345678',challenge:pending.challenge,code:wrong})).status,400);
  assert.equal((await f.call('/api/auth/sign-up/email',{email:'attempts@example.invalid',password:'12345678',challenge:pending.challenge,code:correct})).status,400);
  assert.equal((await f.pg.query('SELECT id FROM auth_user WHERE email=$1',['attempts@example.invalid'])).rows.length,0);
 }finally{await f.pg.close();}
});

test('Resending invalidates the older challenge without creating accounts; unconfigured mail cannot bypass verification',async()=>{
 const f=await fixture();try{
  await f.clearLimits();const email='resend@example.invalid';
  const first=await (await f.call('/api/auth/signup-code',{email})).json() as {challenge:string},firstCode=f.sent.at(-1)!.match(/驗證碼是：([0-9]{6})/)![1];
  await f.clearLimits();const second=await (await f.call('/api/auth/signup-code',{email})).json() as {challenge:string},secondCode=f.sent.at(-1)!.match(/驗證碼是：([0-9]{6})/)![1];
  assert.equal((await f.call('/api/auth/sign-up/email',{email,password:'12345678',challenge:first.challenge,code:firstCode})).status,400);
  f.env.AUTH_MAIL_ENABLED='0';
  assert.equal((await f.call('/api/auth/sign-up/email',{email,password:'12345678',challenge:second.challenge,code:secondCode})).status,503);
  assert.equal((await f.pg.query('SELECT id FROM auth_user WHERE email=$1',[email])).rows.length,0);
 }finally{await f.pg.close();}
});

test('Gmail sender uses server-only refresh credentials, Unicode-safe MIME and refuses malformed recipients or redirects',async()=>{
 assert.equal(authMailEnabled({...mailEnv,GMAIL_REFRESH_TOKEN:''}),false);
 assert.equal(authMailEnabled({...mailEnv,AUTH_MAIL_AUTHORIZED_UNTIL:'2000-01-01T00:00:00Z'}),false);
 assert.equal(authMailEnabled({...mailEnv,AUTH_MAIL_AUTHORIZED_UNTIL:'invalid'}),false);
 assert.equal(authMailEnabled({...mailEnv,AUTH_MAIL_AUTHORIZED_UNTIL:'2099-01-01T00:00:00Z'}),true);
 assert.match(decode(mailContent('rider@example.invalid','reset','https://worker.test/#password-reset=test')),/15 分鐘/);
 assert.throws(()=>mailContent('rider@example.invalid\r\nBcc: other@example.invalid','verify','https://worker.test/'));
 const f=await fixture();try{
  const crossOrigin=await createApp(()=>f.store).fetch(new Request('https://worker.test/api/auth/request-password-reset',{method:'POST',headers:{Origin:'https://evil.test','Content-Type':'application/json'},body:JSON.stringify({email:f.credentials.email})}),f.env);
  assert.equal(crossOrigin.status,403);assert.equal(f.sent.length,0);
  await sendAuthMail(f.env,f.store,'rider@example.invalid','verify','https://worker.test/#verify-email=test',f.send);assert.equal(f.sent.length,1);
  await assert.rejects(sendAuthMail(f.env,f.store,'rider@example.invalid','verify','https://worker.test/',async()=>new Response(null,{status:302,headers:{Location:'https://evil.test'}})),/auth_mail_unavailable/);
 }finally{await f.pg.close();}
});
test('Email verification is private, explicit, single-use and never creates a login session',async()=>{
 const f=await fixture();try{
  await f.pg.query('UPDATE auth_user SET email_verified=false WHERE email=$1',[f.credentials.email]);
  const status=await (await f.call('/api/account/security',undefined,f.cookie)).json();assert.deepEqual(status,{emailVerified:false,passwordAccount:true,mailEnabled:true});
  assert.equal((await f.call('/api/auth/send-verification-email',{email:f.credentials.email})).status,401);
  assert.equal((await f.call('/api/auth/send-verification-email',{email:'other@example.invalid'},f.cookie)).status,403);
  await f.clearLimits();assert.equal((await f.call('/api/auth/send-verification-email',{email:f.credentials.email},f.cookie)).status,200);
  const token=lastToken(f.sent,'verify-email');assert.ok(token);
  const rows=(await f.pg.query<{identifier:string}>('SELECT identifier FROM auth_verification')).rows;assert.ok(rows.every(r=>!r.identifier.includes(token)));
  assert.equal((await f.call('/api/auth/verify-email?token='+token)).status,405);
  const verified=await f.call('/api/auth/verify-email',{token});assert.equal(verified.status,200,await verified.clone().text());assert.equal(verified.headers.has('set-cookie'),false);
  assert.equal((await f.call('/api/auth/verify-email',{token})).status,400);
  assert.equal((await f.call('/api/account/security',undefined,f.cookie)).status,200);
  assert.equal((await f.pg.query<{email_verified:boolean}>('SELECT email_verified FROM auth_user WHERE email=$1',[f.credentials.email])).rows[0].email_verified,true);
 }finally{await f.pg.close();}
});
test('Reset tokens are hashed, single-use, expire and revoke every prior session after a valid password change',async()=>{
 const f=await fixture();try{
  assert.equal((await f.call('/api/auth/request-password-reset',{email:f.credentials.email,redirectTo:'https://evil.test/'})).status,400);
  assert.equal((await f.call('/api/auth/request-password-reset',{email:f.credentials.email})).status,200);
  const token=lastToken(f.sent,'password-reset');assert.ok(token);
  const rows=(await f.pg.query<{identifier:string}>('SELECT identifier FROM auth_verification')).rows;assert.ok(rows.every(r=>!r.identifier.includes(token)));
  const newPassword='updated-test-password';
  const changed=await f.call('/api/auth/reset-password',{token,newPassword});assert.equal(changed.status,200,await changed.clone().text());
  assert.equal(await (await f.call('/api/auth/get-session',undefined,f.cookie)).json(),null);
  assert.equal((await f.call('/api/auth/reset-password',{token,newPassword:'another-test-password'})).status,400);
  assert.equal((await f.call('/api/auth/sign-in/email',f.credentials)).status,401);
  assert.equal((await f.call('/api/auth/sign-in/email',{...f.credentials,password:newPassword})).status,200);
  await f.clearLimits();await f.call('/api/auth/request-password-reset',{email:f.credentials.email});const expired=lastToken(f.sent,'password-reset');
  await f.pg.exec("UPDATE auth_verification SET expires_at=now()-interval '1 second'");
  assert.equal((await f.call('/api/auth/reset-password',{token:expired,newPassword})).status,400);
 }finally{await f.pg.close();}
});
test('Unknown and Google-only accounts receive the same reset response and no mail or new password account',async()=>{
 const f=await fixture();try{
  await f.pg.query("INSERT INTO auth_user(id,name,email,email_verified,created_at,updated_at) VALUES('google-only','Google','google@example.invalid',true,now(),now())");
  const absent=await (await f.call('/api/auth/request-password-reset',{email:'absent@example.invalid'})).json();
  const google=await (await f.call('/api/auth/request-password-reset',{email:'google@example.invalid'})).json();assert.deepEqual(google,absent);assert.equal(f.sent.length,0);
  f.fail();const failed=await f.call('/api/auth/request-password-reset',{email:f.credentials.email});assert.equal(failed.status,200);assert.deepEqual(await failed.json(),absent);
  assert.equal((await f.pg.query('SELECT id FROM auth_account WHERE user_id=\'google-only\'')).rows.length,0);
 }finally{await f.pg.close();}
});
test('Mail requests retain recipient limits independently of the monthly sending budget',async()=>{
 const f=await fixture();try{
  for(let i=0;i<2;i++)assert.equal((await f.call('/api/auth/request-password-reset',{email:'unknown@example.invalid'},undefined,'ip-'+i)).status,200);
  assert.equal((await f.call('/api/auth/request-password-reset',{email:'unknown@example.invalid'},undefined,'another-ip')).status,429);
 }finally{await f.pg.close();}
});

test('Mail budget follows Taiwan calendar months including leap February and year rollover',()=>{
 for(const [before,after,month] of [
  ['2026-10-31T15:59:59.999Z','2026-10-31T16:00:00Z','2026-11'],
  ['2028-02-29T15:59:59.999Z','2028-02-29T16:00:00Z','2028-03'],
  ['2026-12-31T15:59:59.999Z','2026-12-31T16:00:00Z','2027-01']
 ]){
  assert.notEqual(authMailBudget(Date.parse(before)).key,authMailBudget(Date.parse(after)).key);
  assert.equal(authMailBudget(Date.parse(after)).key,'auth-mail-month:'+month);
 }
});

test('All mail types share 1500 monthly attempts, failures count, concurrent last attempts cannot overspend, next month resets',async(t)=>{
 const f=await fixture();try{
  await f.clearLimits();
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-10-01T00:00:00+08:00')});
  const {key}=authMailBudget();
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
  const bucket=Buffer.from(digest).toString('hex');
  await f.pg.query('INSERT INTO auth_rate_limit(key,count,start_ms) VALUES($1,1497,$2)',[bucket,Date.now()]);
  // Former daily cap has no effect; the monthly budget also survives all 31 days.
  const oldDigest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('auth-mail-day:2026-10-31'));
  await f.pg.query('INSERT INTO auth_rate_limit(key,count,start_ms) VALUES($1,50,$2)',[Buffer.from(oldDigest).toString('hex'),Date.now()]);
  t.mock.timers.setTime(Date.parse('2026-10-31T15:59:59Z'));
  await sendAuthMail(f.env,f.store,f.credentials.email,'signup-code','123456',f.send);
  f.fail();
  await assert.rejects(sendAuthMail(f.env,f.store,f.credentials.email,'reset','https://worker.test/',f.send),/auth_mail_unavailable/);
  f.recover();
  const results=await Promise.allSettled([1,2].map(()=>sendAuthMail(f.env,f.store,f.credentials.email,'verify','https://worker.test/',f.send)));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const rejected=results.find(r=>r.status==='rejected') as PromiseRejectedResult;
  assert.match(String(rejected.reason),/auth_mail_quota/);
  assert.equal(f.sent.length,2);
  await assert.rejects(sendAuthMail(f.env,f.store,f.credentials.email,'signup-code','123456',f.send),/auth_mail_quota/);
  t.mock.timers.setTime(Date.parse('2026-10-31T16:00:00Z'));
  await sendAuthMail(f.env,f.store,f.credentials.email,'reset','https://worker.test/',f.send);
  assert.equal(f.sent.length,3);
 }finally{t.mock.timers.reset();await f.pg.close();}
});
