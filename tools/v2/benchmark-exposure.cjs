const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const {sources,exposure}=require('./route-exposure.cjs'),{buildIndex,indexedExposure}=require('./spatial-exposure.cjs');
const root=path.resolve(__dirname,'../..');
function main(){
 const output=process.argv[2];if(!output)throw Error('output_required');
 const m=JSON.parse(fs.readFileSync(path.join(root,'data/manifest.json'))),points=sources(JSON.parse(fs.readFileSync(path.join(root,'data',m.file)))).points;
 const routes=JSON.parse(fs.readFileSync(path.join(root,'docs/v2/route-probe-results.json'))),buildStart=performance.now(),index=buildIndex(points),buildMs=performance.now()-buildStart,results=[];
 for(const group of routes.results)for(const route of group.candidates){
  // Warm both implementations before recording 7 runs; never assert a timing threshold.
  indexedExposure(route.coordinates,index);exposure(route.coordinates,points);
  const brute=[],indexed=[];
  for(let run=0;run<7;run++){
   let start=performance.now();const expected=exposure(route.coordinates,points);brute.push(performance.now()-start);
   start=performance.now();const actual=indexedExposure(route.coordinates,index);indexed.push(performance.now()-start);
   assert.deepEqual(actual.counts,expected.counts);assert.deepEqual(actual.matched,expected.matched);
  }
  const median=list=>Math.round([...list].sort((a,b)=>a-b)[3]*1000)/1000;
  results.push({caseId:group.id,candidateId:route.id,sourcePoints:points.length,pointsConsidered:indexedExposure(route.coordinates,index).pointsConsidered,referenceMedianMs:median(brute),indexedMedianMs:median(indexed),equivalent:true});
 }
 const report={schemaVersion:1,measuredAt:new Date().toISOString(),runtime:process.version,measurement:'local Node wall clock, not Worker CPU or production latency',indexBuildMs:Math.round(buildMs*1000)/1000,iterations:7,historyVersion:m.version,results};
 fs.mkdirSync(path.dirname(path.resolve(output)),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({routes:results.length,indexBuildMs:report.indexBuildMs,output}));
}
if(require.main===module)main();
