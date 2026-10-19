const test=require('node:test'),assert=require('node:assert/strict'),risk=require('../tools/v2/route-exposure.cjs');
const route=[[120.28,22.73],[120.29,22.73],[120.30,22.73]];
test('duplicate geometry cannot pretend to be an alternate; equal counts do not mean equal paths',()=>{
 const same={id:'base',coordinates:route,counts:{A1:1,A2:2,report:0}};
 const different={...same,id:'different',coordinates:[[120.28,22.73],[120.29,22.74],[120.30,22.73]]};
 assert.deepEqual(risk.uniqueRoutes([same,{...same,id:'copy'},different]).map(c=>c.id),['base','different']);
 assert.throws(()=>risk.uniqueRoutes([{coordinates:[[NaN,22],[120,22]]}]));
});
test('legacy identical rows remain separate records; one record crossing two segments counts once',()=>{
 const snapshot=risk.sources([{type:'A1',lng:120.29,lat:22.73},{type:'A1',lng:120.29,lat:22.73},{type:'A2',lng:120.29,lat:22.731}]);
 const result=risk.exposure(route,snapshot.points);assert.deepEqual(result.counts,{A1:2,A2:0,report:0});assert.equal(result.roadMatched,false);assert.equal(snapshot.quality.missingEventIds,3);
});
test('report retries deduplicate by ID, inactive reports excluded, conflicting coordinates quarantine',()=>{
 const r={id:1,status:'active',latitude:22.73,longitude:120.29};
 const snapshot=risk.sources([], [r,r,{...r,id:2,status:'resolved'},{...r,longitude:120.31},r]);
 assert.equal(snapshot.points.length,0);assert.equal(snapshot.quality.duplicateReports,1);assert.ok(snapshot.quality.conflictingReports>=1);
});
test('unknown types and blank/null/invalid coordinates cannot become risk points',()=>{
 const s=risk.sources([{type:'A2',lng:null,lat:22},{type:'A2',lng:'',lat:22},{type:'A3',lng:120,lat:22},{type:'A1',lng:'120.29',lat:'22.73'}]);
 assert.equal(s.points.length,1);assert.deepEqual([s.quality.invalid,s.quality.unknown],[2,1]);
});
test('route proximity is configurable and returns data counts without inferred event identity',()=>{
 const s=risk.sources([{type:'A2',lng:120.29,lat:22.73036}]);
 assert.equal(risk.exposure(route,s.points,{radiusM:30}).counts.A2,0);assert.equal(risk.exposure(route,s.points,{radiusM:50}).counts.A2,1);
 assert.equal(s.eventIdentityVerified,false);assert.equal(s.period,null);
});
test('degenerate segments work, invalid geometry and invalid weights fail explicitly',()=>{
 assert.equal(risk.segmentDistanceM([120,22],[120,22],[120,22]),0);
 assert.throws(()=>risk.exposure([[NaN,22],[120,22]],[]));assert.throws(()=>risk.exposure(route,[],{weights:{A1:-1,A2:1,report:8}}));
});
test('fastest ignores hazard weights; balanced and safe include their 1.2 and 1.5 boundaries',()=>{
 const input=[{id:'fast',duration:100,weightedExposure:100,counts:{A1:3,A2:2,report:0}},{id:'middle',duration:120,weightedExposure:2,counts:{A1:0,A2:2,report:0}},{id:'safe',duration:150,weightedExposure:0,counts:{A1:0,A2:0,report:0}}];
 const selected=risk.selectCandidates(input);assert.equal(selected.fastest.id,'fast');assert.equal(selected.safe.id,'safe');assert.equal(selected.balanced.id,'middle');assert.equal(selected.globallyOptimal,false);
});
test('better exposure beyond time cap remains an explicit user option, never silently applied',()=>{
 const selected=risk.selectCandidates([{id:'fast',duration:100,weightedExposure:8},{id:'over',duration:151,weightedExposure:0}]);
 assert.equal(selected.safe.id,'fast');assert.equal(selected.overLimitOption.id,'over');assert.equal(selected.requiresUserChoice,true);
});
test('empty, same-route and invalid ETA candidates are explicit rather than three fabricated routes',()=>{
 assert.equal(risk.selectCandidates([]).status,'no_candidates');const c={id:'only',duration:60,weightedExposure:0};const s=risk.selectCandidates([c]);assert.equal(s.fastest,s.safe);assert.equal(s.safe,s.balanced);
 assert.throws(()=>risk.selectCandidates([{...c,duration:0}]));assert.throws(()=>risk.selectCandidates([c,c]));
});

test('balanced still rejects the higher-A1 screenshot route and prioritizes A1 inside its budget',()=>{const candidates=[{id:'fast',duration:330,weightedExposure:37,counts:{A1:2,A2:21,report:0}},{id:'safe',duration:366,weightedExposure:31,counts:{A1:2,A2:15,report:0}},{id:'middle',duration:336,weightedExposure:47,counts:{A1:4,A2:15,report:0}}];const s=risk.selectCandidates(candidates);assert.equal(s.balanced.counts.A1,2);assert.notEqual(s.balanced.id,'middle');candidates.push({id:'low-a1',duration:380,weightedExposure:35,counts:{A1:1,A2:27,report:0}});assert.equal(risk.selectCandidates(candidates).balanced.id,'low-a1');});
