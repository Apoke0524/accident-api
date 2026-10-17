(function(root){
 const defaults=Object.freeze({minimumSeconds:30,minimumMotionHz:20,minimumValidRatio:.8,maximumMotionGapMs:500,maximumGpsGapMs:3000,maximumGpsAccuracyM:50});
 const vector=(v,keys)=>v&&keys.every(k=>typeof v[k]==='number'&&Number.isFinite(v[k]));
 function create(overrides={}){
  const config={...defaults,...overrides};
  for(const value of Object.values(config))if(!Number.isFinite(value)||value<=0)throw Error('invalid_quality_config');
  if(config.minimumValidRatio>1)throw Error('invalid_quality_config');
  let start=null,end=null,motion=0,validMotion=0,gps=0,validGps=0,lastMotion=null,lastGps=null,firstValidGps=null,lastValidGps=null,firstValidMotion=null,lastValidMotion=null,maxMotionGap=0,maxGpsGap=0,hidden=false,outOfOrder=0;
  let recentMotion=[],liveSince=null;
  function motionSample(sample,time){
   if(!Number.isFinite(time)||time<0||lastMotion!==null&&time<lastMotion){outOfOrder++;return;}
   // Browser callbacks can share Date.now()'s millisecond; that is not clock reversal.
   if(time===lastMotion)return;
   if(start===null)start=time;end=time;motion++;
   if(liveSince===null)liveSince=time;
   const usable=vector(sample?.acceleration,['x','y','z'])&&vector(sample?.rotationRate,['alpha','beta','gamma']);
   const bucket=Math.floor(time/40),previous=recentMotion.at(-1);
   if(previous&&previous.bucket===bucket){previous.valid=previous.valid||usable;previous.at=time;}
   else recentMotion.push({bucket,at:time,valid:usable});
   recentMotion=recentMotion.filter(p=>p.at>=time-2000).slice(-128);
   if(lastMotion!==null)maxMotionGap=Math.max(maxMotionGap,time-lastMotion);lastMotion=time;
   // Linear acceleration and rotation rate must both exist. Gravity alone isn't braking data.
   if(vector(sample?.acceleration,['x','y','z'])&&vector(sample?.rotationRate,['alpha','beta','gamma'])){
    validMotion++;if(firstValidMotion===null)firstValidMotion=time;
    if(lastValidMotion!==null)maxMotionGap=Math.max(maxMotionGap,time-lastValidMotion);lastValidMotion=time;
   }
  }
  function gpsSample(sample,time){
   if(!Number.isFinite(time)||time<0||lastGps!==null&&time<lastGps){outOfOrder++;return;}
   if(time===lastGps)return;
   if(liveSince===null)liveSince=time;
   gps++;if(lastGps!==null)maxGpsGap=Math.max(maxGpsGap,time-lastGps);lastGps=time;
   const c=sample?.coords;
   if(c&&typeof c.accuracy==='number'&&Number.isFinite(c.accuracy)&&c.accuracy>=0&&c.accuracy<=config.maximumGpsAccuracyM&&
    typeof c.latitude==='number'&&Number.isFinite(c.latitude)&&Math.abs(c.latitude)<=90&&
    typeof c.longitude==='number'&&Number.isFinite(c.longitude)&&Math.abs(c.longitude)<=180&&
    typeof sample.timestamp==='number'&&Number.isFinite(sample.timestamp)&&Number.isFinite(sample.receivedAt)&&
    sample.receivedAt>=sample.timestamp&&sample.receivedAt-sample.timestamp<=config.maximumGpsGapMs){
    validGps++;if(firstValidGps===null)firstValidGps=time;
    if(lastValidGps!==null)maxGpsGap=Math.max(maxGpsGap,time-lastValidGps);lastValidGps=time;
   }
  }
  function visibility(state,now=lastMotion??lastGps){if(state!=='visible')hidden=true;else{recentMotion=[];liveSince=now;}}
  function currentStatus(now){
   // A recovered stream must not inherit an earlier trip-wide gap or background flag.
   if(liveSince===null||now-liveSince<2000)return 'initializing';
   if(lastValidGps===null||now-lastValidGps>config.maximumGpsGapMs)return 'gps_unavailable';
   const samples=recentMotion.filter(p=>p.at>=now-2000),span=samples.length>1?samples.at(-1).at-samples[0].at:0;
   const valid=samples.filter(p=>p.valid),tail=valid.at(-1);
   let gap=tail?now-tail.at:Infinity;for(let i=1;i<valid.length;i++)gap=Math.max(gap,valid[i].at-valid[i-1].at);
   return span>=1000&&samples.length>1&&(samples.length-1)*1000/span>=config.minimumMotionHz&&valid.length/samples.length>=config.minimumValidRatio&&gap<=config.maximumMotionGapMs?'ready':'motion_unavailable';
  }
  function summary(now=end){
   const seconds=start===null||end===null?0:(end-start)/1000,hz=seconds>0?(motion-1)/seconds:0,ratio=motion?validMotion/motion:0;
   const reasons=[];
   if(seconds<config.minimumSeconds)reasons.push('observation_too_short');
   if(hz<config.minimumMotionHz)reasons.push('motion_rate_low');
   if(ratio<config.minimumValidRatio)reasons.push('motion_fields_missing');
   const motionGap=Math.max(maxMotionGap,firstValidMotion!==null&&start!==null?firstValidMotion-start:0,lastValidMotion!==null&&now!==null?now-lastValidMotion:0);
   const gpsGap=Math.max(maxGpsGap,firstValidGps!==null&&start!==null?Math.max(0,firstValidGps-start):0,lastValidGps!==null&&now!==null?now-lastValidGps:0);
   if(motionGap>config.maximumMotionGapMs)reasons.push('motion_gap');
   if(gps<2||validGps/gps<config.minimumValidRatio)reasons.push('gps_insufficient');
   if(gpsGap>config.maximumGpsGapMs||lastValidGps===null)reasons.push('gps_gap');
   if(hidden)reasons.push('background_interruption');
   if(outOfOrder)reasons.push('non_monotonic_samples');
   return {schemaVersion:1,configStatus:'provisional-not-calibrated',config,observedSeconds:seconds,motionSamples:motion,validMotionSamples:validMotion,motionHz:hz,validMotionRatio:ratio,gpsSamples:gps,validGpsSamples:validGps,maxMotionGapMs:motionGap,maxGpsGapMs:gpsGap,backgroundInterrupted:hidden,reasons,
    candidateForCalibration:reasons.length===0,scoreReady:false,score:null,
    note:'僅確認可用資料；未校準手機架方向、急煞或過彎門檻，不產生騎乘分數。'};
  }
  return {motionSample,gpsSample,visibility,summary,currentStatus};
 }
 const api={create,defaults};if(typeof module==='object'&&module.exports)module.exports=api;else root.SensorQualityProbe=api;
})(typeof window==='object'?window:globalThis);
