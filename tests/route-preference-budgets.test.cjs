const {test}=require('node:test'),assert=require('node:assert/strict');
const risk=require('../JS/routeRisk.js'),planning=require('../JS/routePlanning.js');
const candidate=(id,duration,A1,report=0,A2=0)=>({id,duration,counts:{A1,report,A2},weightedExposure:A1*8+report*8+A2});

test('10-minute fastest, 11-minute compromise and 13-minute avoidance have distinct roles',()=>{
 const fast=candidate('fast',600,3),middle=candidate('middle',660,2),safe=candidate('safe',780,1);
 const s=risk.selectCandidates([safe,middle,fast]);
 assert.equal(s.fastest,fast);assert.equal(s.balanced,middle);assert.equal(s.safe,safe);
 assert.equal(s.balancedTimeLimitSeconds,720);assert.equal(s.timeLimitSeconds,900);
});

test('20% and 50% boundaries include exact fractional ETAs, but exclude real overruns',()=>{
 const fast=candidate('fast',100.1,4),balanced=candidate('balanced',120.12,3),overBalanced=candidate('over-balanced',120.121,2),safe=candidate('safe',150.15,1),overSafe=candidate('over-safe',150.151,0);
 const s=risk.selectCandidates([fast,balanced,overBalanced,safe,overSafe]);
 assert.equal(s.balanced,balanced);assert.equal(s.safe,safe);assert.equal(s.overLimitOption,overSafe);
});

test('both preferences prioritize A1, then active reports, then A2 even against aggregate weights',()=>{
 for(const duration of [110,140]){
  const fast=candidate('fast',100,3),moreA1=candidate('more-a1',duration,2,0,0),fewerA1=candidate('fewer-a1',duration,1,10,1000);
  let s=risk.selectCandidates([fast,moreA1,fewerA1]);assert.equal(s.safe,fewerA1);assert.equal(s.balanced,duration===110?fewerA1:fast);
  const fewerReports=candidate('fewer-reports',duration,1,9,2000);s=risk.selectCandidates([fast,fewerA1,fewerReports]);assert.equal(s.safe,fewerReports);assert.equal(s.balanced,duration===110?fewerReports:fast);
  const fewerA2=candidate('fewer-a2',duration,1,9,1999);s=risk.selectCandidates([fast,fewerReports,fewerA2]);assert.equal(s.safe,fewerA2);assert.equal(s.balanced,duration===110?fewerA2:fast);
 }
});

test('longer routes with no count improvements never force a third option',()=>{
 const fast=candidate('fast',100,1,1,10),equal=candidate('equal',110,1,1,10),worse=candidate('worse',140,2,2,11);
 const s=risk.selectCandidates([worse,equal,fast]);assert.equal(s.fastest,fast);assert.equal(s.balanced,fast);assert.equal(s.safe,fast);
});

test('a best candidate inside 20% legitimately serves balanced and safe',()=>{
 const fast=candidate('fast',100,2),best=candidate('best',115,1),longer=candidate('longer',140,1);
 const s=risk.selectCandidates([fast,best,longer]);assert.equal(s.balanced,best);assert.equal(s.safe,best);
});

test('no improvements inside 20% keeps balanced on fastest, while safe can detour farther',()=>{
 const fast=candidate('fast',100,2),worse=candidate('worse',115,3),safe=candidate('safe',121,1);
 const s=risk.selectCandidates([fast,worse,safe]);assert.equal(s.balanced,fast);assert.equal(s.safe,safe);
});

test('no extra trip time is rewarded when all records are zero, including tied ETAs',()=>{
 const fast=candidate('a',100,0),tie=candidate('b',100,0),slow=candidate('slow',110,0);
 for(const input of [[fast,tie,slow],[slow,tie,fast]]){
  const s=risk.selectCandidates(input);assert.equal(s.fastest,fast);assert.equal(s.balanced,fast);assert.equal(s.safe,fast);
 }
});

test('ordered custom budgets and malformed count records fail safely',()=>{
 const fast=candidate('fast',100,2),middle=candidate('middle',110,1);
 assert.equal(risk.selectCandidates([fast,middle],{balancedTimeRatio:1,safeTimeRatio:1}).balanced,fast);
 for(const config of [{balancedTimeRatio:.9},{balancedTimeRatio:1.6},{safeTimeRatio:1.1},{safeTimeRatio:Infinity},{balancedTimeRatio:NaN}])assert.throws(()=>risk.selectCandidates([fast],config),/invalid_time_ratio/);
 for(const counts of [{A1:1,report:0},{A1:-1,A2:0,report:0},{A1:0,A2:0,report:1.5},null])assert.throws(()=>risk.selectCandidates([{...fast,counts}]),/invalid_candidate/);
 assert.throws(()=>risk.selectCandidates([fast,{id:'missing',duration:105,weightedExposure:0}]),/invalid_candidate/);
});

test('representative candidate sets keep ordered budgets, priorities and input-order independence',()=>{
 let seed=19;const next=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
 const compare=(a,b)=>a.counts.A1-b.counts.A1||a.counts.report-b.counts.report||a.counts.A2-b.counts.A2;
 for(let group=0;group<200;group++){
  const input=Array.from({length:1+next(6)},(_,i)=>candidate('route-'+i,60+next(1800),next(10),next(5),next(80)));
  const s=risk.selectCandidates(input),reversed=risk.selectCandidates([...input].reverse());
  assert.deepEqual(['fastest','balanced','safe'].map(k=>s[k].id),['fastest','balanced','safe'].map(k=>reversed[k].id));
  assert.ok(s.balanced.duration<=s.fastest.duration*1.2+1e-9);assert.ok(s.safe.duration<=s.fastest.duration*1.5+1e-9);
  assert.ok(compare(s.balanced,s.fastest)<=0);assert.ok(compare(s.safe,s.balanced)<=0);
  for(const chosen of [s.balanced,s.safe])assert.ok(!input.some(c=>c.duration<chosen.duration&&c.counts.A1<=chosen.counts.A1&&c.counts.report<=chosen.counts.report&&c.counts.A2<=chosen.counts.A2));
 }
});

test('planning and report refresh honor budgets and grouping without extra provider calls',async()=>{
 const geometry=y=>[[120.3,y],[120.31,y]],route=(duration,y)=>({duration,distance:1000,coordinates:geometry(y)});
 const fast=route(100,22.73),middle=route(115,22.74),safe=route(140,22.75),history=[...Array.from({length:3},()=>({type:'A1',lng:120.305,lat:22.73})),...Array.from({length:2},()=>({type:'A1',lng:120.305,lat:22.74})),{type:'A1',lng:120.305,lat:22.75}];
 let calls=0;const plan=await planning.plan({origin:{lat:22.73,lng:120.3},destination:{lat:22.73,lng:120.31},history,reports:[],pause:async()=>{},request:async()=>{calls++;return {candidates:[fast,middle,safe]};}});
 assert.equal(calls,2);assert.equal(plan.choices.length,3);assert.equal(plan.selection.balanced.duration,115);assert.equal(plan.selection.safe.duration,140);
 planning.refresh(plan,history,[{id:1,status:'active',longitude:120.305,latitude:22.74}]);
 assert.equal(calls,2);assert.equal(plan.selection.balanced.duration,115);assert.equal(plan.selection.safe.duration,140);
 planning.refresh(plan,[],[]);assert.equal(plan.choices.length,1);assert.equal(plan.choices[0].roles.length,3);assert.equal(calls,2);
});
