// Collection quality is separate from calibrated behavioural scoring.
// Prototype observations are enabled for field testing, explicitly separate from validated scoring.
export interface AnalysisConfig {version:string;calibrated:boolean;experimental?:boolean;brakeMps2:number;cornerDegS:number;minimumSpeedMps:number;holdMs:number;cooldownMs:number;cornerHoldMs:number;cornerCooldownMs:number;cornerReleaseMs:number;cornerActiveRatio:number}
export const analysisConfig:Readonly<AnalysisConfig> = Object.freeze({version:'experimental-6',calibrated:false,experimental:true,brakeMps2:2,cornerDegS:55,minimumSpeedMps:3,holdMs:400,cooldownMs:3000,cornerHoldMs:600,cornerCooldownMs:8000,cornerReleaseMs:2000,cornerActiveRatio:.65});
export interface RideEvent {type:'braking'|'cornering';at:number;latitude:number;longitude:number;intensity:number;detail:string;distanceKm?:number;location?:{road:string;crossRoad?:string;source:'navigation'};measurements?:{speedKmh:number;durationMs:number;decelerationMps2?:number;rotationDegS?:number}}
export interface Analysis {version:string;durationSeconds:number;distanceKm:number;gpsSamples:number;motionSamples:number;reasons:string[];scoreReady:boolean;score:number|null;brakingScore:number|null;corneringScore:number|null;events:RideEvent[];counts:{braking:number|null;cornering:number|null};scoringStatus?:'experimental'|'calibrated'|'unavailable';observedSeconds?:number;coveragePercent?:number;track?:number[][][];comparison?:import('./rideContext').RouteComparison;recording?:{permission:string;maxGpsGapMs:number;maxMotionGapMs:number|null;motionHz:number;knownSpeedPercent:number};}
const distance=(a:number[],b:number[])=>{const r=Math.PI/180,x=(b[1]-a[1])*r,y=(b[2]-a[2])*r;return 6371000*2*Math.asin(Math.min(1,Math.sqrt(Math.sin(x/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin(y/2)**2)));};
// Private location labels are derived locally, never sent to Gemini or a geocoder.
// Count only the same valid GPS intervals as the report's effective distance.
export function locateEvents(events:RideEvent[],gps:number[][]){
 let metres=0;const positions=new Map<number,number>();
 gps.forEach((b,i)=>{if(i){const a=gps[i-1],dt=(b[0]-a[0])/1000,step=distance(a,b);if(!b[6]&&dt>0&&dt<=3&&step<=60*dt+a[3]+b[3])metres+=step;}positions.set(b[0],Math.round(metres)/1000);});
 return events.map(e=>positions.has(e.at)?{...e,distanceKm:positions.get(e.at)}:e);
}
export function analyseRide(chunks:{gps:number[][];motion:number[][];gaps:{at:number;reason:string}[]}[],startedAt:number,endedAt:number,permission:string,config:AnalysisConfig={...analysisConfig}) : Analysis {
 const gps=chunks.flatMap(c=>c.gps),motion=chunks.flatMap(c=>c.motion),gaps=chunks.flatMap(c=>c.gaps).sort((a,b)=>a.at-b.at);
 const reasons:string[]=[],seconds=Math.max(0,(endedAt-startedAt)/1000);
 const ordered=(samples:number[][])=>samples.every((p,i)=>p[0]>=startedAt&&p[0]<=endedAt&&(!i||p[0]>samples[i-1][0]));
 if(!ordered(gps)||!ordered(motion))reasons.push('non_monotonic_samples');
 if(seconds<30)reasons.push('observation_too_short');
 if(permission!=='granted'||motion.length<seconds*20)reasons.push('motion_rate_low');
 const maxGap=(samples:number[][])=>{let gap=Math.max(samples.length?samples[0][0]-startedAt:seconds*1000,samples.length?endedAt-samples[samples.length-1][0]:seconds*1000);for(let i=1;i<samples.length;i++)gap=Math.max(gap,samples[i][0]-samples[i-1][0]);return gap;};
 if(maxGap(motion)>500)reasons.push('motion_gap');
 if(gps.length<2||maxGap(gps)>3000)reasons.push('gps_gap');
 if(gaps.length)reasons.push(gaps.some(g=>['background_interruption','page_exit'].includes(g.reason))?'background_interruption':'gps_insufficient');
 let metres=0;
 for(let i=1;i<gps.length;i++){const a=gps[i-1],b=gps[i],dt=(b[0]-a[0])/1000,step=distance(a,b);if(!b[6]&&dt>0&&dt<=3&&step<=60*dt+a[3]+b[3])metres+=step;}
 if(metres<100)reasons.push('distance_too_short');
 if(!config.calibrated&&!config.experimental)reasons.push('calibration_pending');
 // A coarse, bounded private overview is useful even when event scoring is gated.
 const track:number[][][]=[],stride=Math.max(1,Math.ceil(gps.length/240));let segment:number[][]=[],last:number[]|null=null,points=0;
 const close=()=>{if(last&&points<512&&(!segment.length||segment.at(-1)![0]!==last[1]||segment.at(-1)![1]!==last[2])){segment.push([last[1],last[2]]);points++;}if(segment.length)track.push(segment);segment=[];last=null;};
 for(let i=0;i<gps.length&&points<510;i++){const p=gps[i];if(!p.slice(0,4).every(Number.isFinite)||Math.abs(p[1])>90||Math.abs(p[2])>180||p[3]<0||p[3]>50){close();continue;}
  if(last&&(p[6]||p[0]<=last[0]||p[0]-last[0]>5000||distance(last,p)>60*(p[0]-last[0])/1000+last[3]+p[3]))close();
  if(!segment.length||i%stride===0){segment.push([p[1],p[2]]);points++;}last=p;
 }close();
 const result:Analysis={version:config.version,durationSeconds:Math.round(seconds),distanceKm:Math.round(metres)/1000,gpsSamples:gps.length,motionSamples:motion.length,reasons:[...new Set(reasons)],scoreReady:false,score:null,brakingScore:null,corneringScore:null,events:[],counts:{braking:null,cornering:null},track,recording:{permission,maxGpsGapMs:maxGap(gps),maxMotionGapMs:maxGap(motion),motionHz:seconds?Math.round(motion.length/seconds*10)/10:0,knownSpeedPercent:gps.length?Math.round(gps.filter(p=>typeof p[4]==='number'&&Number.isFinite(p[4])).length/gps.length*100):0}};
 result.scoringStatus='unavailable';result.observedSeconds=0;result.coveragePercent=0;
 if(!ordered(gps)||!ordered(motion)||seconds<30||permission!=='granted'||metres<100||!config.calibrated&&!config.experimental)return result;
 // Sustained GPS deceleration corroborated by linear motion avoids treating noise as braking.
 let brakeStart:number|null=null,cornerStart:number|null=null,cornerQuietSince:number|null=null,lastBrake=-Infinity,lastCorner=-Infinity,j=0,gapIndex=0,brakeRecorded=false,cornerRecorded=false,observedSeconds=0,observedMetres=0;
 for(let i=1;i<gps.length;i++){
  const a=gps[i-1],b=gps[i],dt=(b[0]-a[0])/1000;
  while(j<motion.length&&motion[j][0]<a[0])j++;
  const window:number[][]=[];for(let k=j;k<motion.length&&motion[k][0]<=b[0];k++)window.push(motion[k]);
  const validGps=(p:number[])=>p.slice(0,4).every(Number.isFinite)&&Math.abs(p[1])<=90&&Math.abs(p[2])<=180&&p[3]>=0&&p[3]<=50&&typeof p[4]==='number'&&Number.isFinite(p[4])&&p[4]>=0&&p[4]<=60;
  let motionGap=window.length?Math.max(window[0][0]-a[0],b[0]-window.at(-1)![0]):Infinity;
  for(let k=1;k<window.length;k++)motionGap=Math.max(motionGap,window[k][0]-window[k-1][0]);
  while(gapIndex<gaps.length&&gaps[gapIndex].at<=a[0])gapIndex++;
  const step=distance(a,b),interrupted=gapIndex<gaps.length&&gaps[gapIndex].at<=b[0];
  const usable=validGps(a)&&validGps(b)&&!b[6]&&dt>0&&dt<=3&&step<=60*dt+a[3]+b[3]&&!interrupted&&window.length>=dt*20&&motionGap<=500&&window.every(p=>p.length===7&&p.every(Number.isFinite));
  if(!usable){brakeStart=cornerStart=cornerQuietSince=null;brakeRecorded=cornerRecorded=false;continue;}
  observedSeconds+=dt;observedMetres+=step;
  const acceleration=window.length?window.reduce((n,p)=>n+Math.hypot(p[1],p[2],p[3]),0)/window.length:0;
  // Rotation magnitude is mount-axis independent; it cannot diagnose speed limits or road curvature.
  const rotation=window.length?window.reduce((n,p)=>n+Math.hypot(p[4],p[5],p[6]),0)/window.length:0;
  // Sustained, coherent rotation excludes isolated jolts and alternating mount vibration.
  // The vector ratio is mount-axis independent; it is not a turn-speed safety judgment.
  const turnVector=window.reduce((v,p)=>[v[0]+p[4],v[1]+p[5],v[2]+p[6]],[0,0,0]);
  const coherence=Math.hypot(...turnVector)/(rotation*window.length||1);
  const activeRotation=window.filter(p=>Math.hypot(p[4],p[5],p[6])>=config.cornerDegS).length/window.length;
  const speedKnown=typeof a[4]==='number'&&typeof b[4]==='number';
  const braking=speedKnown&&a[4]>=config.minimumSpeedMps&&dt>0&&(a[4]-b[4])/dt>=config.brakeMps2&&acceleration>=config.brakeMps2*.7;
  const corner=speedKnown&&b[4]>=config.minimumSpeedMps&&rotation>=config.cornerDegS&&activeRotation>=config.cornerActiveRatio&&coherence>=.7;
  brakeStart=braking?(brakeStart??a[0]):null;cornerStart=corner?(cornerStart??a[0]):null;
  if(!braking)brakeRecorded=false;
  cornerQuietSince=corner?null:(cornerQuietSince??a[0]);
  if(cornerQuietSince!==null&&b[0]-cornerQuietSince>=config.cornerReleaseMs)cornerRecorded=false;
  if(!brakeRecorded&&brakeStart!==null&&b[0]-brakeStart>=config.holdMs&&b[0]-lastBrake>=config.cooldownMs){brakeRecorded=true;lastBrake=b[0];result.events.push({type:'braking',at:b[0],latitude:b[1],longitude:b[2],intensity:Math.min(3,(a[4]-b[4])/dt/config.brakeMps2),detail:'持續減速，動作資料相符',measurements:{speedKmh:Math.round(b[4]*36)/10,durationMs:b[0]-brakeStart,decelerationMps2:Math.round((a[4]-b[4])/dt*100)/100}});}
  if(!cornerRecorded&&cornerStart!==null&&b[0]-cornerStart>=config.cornerHoldMs&&b[0]-lastCorner>=config.cornerCooldownMs){cornerRecorded=true;lastCorner=b[0];result.events.push({type:'cornering',at:b[0],latitude:b[1],longitude:b[2],intensity:Math.min(3,rotation/config.cornerDegS),detail:'持續且方向一致的較急轉向／傾斜動作',measurements:{speedKmh:Math.round(b[4]*36)/10,durationMs:b[0]-cornerStart,rotationDegS:Math.round(rotation*10)/10}});}
 }
 result.observedSeconds=Math.round(observedSeconds);result.coveragePercent=Math.min(100,Math.round(observedSeconds/seconds*100));
 // Partial analysis skips gaps rather than inventing continuity. Require meaningful coverage.
 if(observedSeconds<30||observedSeconds<seconds*.5||observedMetres<100){result.events=[];result.reasons=[...new Set([...result.reasons,'analysis_coverage_low'])];return result;}
 // Blend event rates per km and per minute; trip length alone never incurs a penalty.
 const score=(type:RideEvent['type'])=>{const severity=result.events.filter(e=>e.type===type).reduce((n,e)=>n+e.intensity,0);return Math.round(Math.max(0,100-10*(severity/Math.max(.1,observedMetres/1000)+severity/Math.max(.5,observedSeconds/60))/2));};
 result.brakingScore=score('braking');result.corneringScore=score('cornering');result.score=Math.round((result.brakingScore+result.corneringScore)/2);result.scoreReady=true;
 result.events=locateEvents(result.events,gps);
 result.scoringStatus=config.calibrated?'calibrated':'experimental';result.counts={braking:result.events.filter(e=>e.type==='braking').length,cornering:result.events.filter(e=>e.type==='cornering').length};return result;
}
