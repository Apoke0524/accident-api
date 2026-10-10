import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drizzle} from 'drizzle-orm/pglite';
import {prepareDatabase} from './fixtures';
import {createApp,type Database,type Env} from '../src/index';
import {createAuthWithDatabase} from '../src/auth';
import {authMailEnabled,mailContent,sendAuthMail} from '../src/authMail';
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
 const app=createApp(()=>store,(env,request,store)=>createAuthWithDatabase(env,request,store,db,send));
 const call=(path:string,body?:unknown,cookie?:string,ip='fixture-ip')=>app.fetch(new Request('https://worker.test'+path,{method:body===undefined?'GET':'POST',headers:{Origin:'https://worker.test','cf-connecting-ip':ip,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)}),env);
 const credentials={email:'mail-rider@example.invalid',password:'original-test-password',name:'Rider'};
 const signup=await call('/api/auth/sign-up/email',credentials);assert.equal(signup.status,200);const cookie=signup.headers.get('set-cookie')!.split(';')[0];
 const signupMail=sent.splice(0);
 return {pg,store,sent,signupMail,env,send,call,credentials,cookie,fail(){failing=true;},recover(){failing=false;},async clearLimits(){await pg.exec('DELETE FROM auth_rate_limit');}};
}
const lastToken=(sent:string[],kind:string)=>new URLSearchParams(new URL(sent.at(-1)!.match(/https:\/\/worker\.test\/#[^\s]+/)![0]).hash.slice(1)).get(kind)!;
test('Signup automatically sends verification to the entered email; mail outages preserve the created account and allow resend',async()=>{
 const f=await fixture();try{
  assert.equal(f.signupMail.length,1);assert.ok(lastToken(f.signupMail,'verify-email'));
  assert.match(Buffer.from(mailContent(f.credentials.email,'verify','https://worker.test/'),'base64url').toString(),/To: mail-rider@example\.invalid\r\n/);
  await f.clearLimits();f.fail();
  const credentials={email:'second-rider@example.invalid',password:'second-test-password',name:'Rider 2'};
  const signup=await f.call('/api/auth/sign-up/email',credentials);assert.equal(signup.status,200);
  assert.ok(signup.headers.get('set-cookie'));assert.equal(f.sent.length,0);
  assert.equal((await f.call('/api/auth/sign-in/email',credentials)).status,200);
  const row=(await f.pg.query<{email_verified:boolean}>('SELECT email_verified FROM auth_user WHERE email=$1',[credentials.email])).rows[0];assert.equal(row.email_verified,false);
  f.recover();await f.clearLimits();
  const secondCookie=signup.headers.get('set-cookie')!.split(';')[0];
  assert.equal((await f.call('/api/auth/send-verification-email',{email:credentials.email},secondCookie)).status,200);
  assert.equal(f.sent.length,1);assert.ok(lastToken(f.sent,'verify-email'));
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
test('Mail requests enforce same-origin writes, recipient limits and a shared daily sending budget',async()=>{
 const f=await fixture();try{
  for(let i=0;i<2;i++)assert.equal((await f.call('/api/auth/request-password-reset',{email:'unknown@example.invalid'},undefined,'ip-'+i)).status,200);
  assert.equal((await f.call('/api/auth/request-password-reset',{email:'unknown@example.invalid'},undefined,'another-ip')).status,429);
  // Budget is consumed even for failed provider calls; separate requests cannot exceed it.
  const dayKey='auth-mail-day:'+new Date().toISOString().slice(0,10);
  const {consumeLimit}=await import('../src/auth');for(let i=0;i<50;i++)await consumeLimit(f.store,dayKey,{window:86400,max:50});
  await assert.rejects(sendAuthMail(f.env,f.store,f.credentials.email,'verify','https://worker.test/',f.send),/auth_mail_quota/);
 }finally{await f.pg.close();}
});
