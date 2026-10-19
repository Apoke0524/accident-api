const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const planning=require('../JS/routePlanning.js'),risk=require('../JS/routeRisk.js');
const root=path.join(__dirname,'..'),snapshot=JSON.parse(fs.readFileSync(path.join(root,'docs/v2/route-probe-results.json')));
const manifest=JSON.parse(fs.readFileSync(path.join(root,'data/manifest.json'))),history=JSON.parse(fs.readFileSync(path.join(root,'data',manifest.file)));
const endpoints={origin:{lat:22.639,lng:120.3028},destination:{lat:22.6512,lng:120.3494}};
test('app comparison applies separate budgets to frozen public routes and preserves record counts',async()=>{
 const expected={
  'nuk-nanzi':['baseline-0','baseline-0','baseline-0'],
  'zuoying-kaohsiung':['baseline-1','baseline-1','baseline-1'],
  'kaohsiung-chengcing':['baseline-2','baseline-0','avoid-0']
 };
 for(const item of snapshot.results){
  const calls=[];
  const result=await planning.plan({...endpoints,history,reports:[],pause:async()=>{},request:async(_,__,excluded)=>{
   calls.push(excluded);return {candidates:item.candidates.filter(c=>excluded.length?c.id.startsWith('avoid-'):c.id.startsWith('baseline-'))};
  }});
  assert.equal(result.selection.fastest.duration,item.selection.fastest.duration);
  assert.equal(result.selection.safe.duration,item.selection.safe.duration);
  assert.deepEqual(['fastest','balanced','safe'].map(k=>result.selection[k].id),expected[item.id]);
  assert.ok(result.selection.balanced.duration<=result.selection.fastest.duration*1.2);
  assert.deepEqual(result.selection.safe.counts,item.selection.safe.counts);
  assert.ok(result.selection.safe.duration<=result.selection.fastest.duration*1.5);
  assert.ok(calls.length<=2);assert.ok(calls[1]?.length<=8);
  assert.equal(result.legalNetworkVerified,false);
  assert.equal(result.choices.length,item.id==='kaohsiung-chengcing'?3:1);
 }
});
const route=(duration,lat,id)=>({id,duration,distance:1000,coordinates:[[120.3,lat],[120.31,lat]]});
test('active report is high-weight avoidance without age expiry; inactive records ignored',async()=>{
 const reports=[{id:1,status:'active',longitude:120.305,latitude:22.73,createdAt:'2000-01-01'},{id:2,status:'resolved',longitude:120.306,latitude:22.73}];
 let excluded;
 const result=await planning.plan({...endpoints,history:[],reports,pause:async()=>{},request:async(_,__,e)=>{excluded=e;return {candidates:[route(e.length?130:100,e.length?22.74:22.73)]};}});
 assert.deepEqual(excluded,[[120.305,22.73]]);assert.equal(result.selection.fastest.counts.report,1);assert.equal(result.selection.safe.counts.report,0);
});
test('lower exposure above cap is offered separately; avoid outage preserves honest baseline',async()=>{
 const args={...endpoints,history:[{type:'A1',lat:22.73,lng:120.305}],reports:[],pause:async()=>{}};
 const over=await planning.plan({...args,request:async(_,__,e)=>({candidates:[route(e.length?151:100,e.length?22.74:22.73)]})});
 assert.equal(over.selection.safe.duration,100);assert.equal(over.selection.overLimitOption.duration,151);assert.equal(over.selection.requiresUserChoice,true);
 const outage=await planning.plan({...args,request:async(_,__,e)=>{if(e.length)throw Error('outage');return {candidates:[route(100,22.73)]};}});
 assert.equal(outage.choices.length,1);assert.equal(outage.warnings.length,1);assert.equal(outage.selection.safe.counts.A1,1);
});
test('abort during avoidance wait prevents a second upstream call',async()=>{
 const abort=new AbortController();let calls=0;
 await assert.rejects(planning.plan({...endpoints,history:[{type:'A1',lat:22.73,lng:120.305}],reports:[],signal:abort.signal,
  pause:async()=>{abort.abort();throw Object.assign(Error('aborted'),{name:'AbortError'});},request:async()=>{calls++;return {candidates:[route(100,22.73)]};}}),{name:'AbortError'});
 assert.equal(calls,1);
});
test('data quality and invalid upstream candidates cannot fabricate a comparison',async()=>{
 await assert.rejects(planning.plan({...endpoints,history:[{type:'A1',lat:null,lng:120.3}],reports:[],request:async()=>{throw Error('should not run');}}),/品質/);
 for(const data of [{candidates:[]},{candidates:[route(-1,22.73)]},{candidates:[{...route(100,22.73),coordinates:[[null,22],[120,22]]}]}])assert.throws(()=>planning.candidates(data,'test-'),/不完整/);
 assert.throws(()=>risk.buildIndex([{key:'same',kind:'A1',coordinates:[120.3,22.73]},{key:'same',kind:'A1',coordinates:[120.4,22.73]}]),/duplicate_risk_key/);
});
test('deviation requires usable speed and accuracy and measures the actual line',()=>{
 const r=route(100,22.73),coords={longitude:120.305,latitude:22.73,accuracy:5,speed:8};
 assert.ok(planning.deviation({coords},r)<.001);
 assert.ok(planning.deviation({coords:{...coords,latitude:22.731}},r)>60);
 for(const update of [{speed:null},{accuracy:80},{speed:0},{latitude:NaN}])assert.equal(planning.deviation({coords:{...coords,...update}},r),null);
});


test('report closure recounts cached candidates without provider calls or replacing active guidance geometry',async()=>{
 let calls=0;
 const result=await planning.plan({...endpoints,history:[],reports:[{id:1,status:'active',longitude:120.305,latitude:22.73}],pause:async()=>{},request:async(_,__,excluded)=>{calls++;return {candidates:[route(excluded.length?130:100,excluded.length?22.74:22.73)]};}});
 const active=result.selection.fastest,geometry=active.coordinates,requests=calls;
 assert.equal(active.counts.report,1);planning.refresh(result,[],[]);
 assert.equal(active.counts.report,0);assert.equal(result.routes.find(r=>r.id===active.id),active);assert.equal(active.coordinates,geometry);assert.equal(calls,requests);
 assert.ok(result.choices.some(c=>c.roles.some(r=>r.preference==='safe')));
});
