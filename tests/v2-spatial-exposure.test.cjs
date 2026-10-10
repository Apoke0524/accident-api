const test=require('node:test'),assert=require('node:assert/strict'),risk=require('../tools/v2/route-exposure.cjs'),spatial=require('../tools/v2/spatial-exposure.cjs');
test('spatial index matches the reference for frozen real Kaohsiung routes and different radii',()=>{
 const manifest=require('../data/manifest.json'),points=risk.sources(require('../data/'+manifest.file)).points,index=spatial.buildIndex(points);
 const snapshot=require('../docs/v2/route-probe-results.json');
 for(const item of snapshot.results)for(const route of item.candidates)for(const radiusM of [10,30,50]){
  const expected=risk.exposure(route.coordinates,points,{radiusM}),actual=spatial.indexedExposure(route.coordinates,index,{radiusM});
  assert.deepEqual(actual.counts,expected.counts);assert.deepEqual(actual.matched,expected.matched);assert.equal(actual.weightedExposure,expected.weightedExposure);
 }
});
test('a boundary point and overlapping segments are retained, counted once, including equal source rows',()=>{
 const coordinates=[[120.28,22.73],[120.29,22.73],[120.28,22.73]],points=risk.sources([{lng:120.29,lat:22.73,type:'A1'},{lng:120.29,lat:22.73,type:'A1'}]).points;
 const actual=spatial.indexedExposure(coordinates,spatial.buildIndex(points,{cellM:10}));assert.equal(actual.counts.A1,2);assert.equal(actual.roadMatched,false);
});
test('long segments fall back without dropping hazard points; invalid data fail explicitly',()=>{
 const points=[{key:'r',kind:'report',coordinates:[120.28,22.73]}],route=[[119,21],[121,24]],index=spatial.buildIndex(points,{cellM:10});
 const actual=spatial.indexedExposure(route,index);assert.equal(actual.indexFallback,true);assert.deepEqual(actual.counts,risk.exposure(route,points).counts);
 assert.throws(()=>spatial.buildIndex([{key:'r',kind:'report',coordinates:[null,22]}]));assert.throws(()=>spatial.indexedExposure([[NaN,22],[120,22]],index));
});
test('a short route compares a local subset instead of scanning all source points',()=>{
 const points=Array.from({length:1000},(_,i)=>({key:String(i),kind:'A2',coordinates:[120+i*.001,22+i*.001]})),index=spatial.buildIndex(points);
 const route=[[120,22],[120.0001,22.0001]],actual=spatial.indexedExposure(route,index);
 assert.ok(actual.pointsConsidered<10);assert.deepEqual(actual.counts,risk.exposure(route,points).counts);
});
