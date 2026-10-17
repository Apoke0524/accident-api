(function(root){
 'use strict';
 // Provisional collection limits, NOT braking/cornering or safety thresholds.
 const config=Object.freeze({gpsAccuracyM:50,gpsFreshMs:3000,gapMs:5000,maxSpeedMps:60,motionIntervalMs:40,chunkMs:30000,maxDurationMs:4*3600000});
 const finite=v=>typeof v==='number'&&Number.isFinite(v);
 function distance(a,b){const rad=Math.PI/180,x=(b.lat-a.lat)*rad,y=(b.lng-a.lng)*rad;return 6371000*2*Math.asin(Math.min(1,Math.sqrt(Math.sin(x/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(y/2)**2)));}
 function create({startedAt,destination,quality}){
  let gps=[],motion=[],gaps=[],roads=[],last=null,lastMotion=null,segment=true,visible=true,movingCount=0,movingAt=null,arrivalSince=null,rejectedGps=0,finished=false,chunkAt=startedAt;
  function gap(reason,time){segment=true;movingCount=0;arrivalSince=null;if(gaps.length<20)gaps.push({at:time,reason});}
  function position(pos,now,context=null){
   if(finished||!visible)return {accepted:false};
   const c=pos?.coords,t=pos?.timestamp;
   if(!c||!finite(t)||t>now||now-t>config.gpsFreshMs||t<startedAt||!finite(c.accuracy)||c.accuracy<0||c.accuracy>config.gpsAccuracyM||!finite(c.latitude)||Math.abs(c.latitude)>90||!finite(c.longitude)||Math.abs(c.longitude)>180||last&&t<=last.t){quality.gpsSample({},now);rejectedGps++;gap('gps_invalid',now);return {accepted:false};}
   const p={t,lat:c.latitude,lng:c.longitude},dt=last?(t-last.t)/1000:0;
   if(last&&dt<=config.gapMs/1000&&distance(last,p)>config.maxSpeedMps*dt+last.accuracy+c.accuracy){quality.gpsSample({},now);rejectedGps++;gap('gps_jump',now);return {accepted:false};}
   quality.gpsSample({...pos,receivedAt:now},now);
   if(last&&t-last.t>config.gapMs)gap('gps_gap',now);
   const speed=finite(c.speed)&&c.speed>=0&&c.speed<=config.maxSpeedMps?c.speed:null;
   const heading=finite(c.heading)&&c.heading>=0&&c.heading<360?c.heading:null;
   gps.push([t,p.lat,p.lng,c.accuracy,speed,heading,segment]);segment=false;last={...p,accuracy:c.accuracy};
   const clean=value=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=100&&!/[<>\x00-\x1f]|https?:\/\//i.test(value);
   if(context?.at===t&&clean(context.road)&&roads.length<120){const entry={at:t,road:context.road.trim()};
    if(clean(context.crossRoad)&&Array.isArray(context.junction)&&context.junction.length===2&&context.junction.every(finite)&&distance(p,{lat:context.junction[1],lng:context.junction[0]})<=80){entry.crossRoad=context.crossRoad.trim();entry.junction=context.junction.slice();}
    roads.push(entry);
   }
   movingCount=speed!==null&&speed>=1.4?movingCount+1:0;
   if(movingCount>=3&&movingAt===null)movingAt=t;
   if(movingAt!==null&&speed!==null&&speed<=.8&&distance(p,destination)<=40){if(arrivalSince===null)arrivalSince=t;}else arrivalSince=null;
   return {accepted:true,arrived:arrivalSince!==null&&t-arrivalSince>=30000,moving:movingAt!==null};
  }
  function sample(event,now){
   if(finished||!visible)return;
   quality.motionSample(event,now);
   const a=event?.acceleration,r=event?.rotationRate;
   if(!a||!r||![a.x,a.y,a.z,r.alpha,r.beta,r.gamma].every(finite))return;
   if(now<startedAt||lastMotion!==null&&Math.floor((now-startedAt)/config.motionIntervalMs)<=Math.floor((lastMotion-startedAt)/config.motionIntervalMs))return;
   if(![a.x,a.y,a.z].every(v=>Math.abs(v)<=200)||![r.alpha,r.beta,r.gamma].every(v=>Math.abs(v)<=2000))return;
   lastMotion=now;motion.push([now,...[a.x,a.y,a.z,r.alpha,r.beta,r.gamma].map(v=>Math.round(v*1000)/1000)]);
  }
  function visibility(state,now){visible=state==='visible';quality.visibility(state,now);gap(visible?'foreground_resume':'background_interruption',now);}
  function drain(now,force=false){if(!force&&now-chunkAt<config.chunkMs&&motion.length<800&&gps.length<120)return null;chunkAt=now;if(!gps.length&&!motion.length&&!gaps.length)return null;const value={gps,motion,gaps,...(roads.length?{roads}: {})};gps=[];motion=[];gaps=[];roads=[];return value;}
  function finish(now){finished=true;return summary(now);}
  function summary(now){return {...quality.summary(now),movingAt,rejectedGps,score:null,scoreReady:false};}
  return {position,sample,visibility,drain,finish,summary,currentStatus:now=>quality.currentStatus(now)};
 }
 const api={create,config,distance};if(typeof module==='object'&&module.exports)module.exports=api;else root.RideRecorder=api;
})(typeof window==='object'?window:globalThis);
