/* Shared candidate comparison; proximity is provisional, not a road/lane match. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.RouteRisk=api;})(typeof window==='undefined'?globalThis:window,function(){
const provisional=Object.freeze({radiusM:30,weights:Object.freeze({A1:8,A2:1,report:8}),safeTimeRatio:1.5});
function point(p){return Array.isArray(p)&&p.length>=2&&p.slice(0,2).every(v=>typeof v==='number'&&Number.isFinite(v))&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;}
function coordinate(v,limit){if(!['number','string'].includes(typeof v)||String(v).trim()==='')return null;const n=Number(v);return Number.isFinite(n)&&Math.abs(n)<=limit?n:null;}
function sources(history,reports=[]){
 const points=[],quality={invalid:0,unknown:0,duplicateReports:0,conflictingReports:0,missingDates:0,missingEventIds:0},seen=new Map();
 for(const [index,row] of history.entries()){
  const lng=coordinate(row?.lng,180),lat=coordinate(row?.lat,90);
  if(lng===null||lat===null){quality.invalid++;continue;}
  if(!['A1','A2'].includes(row.type)){quality.unknown++;continue;}
  if(!row.occurredAt)quality.missingDates++;if(!row.eventId)quality.missingEventIds++;
  // Keep every historical source row: equal coordinates/text cannot establish event identity.
  points.push({key:'history:'+index,kind:row.type,coordinates:[lng,lat]});
 }
 for(const row of reports){
  if(row?.status==='resolved')continue;
  if(row?.status!=='active'){quality.unknown++;continue;}
  const lng=coordinate(row.longitude,180),lat=coordinate(row.latitude,90);
  if(lng===null||lat===null||!Number.isSafeInteger(row.id)||row.id<1){quality.invalid++;continue;}
  const key='report:'+row.id,signature=JSON.stringify([lng,lat]);
  if(seen.has(key)){
   if(seen.get(key)!==signature){quality.conflictingReports++;const i=points.findIndex(p=>p.key===key);if(i>=0)points.splice(i,1);seen.set(key,'conflict');}
   else quality.duplicateReports++;
   continue;
  }
  seen.set(key,signature);points.push({key,kind:'report',coordinates:[lng,lat]});
 }
 return {points,quality,countUnit:'資料筆數',period:null,eventIdentityVerified:false};
}
function segmentDistanceM(p,a,b){
 const scale=111320,cos=Math.cos(p[1]*Math.PI/180);
 const ax=(a[0]-p[0])*scale*cos,ay=(a[1]-p[1])*scale,bx=(b[0]-p[0])*scale*cos,by=(b[1]-p[1])*scale;
 const dx=bx-ax,dy=by-ay,length=dx*dx+dy*dy;
 const t=length?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/length)):0;
 return Math.hypot(ax+t*dx,ay+t*dy);
}
function exposure(coordinates,riskPoints,{radiusM=provisional.radiusM,weights=provisional.weights}={}){
 if(!Array.isArray(coordinates)||coordinates.length<2||coordinates.some(p=>!point(p)))throw Error('invalid_route_geometry');
 if(!Number.isFinite(radiusM)||radiusM<=0||radiusM>500||['A1','A2','report'].some(k=>!Number.isFinite(weights[k])||weights[k]<0))throw Error('invalid_experiment_config');
 const counts={A1:0,A2:0,report:0},matched=[],seen=new Set(),latitudes=coordinates.map(p=>p[1]),longitudes=coordinates.map(p=>p[0]);
 const padLat=radiusM/111320,padLng=radiusM/(111320*Math.max(.01,Math.cos(Math.max(...latitudes.map(Math.abs))*Math.PI/180)));
 const bounds=[Math.min(...longitudes)-padLng,Math.min(...latitudes)-padLat,Math.max(...longitudes)+padLng,Math.max(...latitudes)+padLat];
 for(const risk of riskPoints){
  if(!risk||!point(risk.coordinates)||!Object.hasOwn(counts,risk.kind)||typeof risk.key!=='string')throw Error('invalid_risk_point');
  if(seen.has(risk.key))continue;seen.add(risk.key);
  const p=risk.coordinates;if(p[0]<bounds[0]||p[0]>bounds[2]||p[1]<bounds[1]||p[1]>bounds[3])continue;
  let distance=Infinity;
  for(let i=1;i<coordinates.length;i++)distance=Math.min(distance,segmentDistanceM(p,coordinates[i-1],coordinates[i]));
  if(distance<=radiusM){counts[risk.kind]++;matched.push({...risk,distanceM:distance});}
 }
 return {counts,matched,weightedExposure:counts.A1*weights.A1+counts.A2*weights.A2+counts.report*weights.report,countUnit:'資料筆數',method:'near-polyline-provisional',roadMatched:false};
}
function selectCandidates(candidates,{safeTimeRatio=provisional.safeTimeRatio}={}){
 if(!Number.isFinite(safeTimeRatio)||safeTimeRatio<1)throw Error('invalid_time_ratio');
 if(!Array.isArray(candidates)||!candidates.length)return {status:'no_candidates',fastest:null,safe:null,balanced:null};
 const ids=new Set();
 for(const c of candidates){if(!c||typeof c.id!=='string'||ids.has(c.id)||!Number.isFinite(c.duration)||c.duration<=0||!Number.isFinite(c.weightedExposure)||c.weightedExposure<0)throw Error('invalid_candidate');ids.add(c.id);}
 const fastest=[...candidates].sort((a,b)=>a.duration-b.duration||a.id.localeCompare(b.id))[0];
 const limit=fastest.duration*safeTimeRatio,rank=(a,b)=>a.weightedExposure-b.weightedExposure||a.duration-b.duration||a.id.localeCompare(b.id);
 const best=[...candidates].sort(rank)[0],allowed=candidates.filter(c=>c.duration<=limit);
 const safe=[...allowed].sort(rank)[0];
 // Apply the PRD's A1 priority before preferring an intermediate travel time.
 const minA1=Math.min(...allowed.map(c=>c.counts?.A1||0));
 const fewerA1=allowed.filter(c=>(c.counts?.A1||0)===minA1);
 const minReports=Math.min(...fewerA1.map(c=>c.counts?.report||0));
 const eligible=fewerA1.filter(c=>(c.counts?.report||0)===minReports);
 const between=eligible.filter(c=>c.duration>fastest.duration&&c.duration<safe.duration);
 const balanced=[...(between.length?between:eligible)].sort((a,b)=>
  Math.abs(a.duration-(fastest.duration+safe.duration)/2)-Math.abs(b.duration-(fastest.duration+safe.duration)/2)||rank(a,b))[0];
 return {status:best.duration>limit?'better_exposure_over_limit':'within_limit',fastest,safe,balanced,timeLimitSeconds:limit,
  overLimitOption:best.duration>limit?best:null,requiresUserChoice:best.duration>limit,
  candidateCount:candidates.length,searchCoverage:'sampled-candidates-only',globallyOptimal:false};
}
function uniqueRoutes(candidates){
 const seen=new Set();
 return candidates.filter(candidate=>{
  if(!Array.isArray(candidate.coordinates)||candidate.coordinates.length<2||candidate.coordinates.some(p=>!point(p)))throw Error('invalid_route_geometry');
  // Exact path identity, not matching counts: different paths can have identical exposure.
  const key=JSON.stringify(candidate.coordinates.map(p=>p.slice(0,2)));
  if(seen.has(key))return false;seen.add(key);return true;
 });
}

const validPoint=p=>Array.isArray(p)&&p.length>=2&&p.slice(0,2).every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
function buildIndex(points,{cellM=100}={}){
 if(!Array.isArray(points)||!Number.isFinite(cellM)||cellM<10||cellM>1000)throw Error('invalid_spatial_index');
 const step=cellM/111320,cells=new Map(),seen=new Set();
 for(const [i,p] of points.entries()){
  if(!p||!validPoint(p.coordinates)||typeof p.key!=='string'||!['A1','A2','report'].includes(p.kind))throw Error('invalid_risk_point');
  if(seen.has(p.key))throw Error('duplicate_risk_key');seen.add(p.key);
  const key=Math.floor(p.coordinates[0]/step)+','+Math.floor(p.coordinates[1]/step);
  if(!cells.has(key))cells.set(key,[]);cells.get(key).push(i);
 }
 return {step,cells,points};
}
function indexedExposure(coordinates,index,config={}){
 const radiusM=config.radiusM??provisional.radiusM;
 if(!Array.isArray(coordinates)||coordinates.length<2||coordinates.some(p=>!validPoint(p)))throw Error('invalid_route_geometry');
 if(!Number.isFinite(radiusM)||radiusM<=0||radiusM>500)throw Error('invalid_experiment_config');
 const found=new Set(),padLat=radiusM/111320;
 const maxAbsLat=coordinates.reduce((n,p)=>Math.max(n,Math.abs(p[1])),0);
 const padLng=radiusM/(111320*Math.max(.01,Math.cos((maxAbsLat+padLat)*Math.PI/180)));
 for(let i=1;i<coordinates.length;i++){
  const a=coordinates[i-1],b=coordinates[i],xmin=Math.floor((Math.min(a[0],b[0])-padLng)/index.step),xmax=Math.floor((Math.max(a[0],b[0])+padLng)/index.step);
  const ymin=Math.floor((Math.min(a[1],b[1])-padLat)/index.step),ymax=Math.floor((Math.max(a[1],b[1])+padLat)/index.step);
  // Long/invalid-scale requests fall back to the reference; never omit points to hit a budget.
  if((xmax-xmin+1)*(ymax-ymin+1)>50000)return {...exposure(coordinates,index.points,config),pointsConsidered:index.points.length,indexFallback:true};
  for(let x=xmin;x<=xmax;x++)for(let y=ymin;y<=ymax;y++)for(const n of index.cells.get(x+','+y)||[])found.add(n);
 }
 const subset=[...found].sort((a,b)=>a-b).map(n=>index.points[n]);
 return {...exposure(coordinates,subset,config),pointsConsidered:subset.length,indexFallback:false};
}

return {provisional,sources,segmentDistanceM,exposure,selectCandidates,uniqueRoutes,buildIndex,indexedExposure};
});
