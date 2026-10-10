import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drizzle} from 'drizzle-orm/pglite';
import {prepareDatabase} from './fixtures';
import {createApp,type Database,type Env} from '../src/index';
import {createAuthWithDatabase,passwordFunctions,consumeLimit} from '../src/auth';
import * as schema from '../src/auth-schema';

test('real authentication hashes passwords, verifies sessions, enforces ownership and revokes logout',async()=>{
    const pg=await prepareDatabase();
    try{
        const store:Database={query:async(text,values=[])=> (await pg.query<Record<string,unknown>>(text,values)).rows};
        const db=drizzle(pg,{schema});
        const env:Env={AUTH_SECRET:'isolated-test-secret-at-least-32-characters',DATABASE_URL:'isolated',ALLOWED_ORIGINS:'https://worker.test'};
        const app=createApp(()=>store,(env,request,store)=>createAuthWithDatabase(env,request,store,db));
        const call=(path:string,body?:unknown,cookie?:string,method?:string,origin='https://worker.test')=>app.fetch(new Request('https://worker.test'+path,{method:method||(body===undefined?'GET':'POST'),headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)}),env);
        const credentials={email:'rider@example.invalid',password:'請保護密碼'.repeat(10)+'X',name:'Rider'};
        const seed=(body:unknown)=>createAuthWithDatabase(env,new Request('https://worker.test/'),store,db).handler(new Request('https://worker.test/api/auth/sign-up/email',{method:'POST',headers:{Origin:'https://worker.test','Content-Type':'application/json'},body:JSON.stringify(body)}));
        assert.equal((await call('/api/auth/sign-up/email',credentials)).status,503);
        const signup=await seed(credentials);
        assert.equal(signup.status,200,await signup.clone().text());
        const rawCookie=signup.headers.get('set-cookie')!;
        assert.match(rawCookie,/HttpOnly/i);assert.match(rawCookie,/Secure/i);assert.match(rawCookie,/SameSite=Lax/i);
        const cookie=rawCookie.split(';')[0];
        const stored=(await pg.query<{password:string}>('SELECT password FROM auth_account WHERE provider_id=\'credential\'')).rows[0].password;
        assert.match(stored,/^bcrypt-sha256-v1:\$2/);assert.ok(!stored.includes(credentials.password));
        assert.equal(await passwordFunctions(store).verify({hash:stored,password:credentials.password+'different'}),false);
        assert.equal((await call('/api/auth/sign-in/email',{...credentials,password:'wrong-password'})).status,401);
        const session=await (await call('/api/auth/get-session',undefined,cookie)).json() as {user:{id:string}};
        assert.ok(session.user.id);
        const payload={type:'施工',latitude:22.73,longitude:120.28};
        assert.equal((await call('/api/reports',payload)).status,401);
        assert.equal((await call('/api/reports',payload,cookie,undefined,'https://evil.test')).status,403);
        const saved=await call('/api/reports',payload,cookie);assert.equal(saved.status,200);
        const id=(await saved.json() as {id:number}).id;
        // The old unauthenticated Java DELETE cannot reach new authenticated rows.
        assert.equal((await pg.query('DELETE FROM user_reports WHERE id=$1 RETURNING id',[id])).rows.length,0);
        assert.equal((await pg.query('SELECT id FROM auth_reports WHERE id=$1',[id])).rows.length,1);
        const anonymous=await (await call('/api/reports')).json() as Record<string,unknown>[];
        assert.equal(anonymous[0].canResolve,false);assert.equal('user_id' in anonymous[0],false);
        const own=await (await call('/api/reports',undefined,cookie)).json() as {canResolve:boolean}[];assert.equal(own[0].canResolve,true);
        const other=await seed({email:'other@example.invalid',password:'other-test-password',name:'Other'});
        assert.equal(other.status,200);const otherCookie=other.headers.get('set-cookie')!.split(';')[0];
        assert.equal((await call('/api/reports/'+id,undefined,otherCookie,'DELETE')).status,403);
        await pg.query('INSERT INTO user_reports(accident_type,latitude,longitude) VALUES ($1,$2,$3)',['legacy',22.73,120.28]);
        const legacy=(await pg.query<{id:number}>('SELECT id FROM user_reports WHERE user_id IS NULL')).rows[0].id;
        assert.equal((await call('/api/reports/'+legacy,undefined,cookie,'DELETE')).status,403);
        assert.equal((await call('/api/reports/'+id,undefined,cookie,'DELETE')).status,200);
        assert.equal((await call('/api/auth/request-password-reset',{email:credentials.email})).status,503);
        const profile={nickname:'Rider updated',commuteOut:'07:45',commuteBack:'',motorcycleBrand:'Test',motorcycleModel:'Model'};
        assert.equal((await call('/api/profile',profile,cookie)).status,200);
        assert.equal((await (await call('/api/auth/get-session',undefined,cookie)).json() as {user:{name:string}}).user.name,profile.nickname);
        assert.equal((await (await call('/api/profile',undefined,otherCookie)).json() as {nickname:string}).nickname,'Other');
        assert.equal((await call('/api/auth/sign-out',{},cookie)).status,200);
        assert.equal((await call('/api/profile',profile,cookie)).status,401);
        assert.equal(await (await call('/api/auth/get-session',undefined,cookie)).json(),null);
        assert.equal((await call('/api/reports',payload,cookie)).status,401);
        const login=await call('/api/auth/sign-in/email',credentials);assert.equal(login.status,200);
        await pg.exec("UPDATE auth_session SET expires_at=now()-interval '1 day'");
        assert.equal((await call('/api/reports',payload,login.headers.get('set-cookie')!.split(';')[0])).status,401);
        assert.equal((await seed({...credentials,password:'short',email:'short@example.invalid'})).status,400);
    }finally{await pg.close();}
});

test('authentication rate limiting consumes attempts atomically and never stores raw IP keys',async()=>{
    const pg=await prepareDatabase();
    try{
        const store:Database={query:async(text,values=[])=> (await pg.query<Record<string,unknown>>(text,values)).rows};
        const results=await Promise.all(Array.from({length:12},()=>consumeLimit(store,'private-ip/login',{window:60,max:5})));
        assert.equal(results.filter(r=>r.allowed).length,5);
        assert.ok(results.filter(r=>!r.allowed).every(r=>(r.retryAfter||0)>0));
        const row=(await pg.query<{key:string,count:number}>('SELECT key,count FROM auth_rate_limit')).rows[0];
        assert.match(row.key,/^[a-f0-9]{64}$/);assert.equal(row.count,12);
    }finally{await pg.close();}
});

test('Google OAuth binds state, rejects forged returns, and keeps configuration secrets server-side',async()=>{
    const pg=await prepareDatabase();
    try{
        const store:Database={query:async(text,values=[])=> (await pg.query<Record<string,unknown>>(text,values)).rows};
        const db=drizzle(pg,{schema});
        const env:Env={AUTH_SECRET:'isolated-state-test-secret-over-32-characters',DATABASE_URL:'isolated',GOOGLE_CLIENT_ID:'isolated-client.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'isolated-provider-secret',ALLOWED_ORIGINS:'https://worker.test,https://frontend.test'};
        const app=createApp(()=>store,(env,request,store)=>createAuthWithDatabase(env,request,store,db));
        const request=(url:string,body?:unknown,origin?:string)=>new Request('https://worker.test'+url,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(origin?{Origin:origin}:{})},body:body?JSON.stringify(body):undefined});
        assert.deepEqual(await (await app.fetch(request('/api/auth/config'),env)).json(),{emailEnabled:true,signupCodeEnabled:false,googleEnabled:true,passwordResetEnabled:false,emailVerificationEnabled:false});
        const payload={provider:'google',callbackURL:'https://worker.test/?auth_return=1',disableRedirect:true};
        assert.equal((await app.fetch(request('/api/auth/sign-in/social',payload),env)).status,403);
        const start=await app.fetch(request('/api/auth/sign-in/social',payload,'https://worker.test'),env);assert.equal(start.status,200);
        const url=new URL((await start.json() as {url:string}).url);assert.equal(url.origin,'https://accounts.google.com');
        assert.ok(url.searchParams.get('state'));assert.equal(url.searchParams.get('redirect_uri'),'https://worker.test/api/auth/callback/google');
        assert.deepEqual(new Set(url.searchParams.get('scope')!.split(' ')),new Set(['openid','email','profile']));
        const forged=await app.fetch(request('/api/auth/callback/google?code=forged&state=forged'),env);
        assert.ok(forged.status>=300&&forged.status<400);assert.match(forged.headers.get('location')||'',/error/);assert.equal(forged.headers.has('set-cookie'),false);
        assert.equal((await pg.query<{count:number}>('SELECT count(*)::int AS count FROM auth_user')).rows[0].count,1);
        const evil=await app.fetch(request('/api/auth/sign-in/social',{...payload,callbackURL:'https://evil.test/'},'https://worker.test'),env);assert.equal(evil.status,403);
    }finally{await pg.close();}
});
