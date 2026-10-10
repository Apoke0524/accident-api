// Bounded requests using only the previously saved public landmark routes / public history.
const fs=require('node:fs'),path=require('node:path');
const {exposure,sources}=require('./route-exposure.cjs'),{screenTrace,locateRisk}=require('./road-evidence.cjs');
const root=path.resolve(__dirname,'../..'),endpoint='https://valhalla1.openstreetmap.de';
async function request(action,payload){
 const response=await fetch(endpoint+'/'+action,{method:'POST',headers:{'Content-Type':'application/json','X-Client-Id':'accident-api-local-feasibility'},body:JSON.stringify(payload),signal:AbortSignal.timeout(45000)});
 const data=await response.json();if(!response.ok)throw Error('road_service_failed');return data;
}
const gap=()=>new Promise(resolve=>setTimeout(resolve,1100));
async function main(){
 const output=process.argv[2];if(!output)throw Error('output_required');
 const routes=JSON.parse(fs.readFileSync(path.join(root,'docs/v2/route-probe-results.json'))),manifest=JSON.parse(fs.readFileSync(path.join(root,'data/manifest.json')));
 const points=sources(JSON.parse(fs.readFileSync(path.join(root,'data',manifest.file)))).points,results=[];
 for(const test of routes.results){
  const candidates=[];
  for(const candidate of test.candidates){
   try{
    const trace=await request('trace_attributes',{costing:'motor_scooter',costing_options:{motor_scooter:{top_speed:80,use_highways:0}},shape_match:'edge_walk',shape:candidate.coordinates.map(([lon,lat])=>({lon,lat})),units:'kilometers',filters:{action:'include',attributes:['edge.names','edge.way_id','edge.road_class','edge.use','edge.forward','edge.traversability','edge.begin_shape_index','edge.end_shape_index','edge.bridge','edge.tunnel','shape','osm_changeset']}});
    candidates.push({id:candidate.id,...screenTrace(trace)});
   }catch{candidates.push({id:candidate.id,status:'missing_evidence',legalNetworkVerified:false});}
   await gap();
  }
  const fastest=test.candidates.find(x=>x.id===test.selection.fastest.id);
  const sample=[...new Map(exposure(fastest.coordinates,points).matched.filter(p=>p.kind==='A1').map(p=>[p.coordinates.join(','),p])).values()].slice(0,8);
  let mappings=[];
  if(sample.length){
   try{const locations=sample.map(p=>({lon:p.coordinates[0],lat:p.coordinates[1]}));
    const located=await request('locate',{verbose:true,costing:'motor_scooter',locations});
    if(!Array.isArray(located)||located.length!==sample.length)throw Error('invalid_locate_response');
    mappings=sample.map((p,i)=>({key:p.key,coordinates:p.coordinates,...locateRisk(p.coordinates,located[i])}));
   }catch{mappings=sample.map(p=>({key:p.key,status:'missing_evidence',wayId:null}));}
   await gap();
  }
  results.push({id:test.id,candidates,riskSample:mappings});
 }
 const report={schemaVersion:1,retrievedAt:new Date().toISOString(),phase:1,routeSnapshotRetrievedAt:routes.retrievedAt,historyVersion:manifest.version,engineCandidate:'Valhalla demo, research only',source:endpoint,matchingStatus:'provisional-not-calibrated',riskConfig:{maximumDistanceM:30,ambiguityGapM:10},results,legalNetworkVerified:false,
  limitations:['Engine attributes are not Taiwanese legal evidence.','Graph way matching is provisional; unknown/ambiguous results remain unresolved.','Only up to 8 A1 locations on each fastest public route were sampled; not a citywide mapping.','This does not apply dynamic hazard weights inside the engine.']};
 fs.mkdirSync(path.dirname(path.resolve(output)),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
 const all=results.flatMap(x=>x.candidates);console.log(JSON.stringify({routes:all.length,withEvidence:all.filter(x=>x.status!=='missing_evidence').length,flags:all.filter(x=>x.status==='needs_review').length,output}));
 if(all.some(x=>x.status==='missing_evidence'))process.exitCode=1;
}
if(require.main===module)main().catch(()=>{console.error('Road audit could not complete; no private data logged.');process.exitCode=1;});
