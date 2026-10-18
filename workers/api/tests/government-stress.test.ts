// Bounded offline stress tests; no requests to production or third-party APIs.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {writeFile,mkdir} from 'node:fs/promises';
import {prepareDatabase} from './fixtures';
import {createApp,type Database,type Env} from '../src/index';
import {updateProgress} from '../src/government';
import {type AuthFactory} from '../src/auth';

async function fixture(){
 const pg=await prepareDatabase();
 for(const id of ['admin','other','v1','v2','v3'])await pg.query('INSERT INTO auth_user(id,name,email,created_at,updated_at) VALUES($1,$1,$2,now(),now())',[id,id+'@example.invalid']);
 await pg.exec("INSERT INTO government_demo_admin(user_id,login_name) VALUES('admin','admin')");
 const store:Database={query:async(sql,v)=>(await pg.query<Record<string,unknown>>(sql,v)).rows};
 const auth:AuthFactory=(_e,r,_s,o)=>({handler:async()=>new Response('{}'),api:{getSession:async()=>{const c=r.headers.get('Cookie')||'',prefix=o?.government?'gov:':'rider:';if(!c.startsWith(prefix))return null;const id=c.slice(prefix.length);return {user:{id,email:id+'@example.invalid',name:id},session:{id}};}}});
 const env:Env={GOVERNMENT_DEMO_ENABLED:'1'},app=createApp(()=>store,auth);
 const call=(path:string,body?:unknown,cookie='gov:admin',method?:string)=>app.fetch(new Request('https://stress.invalid'+path,{method:method||(body===undefined?'GET':'POST'),headers:{Origin:'https://stress.invalid',Cookie:cookie,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),env);
 const seed=async()=>(await pg.query<{id:number}>("INSERT INTO auth_reports(accident_type,location_name,description,latitude,longitude,user_id) VALUES('施工','高雄市楠梓區測試路','isolated',22.73,120.28,'test-user') RETURNING id")).rows[0].id;
 return {pg,store,app,env,call,seed};
}

test('strict boundaries reject coerced stages, invalid revisions, oversized bodies and injection without writes',async()=>{
 const f=await fixture();try{
  const id=await f.seed(),url=`/api/government/reports/${id}/progress`;
  for(const stage of [['accepted'],['none'],{toString:'closed'},null,3,'unknown','accepted '])assert.equal((await f.call(url,{revision:0,stage})).status,400,JSON.stringify(stage));
  for(const revision of [-1,0.5,'0',null,9007199254740992])assert.equal((await f.call(url,{revision,stage:'accepted'})).status,400);
  assert.equal((await f.call(url,{revision:0,stage:'accepted',internalNote:'x'.repeat(1001)})).status,400);
  assert.equal((await f.call(url,{revision:0,stage:'accepted',publicMessage:'\u0000'})).status,400);
  assert.equal((await f.call(url,{revision:0,stage:'accepted',publicMessage:'x'.repeat(9000)})).status,413);
  assert.equal((await f.call('/api/government/reports?stage='+encodeURIComponent("processing' OR 1=1--"))).status,400);
  const injection=await (await f.call('/api/government/reports?type='+encodeURIComponent("施工' OR 1=1--"))).json() as any;assert.equal(injection.reports.length,0);
  for(const value of ['0','-1','01','1.1','2147483648','1e2'])assert.ok([400,404].includes((await f.call('/api/government/reports/'+value)).status),value);
  assert.equal((await f.pg.query<{n:number}>('SELECT count(*)::int n FROM government_report_events')).rows[0].n,0);
  assert.equal((await f.call(url,{revision:0,stage:'accepted',publicMessage:'測試🌱'.repeat(200)})).status,200);
 }finally{await f.pg.close();}
});

test('8 same-version database updates commit once; audit insert failure rolls back the stage atomically',async()=>{
 const f=await fixture();try{
  const id=await f.seed(),start=performance.now();
  const results=await Promise.allSettled(Array.from({length:8},(_,i)=>updateProgress(f.store,id,'admin',{revision:0,stage:i%2?'accepted':'processing',publicMessage:'burst-'+i})));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);for(const r of results)if(r.status==='rejected')assert.equal(r.reason.code,'government_revision_conflict');
  assert.equal((await f.pg.query<{n:number}>('SELECT count(*)::int n FROM government_report_events WHERE report_id=$1',[id])).rows[0].n,1);
  const next=await f.seed(),base=`/api/government/reports/${next}`;
  await f.pg.exec("ALTER TABLE government_report_events ADD CONSTRAINT stress_audit_failure CHECK(public_message<>'fault-injected')");
  assert.equal((await f.call(base+'/progress',{revision:0,stage:'closed',publicMessage:'fault-injected'})).status,503);
  const before=await (await f.call(base)).json() as any;assert.equal(before.stage,'none');assert.equal(before.revision,0);assert.equal(before.events.length,0);
  assert.equal((await f.call(base+'/progress',{revision:0,stage:'accepted',publicMessage:'retry succeeds'})).status,200);
  console.log(JSON.stringify({scenario:'8-concurrent-CAS',elapsedMs:Math.round(performance.now()-start),committed:1,conflicts:7}));
 }finally{await f.pg.close();}
});

test('24 API writes enforce the limit and three simultaneous voters survive close/undo',async()=>{
 const f=await fixture();try{
  const id=await f.seed(),url=`/api/government/reports/${id}/progress`;
  const responses=await Promise.all(Array.from({length:24},()=>f.call(url,{revision:0,stage:'closed'})));
  const counts=responses.reduce((a,r)=>{a[r.status]=(a[r.status]||0)+1;return a;},{} as Record<number,number>);
  assert.equal(counts[200],1);assert.equal(counts[409],19);assert.equal(counts[429],4);
  const votes=await Promise.all(['v1','v2','v3'].map(v=>f.call(`/api/reports/${id}/resolution-votes`,{},'rider:'+v)));for(const r of votes)assert.equal(r.status,200);
  // Separate DB invariant check: the HTTP write allowance was intentionally exhausted above.
  await updateProgress(f.store,id,'admin',{revision:1,reason:'stress undo'},true);
  assert.deepEqual(await (await f.call('/api/reports',undefined,'')).json(),[]);
  const state=await (await f.call('/api/government/reports/'+id)).json() as any;assert.equal(state.stage,'none');assert.equal(state.removalSource,'community_resolved');
  console.log(JSON.stringify({scenario:'24-API-writes',statuses:counts}));
 }finally{await f.pg.close();}
});

test('20 reports and 40 audit rows stay private under five concurrent mixed readers',async()=>{
 const f=await fixture();try{
  await f.pg.exec(`INSERT INTO auth_reports(accident_type,location_name,description,latitude,longitude,user_id,created_at)
   SELECT CASE WHEN n%5=0 THEN '其他' ELSE '施工' END,CASE WHEN n%2=0 THEN '臺北市中正區測試路' ELSE '高雄市楠梓區測試路' END,'Synthetic '||n,22.73+n*0.0000001,120.28,'test-user',now()-CASE WHEN n%5=3 THEN interval '7 days' ELSE interval '1 minute' END FROM generate_series(1,20) n;
   INSERT INTO report_moderation(report_id,status) SELECT id,CASE WHEN id%5=0 THEN 'pending' WHEN id%5=4 THEN 'resolved' ELSE 'active' END FROM auth_reports ON CONFLICT(report_id) DO UPDATE SET status=excluded.status;
   INSERT INTO government_report_progress(report_id,stage,revision,updated_at,before_close,closed_by) SELECT id,CASE WHEN id%5=4 THEN 'closed' WHEN id%5 IN(2,3) THEN 'processing' ELSE 'none' END,1,now(),CASE WHEN id%5=4 THEN 'processing' END,CASE WHEN id%5=4 THEN 'admin' END FROM auth_reports;
   INSERT INTO government_report_events(report_id,action,old_stage,new_stage,actor_id,internal_note,public_message) SELECT id,'update','none','accepted','admin','PRIVATE-STRESS-NOTE','Public synthetic note' FROM auth_reports;
   INSERT INTO government_report_events(report_id,action,old_stage,new_stage,actor_id,internal_note,public_message) SELECT id,'update','accepted','processing','admin','PRIVATE-STRESS-NOTE','' FROM auth_reports;ANALYZE;`);
  const sample=async(path:string,cookie:string)=>{
   const start=performance.now(),r=await f.call(path,undefined,cookie),text=await r.text();assert.equal(r.status,200,path);const data=JSON.parse(text);
   if(path==='/api/reports'){assert.equal(data.length,12);assert.ok(!text.includes('PRIVATE-STRESS-NOTE'));assert.ok(data.every((x:any)=>x.progress.stage!=='closed'&&[1,2,3].includes(x.id%5)));}
   else{assert.equal(data.reports.length,path.startsWith('/api/my-reports')?20:4);assert.equal(data.nextBefore,null);if(path.startsWith('/api/my-reports'))assert.ok(!text.includes('PRIVATE-STRESS-NOTE'));}
   return {path,ms:Math.round(performance.now()-start),bytes:Buffer.byteLength(text)};
  };
  const samples=[],patterns=[['/api/reports',''],['/api/government/reports?view=current&county=高雄市','gov:admin'],['/api/my-reports','rider:test-user']];
  for(let round=0;round<2;round++)samples.push(...await Promise.all(Array.from({length:5},(_,n)=>{const [path,cookie]=patterns[(round*5+n)%3];return sample(path,cookie);})));
  const seen=new Set<number>();let before:number|null=null,pages=0;
  do{const r=await f.call('/api/my-reports'+(before?'?before='+before:''),undefined,'rider:test-user');assert.equal(r.status,200);const page=await r.json() as any;for(const row of page.reports){assert.ok(!seen.has(row.id));seen.add(row.id);}before=page.nextBefore;assert.ok(++pages<=1);}while(before);
  assert.equal(seen.size,20);assert.equal(pages,1);
  const sorted=samples.map(x=>x.ms).sort((a,b)=>a-b),result={environment:'PGlite + app.fetch, synthetic identities; not production capacity',reports:20,auditRows:40,concurrency:5,requests:samples.length,errors:0,p50Ms:sorted[Math.ceil(sorted.length*.5)-1],p95Ms:sorted[Math.ceil(sorted.length*.95)-1],maxMs:sorted.at(-1),privateHistoryPages:pages,samples};
  await mkdir(new URL('../../../work/',import.meta.url),{recursive:true});await writeFile(new URL('../../../work/v3-stress-results.json',import.meta.url),JSON.stringify(result,null,2));console.log(JSON.stringify({...result,samples:undefined}));
 }finally{await f.pg.close();}
});


test('photo storage failures never bypass owner permissions or leak internal error details',async()=>{
 const f=await fixture();try{
  const id=await f.seed(),base='/api/government/reports/'+id,key='11111111-1111-4111-8111-111111111111-'+'b'.repeat(64)+'.jpg';
  await f.pg.query('UPDATE auth_reports SET photo_key=$1 WHERE id=$2',['kv:'+key,id]);
  let reads=0;f.env.IMAGES={put:async()=>{},get:async()=>{reads++;return null;}};
  assert.equal((await f.call(base+'/photo',undefined,'')).status,401);
  assert.equal((await f.call('/api/my-reports/'+id+'/photo',undefined,'rider:other')).status,404);assert.equal(reads,0);
  assert.equal((await f.call(base+'/photo')).status,503);assert.equal(reads,1);
  f.env.IMAGES.get=async()=>{throw Error('private-storage-debug-marker');};
  const failed=await f.call(base+'/photo');assert.equal(failed.status,503);assert.ok(!(await failed.text()).includes('private-storage-debug-marker'));
  f.env.IMAGES.get=async()=>new Uint8Array([255,216,255,217]).buffer;assert.equal((await f.call(base+'/photo')).status,200);
  await f.call(base+'/progress',{revision:0,stage:'closed'});assert.equal((await f.call('/api/images/'+key,undefined,'')).status,404);
  assert.equal((await f.call('/api/my-reports/'+id+'/photo',undefined,'rider:test-user')).status,200);
 }finally{await f.pg.close();}
});
