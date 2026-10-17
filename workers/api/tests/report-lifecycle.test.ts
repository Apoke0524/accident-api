import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareDatabase,fixtureAuth,writeHeaders} from './fixtures';
import {createApp} from '../src/index';
import {protectReport} from '../src/reportSubmission';

test('server preserves approved map history while marking stale/unknown reports and hiding queued free text',async()=>{
 const pg=await prepareDatabase();try{
  const app=createApp(()=>({query:async(t,v)=>(await pg.query(t,v)).rows as Record<string,unknown>[]}),fixtureAuth);
  const create=async(type:string)=>{const response=await app.fetch(new Request('https://worker.test/api/reports',{method:'POST',headers:writeHeaders,body:JSON.stringify({type,latitude:22.73,longitude:120.28})}),{});assert.equal(response.status,200);return (await response.json() as {id:number}).id;};
  const jam=await create('塞車'),work=await create('施工'),other=await create('其他');
  await pg.query("UPDATE auth_reports SET created_at=now()-interval '2 hours' WHERE id=ANY($1)",[[jam,work]]);
  await pg.exec("INSERT INTO user_reports(accident_type,created_at) VALUES('車禍',NULL)");
  const list=await (await app.fetch(new Request('https://worker.test/api/reports'),{})).json() as Record<string,unknown>[];
  assert.equal(list.length,3);
  assert.equal(list.find(r=>r.id===work)?.freshness,'current');assert.equal(list.find(r=>r.id===jam)?.freshness,'historical');
  assert.equal(list.find(r=>r.createdAt===null)?.freshness,'historical');assert.ok(!list.some(r=>r.id===other));
  assert.ok(list.every(r=>!('user_id' in r)));
  assert.equal((await pg.query('SELECT id FROM auth_reports')).rows.length,3);
  assert.equal((await pg.query<{status:string}>('SELECT status FROM report_moderation WHERE report_id=$1',[other])).rows[0].status,'pending');
  const migration=await readFile(new URL('../migrations/010-report-lifecycle.sql',import.meta.url),'utf8');await pg.exec(migration);assert.equal((await pg.query('SELECT id FROM auth_reports')).rows.length,3);
 }finally{await pg.close();}
});

test('the shared IP burst limit also bounds many different accounts',async()=>{
 const pg=await prepareDatabase();try{const db={query:async(t:string,v?:unknown[])=>(await pg.query(t,v)).rows as Record<string,unknown>[]};
  for(let i=0;i<20;i++)await protectReport(db,'synthetic-user-'+i,'same-fixture-ip',{type:'車禍',latitude:22.73,longitude:120.28,location:'test',situation:'待確認',description:'',imageUrl:''});
  await assert.rejects(protectReport(db,'synthetic-user-21','same-fixture-ip',{type:'車禍',latitude:22.73,longitude:120.28,location:'test',situation:'待確認',description:'',imageUrl:''}),/report_rate_limited/);
 }finally{await pg.close();}
});

test('invalid categories, duplicates, parallel submissions and per-account bursts are bounded; pending reports require a moderator',async()=>{
 const pg=await prepareDatabase();try{
  const app=createApp(()=>({query:async(t,v)=>(await pg.query(t,v)).rows as Record<string,unknown>[]}),fixtureAuth);
  const post=(type='車禍',lat=22.73)=>app.fetch(new Request('https://worker.test/api/reports',{method:'POST',headers:writeHeaders,body:JSON.stringify({type,latitude:lat,longitude:120.28})}),{});
  assert.equal((await post('早餐很好吃')).status,400);
  const concurrent=await Promise.all([post(),post()]);assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
  assert.equal((await post()).status,409);
  for(let i=1;i<=3;i++)assert.equal((await post('車禍',22.73+i*.001)).status,200);
  assert.equal((await post('車禍',22.74)).status,429);
  const other=await post('其他',22.75);assert.equal(other.status,429);
  await pg.exec('DELETE FROM auth_rate_limit');const queued=await post('其他',22.75);assert.equal(queued.status,200);const data=await queued.json() as {id:number;status:string};assert.equal(data.status,'pending');
  const restore=()=>app.fetch(new Request(`https://worker.test/api/moderation/reports/${data.id}/restore`,{method:'POST',headers:writeHeaders,body:JSON.stringify({reason:'已確認道路現場狀況'})}),{});
  assert.equal((await restore()).status,403);await pg.exec("INSERT INTO report_moderators(user_id) VALUES('test-user')");assert.equal((await restore()).status,200);
  const publicRows=await (await app.fetch(new Request('https://worker.test/api/reports'),{})).json() as {id:number}[];assert.ok(publicRows.some(row=>row.id===data.id));
 }finally{await pg.close();}
});
