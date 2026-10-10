// Explicit public-landmark research only; no app integration, auth, or rider GPS.
const fs=require('node:fs'),path=require('node:path'),{performance}=require('node:perf_hooks');
const {sources,exposure,selectCandidates,uniqueRoutes,provisional}=require('./route-exposure.cjs');
const root=path.resolve(__dirname,'../..'),endpoint='https://valhalla1.openstreetmap.de/route';
const cases=[
 {id:'nuk-nanzi',name:'高雄大學周邊至楠梓車站周邊',from:[120.2855,22.7333],to:[120.324,22.727]},
 {id:'zuoying-kaohsiung',name:'左營車站周邊至高雄車站周邊',from:[120.3093,22.6889],to:[120.3028,22.639]},
 {id:'kaohsiung-chengcing',name:'高雄車站周邊至澄清湖周邊',from:[120.3028,22.639],to:[120.3494,22.6512]}
];
async function request(test,excluded=[]){
 const payload={locations:[test.from,test.to].map(([lon,lat])=>({lon,lat})),costing:'motor_scooter',costing_options:{motor_scooter:{top_speed:80,use_highways:0}},units:'kilometers',format:'osrm',shape_format:'geojson',alternates:2,
  ...(excluded.length?{exclude_locations:excluded.map(p=>({lon:p[0],lat:p[1]}))}:{})};
 const start=performance.now();
 const response=await fetch(endpoint+'?json='+encodeURIComponent(JSON.stringify(payload)),{headers:{'X-Client-Id':'accident-api-local-feasibility'},signal:AbortSignal.timeout(30000)});
 const data=await response.json();
 if(!response.ok||data.code!=='Ok'||!Array.isArray(data.routes)||!data.routes.length)throw Error('route_probe_failed');
 return {routes:data.routes,elapsedMs:Math.round(performance.now()-start),warnings:data.warnings||[],payload};
}
async function main(){
 const output=process.argv[2];if(!output)throw Error('usage: node tools/v2/valhalla-probe.cjs OUTPUT_JSON');
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'data/manifest.json'))),history=JSON.parse(fs.readFileSync(path.join(root,'data',manifest.file)));
 const risk=sources(history),results=[];
 for(const test of cases){
  let original;
  try{original=await request(test);}catch{results.push({id:test.id,status:'service_unavailable'});continue;}
  const originalCandidates=original.routes.map((route,index)=>({id:'baseline-'+index,duration:route.duration,distance:route.distance,coordinates:route.geometry.coordinates,...exposure(route.geometry.coordinates,risk.points)}));
  // Bound hard exclusions: this is an avoid-point experiment, not soft weighted routing.
  const exclude=[...new Map(originalCandidates[0].matched.filter(p=>p.kind==='A1').map(p=>[p.coordinates.join(','),p.coordinates])).values()].slice(0,8);
  await new Promise(resolve=>setTimeout(resolve,1100));
  let avoiding=null;try{if(exclude.length)avoiding=await request(test,exclude);}catch{}
  const start=performance.now(),rawCandidates=[...originalCandidates,...(avoiding?.routes||[]).map((route,index)=>({id:'avoid-'+index,duration:route.duration,distance:route.distance,coordinates:route.geometry.coordinates,...exposure(route.geometry.coordinates,risk.points)}))];
  const candidates=uniqueRoutes(rawCandidates);
  const selection=selectCandidates(candidates),compact=route=>route?{id:route.id,duration:route.duration,distance:route.distance,counts:route.counts,weightedExposure:route.weightedExposure}:null;
  results.push({id:test.id,name:test.name,from:test.from,to:test.to,status:'candidate_probe_complete',elapsedMs:original.elapsedMs,avoidElapsedMs:avoiding?.elapsedMs||null,excludedLocations:exclude.length,avoidRequestSucceeded:Boolean(avoiding),avoidAddedDistinctGeometry:candidates.some(c=>c.id.startsWith('avoid-')),rawCandidateCount:rawCandidates.length,uniqueCandidateCount:candidates.length,warnings:[...original.warnings,...(avoiding?.warnings||[])],geometryEvaluationMs:Math.round((performance.now()-start)*100)/100,
   candidates:candidates.map(route=>({...compact(route),coordinates:route.coordinates})),selection:{...selection,fastest:compact(selection.fastest),safe:compact(selection.safe),balanced:compact(selection.balanced),overLimitOption:compact(selection.overLimitOption)},
   legalNetworkVerified:false,softWeightsAppliedInsideEngine:false,reportAvoidanceTested:false});
  await new Promise(resolve=>setTimeout(resolve,1100));
 }
 const report={schemaVersion:1,retrievedAt:new Date().toISOString(),phase:1,engineCandidate:'Valhalla demo, not selected for production',endpoint,costing:'motor_scooter',engineOptions:{top_speed:80,use_highways:0,alternates:2,format:'osrm',shape_format:'geojson'},configStatus:'provisional-not-calibrated',config:provisional,historyVersion:manifest.version,quality:risk.quality,results,
  limitations:['Public landmark coordinates are approximate; no rider GPS transmitted.','30m proximity cannot distinguish parallel roads, bridges or opposite lanes.','No event deduplication without verified event IDs.','Three alternatives plus bounded hard exclusions do not find a globally safest route.','exclude_locations excludes nearest edges; not an arbitrary per-point soft cost.','No production service capacity, highway access, junction maneuver or phone sensing acceptance.']};
 fs.mkdirSync(path.dirname(path.resolve(output)),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({cases:results.length,successful:results.filter(x=>x.status==='candidate_probe_complete').length,output}));
 if(results.some(x=>x.status!=='candidate_probe_complete'))process.exitCode=1;
}
if(require.main===module)main().catch(()=>{console.error('Valhalla experiment failed; request details omitted.');process.exitCode=1});
module.exports={cases};
