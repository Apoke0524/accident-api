import {test} from 'node:test';import assert from 'node:assert/strict';
import {prepareDatabase} from './fixtures';import {createApp,type Database,type Env} from '../src/index';
import {type AuthFactory,createAuthWithDatabase,passwordFunctions} from '../src/auth';
import {drizzle} from 'drizzle-orm/pglite';import * as schema from '../src/auth-schema';
import {readFile} from 'node:fs/promises';

async function fixture(){
 const pg=await prepareDatabase();
 for(const id of ['demo-admin','other','voter-1','voter-2','voter-3'])await pg.query('INSERT INTO auth_user(id,name,email,created_at,updated_at) VALUES($1,$1,$2,now(),now())',[id,id+'@example.invalid']);
 await pg.query("INSERT INTO government_demo_admin(user_id,login_name) VALUES('demo-admin','admin')");
 const store:Database={query:async(t,v)=>(await pg.query(t,v)).rows as Record<string,unknown>[]};
 const auth:AuthFactory=(_env,request,_store,options)=>({handler:async()=>new Response('{}'),api:{getSession:async()=>{
  const cookie=request.headers.get('Cookie')||'',prefix=options?.government?'gov:':'rider:';
  const id=cookie.startsWith(prefix)?cookie.slice(prefix.length):null;
  return id?{user:{id,email:id+'@example.invalid',name:id},session:{id}}:null;
 }}});
 const env:Env={GOVERNMENT_DEMO_ENABLED:'1',IMAGES:{put:async()=>{},get:async()=>new Uint8Array([255,216,255,217]).buffer}};
 const app=createApp(()=>store,auth);
 const call=(path:string,cookie='',body?:unknown,method?:string,origin='https://worker.test')=>app.fetch(new Request('https://worker.test'+path,{method:method||(body===undefined?'GET':'POST'),headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),env);
 const create=async(type='施工',location='815高雄市楠梓區大學路')=>{const r=await call('/api/reports','rider:test-user',{type,location,latitude:22.73,longitude:120.28,imageUrl:'data:image/jpeg;base64,/9j/2Q=='});assert.equal(r.status,200);return (await r.json() as {id:number}).id;};
 return {pg,store,app,env,call,create};
}

test('demo updates are grounded in real reports; closing removes every public entry while owner/admin history stays private',async()=>{
 const f=await fixture();try{
  const id=await f.create(),base='/api/government/reports/'+id;
  assert.equal((await f.call('/api/government/reports')).status,401);
  assert.equal((await f.call('/api/government/reports','rider:test-user')).status,401);
  assert.equal((await f.call('/api/government/reports','gov:other')).status,403);
  assert.equal((await f.call(base+'/progress','rider:test-user',{revision:0,stage:'accepted'})).status,401);
  const detail=await (await f.call(base,'gov:demo-admin')).json() as any;
  assert.equal(detail.id,id);assert.equal(detail.stage,'none');assert.deepEqual(detail.region,{county:'高雄市',district:'楠梓區'});
  assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision:0,stage:'accepted',internalNote:'private-case-note',publicMessage:'<script>literal message</script>'})).status,200);
  const visible=await (await f.call('/api/reports')).json() as any[];
  assert.equal(visible[0].progress.stage,'accepted');assert.equal(visible[0].progress.mode,'demo');assert.ok(visible[0].progress.updatedAt);
  assert.equal(visible[0].progress.messages[0].text,'<script>literal message</script>');
  assert.ok(!JSON.stringify(visible).includes('private-case-note'));assert.ok(!JSON.stringify(visible).includes('demo-admin'));
  assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision:1,stage:'closed',publicMessage:'示範結案，不代表現場安全'})).status,200);
  assert.deepEqual(await (await f.call('/api/reports')).json(),[]);
  assert.equal((await f.call('/api/reports?id='+id)).status,404);
  assert.equal((await f.call('/api/my-reports/'+id)).status,401);
  assert.equal((await f.call('/api/my-reports/'+id,'rider:other')).status,404);
  const own=await (await f.call('/api/my-reports/'+id,'rider:test-user')).json() as any;
  assert.equal(own.stage,'closed');assert.equal(own.removalSource,'demo_closed');assert.equal(own.messages.length,2);
  assert.ok(!JSON.stringify(own).includes('private-case-note'));assert.equal('events' in own,false);assert.equal('closedBy' in own,false);
  assert.equal((await f.call(base+'/photo','gov:demo-admin')).status,200);
  assert.equal((await f.call('/api/my-reports/'+id+'/photo','rider:test-user')).status,200);
  assert.equal((await f.call('/api/my-reports/'+id+'/photo','rider:other')).status,404);
  const admin=await (await f.call(base,'gov:demo-admin')).json() as any;assert.equal(admin.events.length,2);assert.equal(admin.events[1].internalNote,'private-case-note');
  assert.equal((await f.pg.query('SELECT id FROM auth_reports WHERE id=$1',[id])).rows.length,1);
 }finally{await f.pg.close();}
});

test('stage order, revision conflicts, old reports and reasoned undo preserve all independent takedown sources',async()=>{
 const f=await fixture();try{
  const id=await f.create(),base='/api/government/reports/'+id;
  await f.pg.query("UPDATE auth_reports SET created_at=now()-interval '7 days',dedupe_key='historic-fixture' WHERE id=$1",[id]);
  assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision:0,stage:'processing'})).status,200);
  assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision:1,stage:'accepted'})).status,409);
  assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision:0,stage:'closed'})).status,409);
  assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision:1,stage:'closed'})).status,200);
  assert.equal((await f.call(base+'/undo-close','gov:demo-admin',{revision:2})).status,400);
  assert.equal((await f.call(base+'/undo-close','gov:demo-admin',{revision:2,reason:'誤按更正'})).status,200);
  let rows=await (await f.call('/api/reports')).json() as any[];assert.equal(rows[0].progress.stage,'processing');assert.equal(rows[0].freshness,'historical');
  assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision:3,stage:'closed'})).status,200);
  for(const user of ['voter-1','voter-2','voter-3'])assert.equal((await f.call(`/api/reports/${id}/resolution-votes`,'rider:'+user,{})).status,200);
  assert.equal((await f.call(base+'/undo-close','gov:demo-admin',{revision:4,reason:'取消示範結案，但社群排除仍生效'})).status,200);
  assert.deepEqual(await (await f.call('/api/reports')).json(),[]);
  const detail=await (await f.call(base,'gov:demo-admin')).json() as any;
  assert.equal(detail.stage,'processing');assert.equal(detail.removalSource,'community_resolved');
  assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision:5,stage:'closed'})).status,409);
  assert.equal((await f.pg.query<{n:number}>('SELECT count(*)::int AS n FROM government_report_events WHERE report_id=$1',[id])).rows[0].n,5);
  const next=await f.create();assert.notEqual(next,id);
  assert.equal((await (await f.call('/api/government/reports/'+next,'gov:demo-admin')).json() as any).stage,'none');
 }finally{await f.pg.close();}
});

test('pending reports stay outside demo administration; address/filter/pagination and migration do not fabricate regions or rewrite reports',async()=>{
 const f=await fixture();try{
  const old=await f.create('施工','路口測試'),pending=await f.create('其他');
  await f.pg.query("UPDATE auth_reports SET created_at=now()-interval '7 days' WHERE id=$1",[old]);
  assert.equal((await f.call('/api/government/reports/'+pending,'gov:demo-admin')).status,404);
  let rows=await (await f.call('/api/government/reports?view=history&county=unknown','gov:demo-admin')).json() as any;
  assert.equal(rows.reports.length,1);assert.deepEqual(rows.reports[0].region,{county:null,district:null});assert.equal(rows.reports[0].visibility,'earlier');
  const before=(await f.pg.query('SELECT * FROM auth_reports WHERE id=$1',[old])).rows[0];
  await f.pg.exec(await readFile(new URL('../migrations/011-government-demo.sql',import.meta.url),'utf8'));
  assert.deepEqual((await f.pg.query('SELECT * FROM auth_reports WHERE id=$1',[old])).rows[0],before);
  assert.equal((await f.call('/api/government/reports?view=invalid','gov:demo-admin')).status,400);
  assert.equal((await f.call('/api/my-reports/'+pending,'rider:test-user')).status,200);
 }finally{await f.pg.close();}
});

test('separate real admin credential login uses secure scoped cookies, never exposes tokens, cannot register and expires on logout',async()=>{
 const pg=await prepareDatabase();try{
  const store:Database={query:async(t,v)=>(await pg.query(t,v)).rows as Record<string,unknown>[]},db=drizzle(pg,{schema});
  const env:Env={GOVERNMENT_DEMO_ENABLED:'1',AUTH_SECRET:'government-isolated-fixture-secret-32-characters',DATABASE_URL:'isolated',ALLOWED_ORIGINS:'https://worker.test'};
  const password='isolation-fixture-admin-password',hashed=await passwordFunctions(store).hash(password);
  await pg.query("INSERT INTO auth_user(id,name,email,email_verified,created_at,updated_at) VALUES('demo-admin','Demo','admin@example.invalid',true,now(),now())");
  await pg.query("INSERT INTO auth_account(id,account_id,provider_id,user_id,password,created_at,updated_at) VALUES('fixture-account','demo-admin','credential','demo-admin',$1,now(),now())",[hashed]);
  await pg.query("INSERT INTO government_demo_admin(user_id,login_name) VALUES('demo-admin','admin')");
  const app=createApp(()=>store,(env,request,store,options)=>createAuthWithDatabase(env,request,store,db,fetch,options));
  const call=(path:string,b?:unknown,cookie='',origin='https://worker.test')=>app.fetch(new Request('https://worker.test'+path,{method:b?'POST':'GET',headers:{Origin:origin,Cookie:cookie,'Content-Type':'application/json'},body:b?JSON.stringify(b):undefined}),env);
  assert.equal((await call('/api/government/login',{username:'admin',password:'incorrect'})).status,401);
  assert.equal((await call('/api/government/login',{username:'admin',password},'','https://evil.test')).status,403);
  const login=await call('/api/government/login',{username:'admin',password});assert.equal(login.status,200,await login.clone().text());
  assert.deepEqual(await login.json(),{ok:true,mode:'demo'});const raw=login.headers.get('set-cookie')!;
  assert.match(raw,/accident-government/);assert.match(raw,/HttpOnly/i);assert.match(raw,/Secure/i);assert.match(raw,/Path=\/api\/government/i);
  let cookie=raw.split(';')[0];assert.equal((await (await call('/api/government/session',undefined,cookie)).json() as any).authenticated,true);
  assert.equal(await (await call('/api/auth/get-session',undefined,cookie)).json(),null);
  assert.equal(await (await call('/api/auth/get-session',undefined,cookie.replace('accident-government','accident'))).json(),null);
  const hours=(await pg.query<{hours:number}>("SELECT extract(epoch FROM (expires_at-created_at))/3600 AS hours FROM auth_session WHERE user_id='demo-admin'")).rows[0].hours;
  assert.ok(Number(hours)<=8.01&&Number(hours)>=7.99,'admin session must end after eight hours, including rememberMe:false');
  await pg.exec("UPDATE auth_session SET expires_at=now()-interval '1 second' WHERE user_id='demo-admin'");
  assert.equal((await call('/api/government/reports',undefined,cookie)).status,401);
  assert.equal((await (await call('/api/government/session',undefined,cookie)).json() as any).authenticated,false);
  const relogin=await call('/api/government/login',{username:'admin',password});assert.equal(relogin.status,200);cookie=relogin.headers.get('set-cookie')!.split(';')[0];
  assert.equal((await call('/api/government/logout',{},cookie)).status,200);
  assert.equal((await call('/api/government/reports',undefined,cookie)).status,401);
  const service=createAuthWithDatabase(env,new Request('https://worker.test'),store,db,fetch,{government:true});
  const register=await service.handler(new Request('https://worker.test/api/auth/sign-up/email',{method:'POST',headers:{Origin:'https://worker.test','Content-Type':'application/json'},body:JSON.stringify({name:'No',email:'no@example.invalid',password})}));
  assert.notEqual(register.status,200);
  for(let i=0;i<10;i++)await call('/api/government/login',{username:'admin',password:'incorrect'});
  assert.equal((await call('/api/government/login',{username:'admin',password:'incorrect'})).status,429);
 }finally{await pg.close();}
});


test('parallel edits have exactly one winner and one audit; owner removal survives reasoned undo',async()=>{
 const f=await fixture();try{
  const id=await f.create(),base='/api/government/reports/'+id;
  const edits=await Promise.all(['accepted','processing'].map(stage=>f.call(base+'/progress','gov:demo-admin',{revision:0,stage})));
  assert.deepEqual(edits.map(r=>r.status).sort(),[200,409]);
  assert.equal((await f.pg.query<{n:number}>('SELECT count(*)::int n FROM government_report_events WHERE report_id=$1',[id])).rows[0].n,1);
  assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision:1,stage:'closed'})).status,200);
  assert.equal((await f.call('/api/reports/'+id,'rider:test-user',undefined,'DELETE')).status,200);
  assert.equal((await f.call(base+'/undo-close','gov:demo-admin',{revision:2,reason:'誤操作'})).status,200);
  assert.deepEqual(await (await f.call('/api/reports')).json(),[]);
  assert.equal((await (await f.call(base,'gov:demo-admin')).json() as any).removalSource,'owner_resolved');
  assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision:3,stage:'processing',publicMessage:'持續處理，保持下架'})).status,200);
  assert.deepEqual(await (await f.call('/api/reports')).json(),[]);
 }finally{await f.pg.close();}
});

test('known photo keys and forged owner/admin requests cannot bypass demo closure; feature-off is explicit',async()=>{
 const f=await fixture();try{
  const id=await f.create(),base='/api/government/reports/'+id,key='11111111-1111-4111-8111-111111111111-'+'a'.repeat(64)+'.jpg';
  await f.pg.query('UPDATE auth_reports SET photo_key=$1 WHERE id=$2',['kv:'+key,id]);
  assert.equal((await f.call('/api/images/'+key)).status,200);
  assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision:0,stage:'closed',user_id:'other'})).status,400);
  assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision:0,stage:'closed'},undefined,'')).status,403);
  assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision:0,stage:'closed'})).status,200);
  assert.equal((await f.call('/api/images/'+key)).status,404);
  assert.equal((await f.call(base+'/photo','rider:test-user')).status,401);
  assert.equal((await f.call('/api/my-reports/'+id+'/photo','gov:demo-admin')).status,401);
  assert.equal((await f.call('/api/my-reports/'+id+'/progress','rider:test-user',{revision:1,stage:'none'})).status,405);
  assert.equal((await f.call(base+'/photo','gov:demo-admin')).headers.get('Cache-Control'),'private, no-store');
  assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision:1,stage:'closed',internalNote:'a'.repeat(1001)})).status,400);
  f.env.GOVERNMENT_DEMO_ENABLED=undefined;
  assert.deepEqual(await (await f.call('/api/reports')).json(),[],'disabling the workspace must never reopen closed reports');
  assert.equal((await f.call('/api/images/'+key)).status,404);
  assert.equal((await f.call('/api/government/session')).status,503);
  assert.deepEqual(await (await f.call('/api/reports/config')).json(),{progressEnabled:false,historyEnabled:false});
 }finally{await f.pg.close();}
});

test('list and audit pagination do not lose rows; unknown address districts never become guessed regions',async()=>{
 const f=await fixture();try{
  await f.pg.exec("INSERT INTO auth_reports(accident_type,location_name,latitude,longitude,user_id) SELECT '施工','台北市中正區測試路',25.03,121.52,'test-user' FROM generate_series(1,105)");
  const page=await (await f.call('/api/government/reports?county=臺北市&district=中正區','gov:demo-admin')).json() as any;
  assert.equal(page.reports.length,100);assert.ok(page.nextBefore);
  const next=await (await f.call('/api/government/reports?before='+page.nextBefore,'gov:demo-admin')).json() as any;
  assert.equal(next.reports.length,5);assert.equal(new Set([...page.reports,...next.reports].map(r=>r.id)).size,105);
  const id=page.reports[0].id;
  await f.pg.query('INSERT INTO report_moderation(report_id) VALUES($1)',[id]);
  await f.pg.query('INSERT INTO government_report_progress(report_id) VALUES($1)',[id]);
  await f.pg.query("INSERT INTO government_report_events(report_id,action,old_stage,new_stage,actor_id,public_message) SELECT $1,'update','none','none','demo-admin','留言 '||n FROM generate_series(1,105) n",[id]);
  const detail=await (await f.call('/api/government/reports/'+id,'gov:demo-admin')).json() as any;
  assert.equal(detail.events.length,100);assert.equal(detail.moreEvents,true);
  const audit=await (await f.call(`/api/government/reports/${id}/events?before=${detail.events.at(-1).id}`,'gov:demo-admin')).json() as any;
  assert.equal(audit.events.length,5);assert.equal(audit.nextBefore,null);
  const region=(await f.pg.query<{r:unknown}>("SELECT government_address_region('高雄市不存在區民生路') r")).rows[0].r;
  assert.deepEqual(region,{county:'高雄市',district:null});
  await f.pg.exec("UPDATE government_demo_admin SET user_id='other'");
  assert.equal((await f.call('/api/government/reports','gov:demo-admin')).status,403);
 }finally{await f.pg.close();}
});


test('moderator removal remains effective after undo and a replacement administrator cannot undo another operator close',async()=>{
 const f=await fixture();try{
  const id=await f.create(),base='/api/government/reports/'+id;
  assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision:0,stage:'closed'})).status,200);
  await f.pg.exec("INSERT INTO report_moderators(user_id) VALUES('other')");
  assert.equal((await f.call(`/api/moderation/reports/${id}/resolve`,'rider:other',{reason:'現場已排除'})).status,200);
  assert.equal((await f.call(base+'/undo-close','gov:demo-admin',{revision:1,reason:'示範誤結案'})).status,200);
  assert.deepEqual(await (await f.call('/api/reports')).json(),[]);
  assert.equal((await (await f.call(base,'gov:demo-admin')).json() as any).removalSource,'moderator_resolved');
  const next=await f.create('障礙物'),nextBase='/api/government/reports/'+next;
  assert.equal((await f.call(nextBase+'/progress','gov:demo-admin',{revision:0,stage:'closed'})).status,200);
  await f.pg.exec("UPDATE government_demo_admin SET user_id='other'");
  assert.equal((await f.call(nextBase+'/undo-close','gov:other',{revision:1,reason:'不是原結案者'})).status,409);
  assert.equal((await f.call(nextBase+'/undo-close','gov:demo-admin',{revision:1,reason:'權限已撤回'})).status,403);
  assert.equal((await (await f.call(nextBase,'gov:other')).json() as any).stage,'closed');
 }finally{await f.pg.close();}
});


test('owner takedowns have an exclusive inbox without turning government progress into closure',async()=>{
 const f=await fixture();try{
  const accepted=await f.create(),processing=await f.create('障礙物'),closed=await f.create('車禍'),community=await f.create('塞車');
  const base='/api/government/reports/';
  for(const [id,stage]of [[accepted,'accepted'],[processing,'processing'],[closed,'closed']] as const){
   assert.equal((await f.call(base+id+'/progress','gov:demo-admin',{revision:0,stage,internalNote:'private-preserved-note'})).status,200);
   assert.equal((await f.call('/api/reports/'+id,'rider:test-user',undefined,'DELETE')).status,200);
  }
  for(const voter of ['voter-1','voter-2','voter-3'])assert.equal((await f.call(`/api/reports/${community}/resolution-votes`,'rider:'+voter,{})).status,200);
  const list=async(view:string)=>{const response=await f.call(base.slice(0,-1)+'?view='+view,'gov:demo-admin');assert.equal(response.status,200);return (await response.json() as any).reports as any[];};
  assert.deepEqual(await list('current'),[]);
  const removed=await list('owner-removed');
  assert.deepEqual(removed.map(r=>r.id),[closed,processing,accepted]);
  assert.deepEqual(removed.map(r=>r.stage),['closed','processing','accepted']);
  assert.ok(removed.every(r=>r.visibility==='removed'&&r.removalSource==='owner_resolved'));
  assert.deepEqual((await list('history')).map(r=>r.id),[community]);
  const filtered=await f.call(base.slice(0,-1)+'?view=owner-removed&stage=processing&county=高雄市&district=楠梓區','gov:demo-admin');
  assert.deepEqual((await filtered.json() as any).reports.map((r:any)=>r.id),[processing]);
  assert.deepEqual(await (await f.call('/api/reports')).json(),[]);
  assert.equal((await f.call('/api/reports?id='+processing)).status,404);
  const owner=await (await f.call('/api/my-reports/'+processing,'rider:test-user')).json() as any;
  assert.equal(owner.stage,'processing');assert.equal(owner.removalSource,'owner_resolved');assert.ok(!JSON.stringify(owner).includes('private-preserved-note'));
  const detail=await (await f.call(base+processing,'gov:demo-admin')).json() as any;
  assert.equal(detail.events.length,1);assert.equal(detail.events[0].newStage,'processing');assert.equal(detail.events[0].internalNote,'private-preserved-note');
  assert.equal((await f.call(base+closed+'/undo-close','gov:demo-admin',{revision:1,reason:'更正誤結案'})).status,200);
  assert.deepEqual((await list('owner-removed')).map(r=>r.id),[closed,processing,accepted]);
  assert.deepEqual(await (await f.call('/api/reports')).json(),[]);
  // Repeated owner requests cannot relabel a community removal as an owner removal.
  assert.equal((await f.call('/api/reports/'+community,'rider:test-user',undefined,'DELETE')).status,200);
  assert.deepEqual((await list('history')).map(r=>r.id),[community]);
  assert.equal((await f.call(base.slice(0,-1)+'?view=owner-removed')).status,401);
  assert.equal((await f.call(base.slice(0,-1)+'?view=owner-removed','rider:test-user')).status,401);
 }finally{await f.pg.close();}
});


test('owner withdrawal leaves government workflow editable, private and revision protected through closure and undo',async()=>{
 const f=await fixture();try{
  const id=await f.create(),base='/api/government/reports/'+id;
  assert.equal((await f.call('/api/reports/'+id,'rider:test-user',undefined,'DELETE')).status,200);
  for(const [revision,stage]of [[0,'accepted'],[1,'processing'],[2,'closed']] as const){
   assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision,stage,internalNote:'private follow-up',publicMessage:'進度 '+stage})).status,200);
   assert.deepEqual(await (await f.call('/api/reports')).json(),[]);
   const owner=await (await f.call('/api/my-reports/'+id,'rider:test-user')).json() as any;
   assert.equal(owner.stage,stage);assert.equal(owner.removalSource,'owner_resolved');assert.equal(owner.visibility,'removed');assert.ok(!JSON.stringify(owner).includes('private follow-up'));
  }
  assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision:3,stage:'closed',publicMessage:'重複結案'})).status,409);
  assert.equal((await f.call(base+'/undo-close','gov:demo-admin',{revision:3,reason:'更正誤結案'})).status,200);
  const parallel=await Promise.all(['A','B'].map(publicMessage=>f.call(base+'/progress','gov:demo-admin',{revision:4,stage:'processing',publicMessage})));
  assert.deepEqual(parallel.map(r=>r.status).sort(),[200,409]);
  assert.equal((await f.call(base+'/progress','gov:demo-admin',{revision:5,stage:'accepted'})).status,409);
  assert.equal((await f.call(base+'/progress','rider:test-user',{revision:5,stage:'closed'})).status,401);
  const list=await (await f.call('/api/government/reports?view=owner-removed','gov:demo-admin')).json() as any;assert.deepEqual(list.reports.map((r:any)=>r.id),[id]);
  const detail=await (await f.call(base,'gov:demo-admin')).json() as any;assert.equal(detail.stage,'processing');assert.equal(detail.events.length,5);
  assert.deepEqual(await (await f.call('/api/reports')).json(),[]);
 }finally{await f.pg.close();}
});

test('community and moderator takedowns remain protected from government follow-up',async()=>{
 const f=await fixture();try{
  const community=await f.create(),moderator=await f.create('障礙物');await f.pg.exec("INSERT INTO report_moderators(user_id) VALUES('other')");
  for(const voter of ['voter-1','voter-2','voter-3'])assert.equal((await f.call(`/api/reports/${community}/resolution-votes`,'rider:'+voter,{})).status,200);
  assert.equal((await f.call(`/api/moderation/reports/${moderator}/resolve`,'rider:other',{reason:'內容問題'})).status,200);
  for(const id of [community,moderator]){
   assert.equal((await f.call(`/api/government/reports/${id}/progress`,'gov:demo-admin',{revision:0,stage:'processing'})).status,409);
  }
  assert.deepEqual(await (await f.call('/api/reports')).json(),[]);
 }finally{await f.pg.close();}
});
