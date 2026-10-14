import type {Analysis,RideEvent} from './rideAnalysis';

export interface RoadEvidence {at:number;road:string;crossRoad?:string;junction?:number[]}
export interface RouteComparison {
 status:'available'|'insufficient';previousRides:number;
 current?:{brakingPerKm:number;corneringPerKm:number};
 previous?:{brakingPerKm:number;corneringPerKm:number};
 history?:{distanceKm:number;brakingPerKm:number;corneringPerKm:number}[];
}
const label=(s:unknown):s is string=>typeof s==='string'&&s.trim().length>0&&s.trim().length<=100&&!/[<>\x00-\x1f]|https?:\/\//i.test(s);
const distance=(a:number[],b:number[])=>Math.hypot((a[0]-b[0])*111320*Math.cos((a[1]+b[1])*Math.PI/360),(a[1]-b[1])*111320);
export function roadEvidence(value:unknown,gps:number[][]):RoadEvidence|null{
 const v=value as Partial<RoadEvidence>|null;if(!v||typeof v!=='object'||!label(v.road)||!Number.isFinite(v.at))return null;
 const p=gps.find(p=>p[0]===v.at);if(!p)return null;
 if(v.crossRoad!==undefined||v.junction!==undefined){
  if(!label(v.crossRoad)||v.crossRoad.trim()===v.road.trim()||!Array.isArray(v.junction)||v.junction.length!==2||!v.junction.every(Number.isFinite)||Math.abs(v.junction[0])>180||Math.abs(v.junction[1])>90||distance(v.junction,[p[2],p[1]])>80)return null;
  return {at:v.at!,road:v.road.trim(),crossRoad:v.crossRoad.trim(),junction:v.junction.slice()};
 }
 return {at:v.at!,road:v.road.trim()};
}
export function eventRoads(events:RideEvent[],chunks:{gps:number[][];roads?:RoadEvidence[]}[]):RideEvent[]{
 const contexts=new Map<number,RoadEvidence>();
 for(const chunk of chunks)for(const value of chunk.roads||[]){const valid=roadEvidence(value,chunk.gps);if(valid)contexts.set(valid.at,valid);}
 return events.map(e=>{const c=contexts.get(e.at);return c?{...e,location:{road:c.road,...(c.crossRoad?{crossRoad:c.crossRoad}:{}),source:'navigation' as const}}:e;});
}
export function roadLabel(event:RideEvent){
 const loc=event.location;if(!loc||!label(loc.road))return null;
 return label(loc.crossRoad)&&loc.crossRoad!==loc.road?loc.road+'與'+loc.crossRoad+'路口附近':loc.road+'路段附近';
}

// This is private, same-direction geometric similarity, never a road-name lookup
// or proof of safe driving. Reject gaps, noisy fixes and opposite-direction trips.
export function routeSamples(gps:number[][]){
 const points:{x:number;y:number;heading:number}[]=[];
 for(let i=1;i<gps.length;i++){
  const a=gps[i-1],b=gps[i],dt=b[0]-a[0];
  if(b[6]||dt<=0||dt>5000||a[3]>20||b[3]>20||!a.slice(0,4).every(Number.isFinite)||!b.slice(0,4).every(Number.isFinite))continue;
  const d=distance([a[2],a[1]],[b[2],b[1]]);if(d<3||d>60*dt/1000+a[3]+b[3])continue;
  const p={x:b[2],y:b[1],heading:Math.atan2((b[2]-a[2])*Math.cos(b[1]*Math.PI/180),b[1]-a[1])*180/Math.PI};
  if(!points.length||distance([p.x,p.y],[points.at(-1)!.x,points.at(-1)!.y])>=10)points.push(p);
 }
 if(points.length>600){const stride=(points.length-1)/599;return Array.from({length:600},(_,i)=>points[Math.round(i*stride)]);}
 return points;
}
type Samples=ReturnType<typeof routeSamples>;
function overlap(a:Samples,b:Samples){
 const scale=111320*Math.cos(24*Math.PI/180),key=(p:{x:number;y:number})=>[Math.floor(p.x*scale/35),Math.floor(p.y*111320/35)];
 const grid=new Map<string,Samples>();for(const p of b){const k=key(p).join(',');const cell=grid.get(k)||[];cell.push(p);grid.set(k,cell);}
 let matched=0;for(const p of a){const [x,y]=key(p);let found=false;
  for(let dx=-1;dx<=1&&!found;dx++)for(let dy=-1;dy<=1&&!found;dy++)for(const q of grid.get([x+dx,y+dy].join(','))||[]){
   const angle=Math.abs(((p.heading-q.heading+540)%360)-180);
   if(angle<=45&&distance([p.x,p.y],[q.x,q.y])<=35){found=true;break;}
  }if(found)matched++;
 }return matched/a.length;
}
export function similarRoute(a:Samples,b:Samples){
 if(a.length<20||b.length<20)return false;
 if(distance([a[0].x,a[0].y],[b[0].x,b[0].y])>150||distance([a.at(-1)!.x,a.at(-1)!.y],[b.at(-1)!.x,b.at(-1)!.y])>150)return false;
 return overlap(a,b)>=.85&&overlap(b,a)>=.85;
}
const eligible=(a:Analysis)=>a?.scoreReady===true&&a.distanceKm>=.5&&Number.isFinite(a.distanceKm)&&Number.isFinite(a.coveragePercent)&&a.coveragePercent!>=70&&Number.isInteger(a.counts?.braking)&&a.counts.braking!>=0&&Number.isInteger(a.counts?.cornering)&&a.counts.cornering!>=0;
const rates=(a:Analysis)=>({brakingPerKm:Math.round(a.counts.braking!/a.distanceKm*100)/100,corneringPerKm:Math.round(a.counts.cornering!/a.distanceKm*100)/100});
export function compareRoutes(current:Analysis,gps:number[][],prior:{analysis:Analysis;gps:number[][]}[]):RouteComparison{
 const empty:RouteComparison={status:'insufficient',previousRides:0};if(!eligible(current))return empty;
 const path=routeSamples(gps),matches=prior.slice(0,5).filter(p=>eligible(p.analysis)&&p.analysis.version===current.version&&p.analysis.scoringStatus===current.scoringStatus&&Math.abs(p.analysis.coveragePercent!-current.coveragePercent!)<=10&&p.analysis.distanceKm/current.distanceKm>=.8&&p.analysis.distanceKm/current.distanceKm<=1.2&&similarRoute(path,routeSamples(p.gps)));
 if(!matches.length)return empty;
 const total=matches.reduce((n,p)=>n+p.analysis.distanceKm,0),sum=(type:'braking'|'cornering')=>Math.round(matches.reduce((n,p)=>n+p.analysis.counts[type]!,0)/total*100)/100;
 return {status:'available',previousRides:matches.length,current:rates(current),previous:{brakingPerKm:sum('braking'),corneringPerKm:sum('cornering')},history:matches.map(p=>({distanceKm:p.analysis.distanceKm,...rates(p.analysis)}))};
}
