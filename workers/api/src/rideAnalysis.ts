// Collection quality is separate from calibrated behavioural scoring.
// These experimental thresholds must remain gated until mounted-phone validation.
export interface AnalysisConfig {version:string;calibrated:boolean;brakeMps2:number;cornerDegS:number;minimumSpeedMps:number;holdMs:number;cooldownMs:number}
export const analysisConfig:Readonly<AnalysisConfig> = Object.freeze({version:'experimental-1',calibrated:false,brakeMps2:3,cornerDegS:35,minimumSpeedMps:3,holdMs:400,cooldownMs:3000});
export interface RideEvent {type:'braking'|'cornering';at:number;latitude:number;longitude:number;intensity:number;detail:string;measurements?:{speedKmh:number;durationMs:number;decelerationMps2?:number;rotationDegS?:number}}
export interface Analysis {version:string;durationSeconds:number;distanceKm:number;gpsSamples:number;motionSamples:number;reasons:string[];scoreReady:boolean;score:number|null;brakingScore:number|null;corneringScore:number|null;events:RideEvent[];counts:{braking:number|null;cornering:number|null};}
const distance=(a:number[],b:number[])=>{const r=Math.PI/180,x=(b[1]-a[1])*r,y=(b[2]-a[2])*r;return 6371000*2*Math.asin(Math.min(1,Math.sqrt(Math.sin(x/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin(y/2)**2)));};
export function analyseRide(chunks:{gps:number[][];motion:number[][];gaps:{at:number;reason:string}[]}[],startedAt:number,endedAt:number,permission:string,config:AnalysisConfig={...analysisConfig}) : Analysis {
 const gps=chunks.flatMap(c=>c.gps),motion=chunks.flatMap(c=>c.motion),gaps=chunks.flatMap(c=>c.gaps);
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
 if(!config.calibrated)reasons.push('calibration_pending');
 const result:Analysis={version:config.version,durationSeconds:Math.round(seconds),distanceKm:Math.round(metres)/1000,gpsSamples:gps.length,motionSamples:motion.length,reasons:[...new Set(reasons)],scoreReady:false,score:null,brakingScore:null,corneringScore:null,events:[],counts:{braking:null,cornering:null}};
 if(result.reasons.length)return result;
 // Sustained GPS deceleration corroborated by linear motion avoids treating noise as braking.
 let brakeStart:number|null=null,cornerStart:number|null=null,lastBrake=-Infinity,lastCorner=-Infinity,j=0,brakeRecorded=false,cornerRecorded=false;
 for(let i=1;i<gps.length;i++){
  const a=gps[i-1],b=gps[i],dt=(b[0]-a[0])/1000;
  while(j<motion.length&&motion[j][0]<a[0])j++;
  const window:number[][]=[];for(let k=j;k<motion.length&&motion[k][0]<=b[0];k++)window.push(motion[k]);
  const acceleration=window.length?window.reduce((n,p)=>n+Math.hypot(p[1],p[2],p[3]),0)/window.length:0;
  // Rotation magnitude is mount-axis independent; it cannot diagnose speed limits or road curvature.
  const rotation=window.length?window.reduce((n,p)=>n+Math.hypot(p[4],p[5],p[6]),0)/window.length:0;
  const speedKnown=typeof a[4]==='number'&&typeof b[4]==='number';
  const braking=speedKnown&&a[4]>=config.minimumSpeedMps&&dt>0&&(a[4]-b[4])/dt>=config.brakeMps2&&acceleration>=config.brakeMps2*.7;
  const corner=speedKnown&&b[4]>=config.minimumSpeedMps&&rotation>=config.cornerDegS;
  brakeStart=braking?(brakeStart??a[0]):null;cornerStart=corner?(cornerStart??a[0]):null;
  if(!braking)brakeRecorded=false;if(!corner)cornerRecorded=false;
  if(!brakeRecorded&&brakeStart!==null&&b[0]-brakeStart>=config.holdMs&&b[0]-lastBrake>=config.cooldownMs){brakeRecorded=true;lastBrake=b[0];result.events.push({type:'braking',at:b[0],latitude:b[1],longitude:b[2],intensity:Math.min(3,(a[4]-b[4])/dt/config.brakeMps2),detail:'持續減速，動作資料相符',measurements:{speedKmh:Math.round(b[4]*36)/10,durationMs:b[0]-brakeStart,decelerationMps2:Math.round((a[4]-b[4])/dt*100)/100}});}
  if(!cornerRecorded&&cornerStart!==null&&b[0]-cornerStart>=config.holdMs&&b[0]-lastCorner>=config.cooldownMs){cornerRecorded=true;lastCorner=b[0];result.events.push({type:'cornering',at:b[0],latitude:b[1],longitude:b[2],intensity:Math.min(3,rotation/config.cornerDegS),detail:'轉向／傾斜動作較急',measurements:{speedKmh:Math.round(b[4]*36)/10,durationMs:b[0]-cornerStart,rotationDegS:Math.round(rotation*10)/10}});}
 }
 // Blend event rates per km and per minute; trip length alone never incurs a penalty.
 const score=(type:RideEvent['type'])=>{const severity=result.events.filter(e=>e.type===type).reduce((n,e)=>n+e.intensity,0);return Math.round(Math.max(0,100-10*(severity/Math.max(.1,result.distanceKm)+severity/Math.max(.5,seconds/60))/2));};
 result.brakingScore=score('braking');result.corneringScore=score('cornering');result.score=Math.round((result.brakingScore+result.corneringScore)/2);result.scoreReady=true;
 result.counts={braking:result.events.filter(e=>e.type==='braking').length,cornering:result.events.filter(e=>e.type==='cornering').length};return result;
}
