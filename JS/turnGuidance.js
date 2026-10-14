(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.TurnGuidance=api;})(typeof window==='undefined'?globalThis:window,function(){
 'use strict';
 const R=6371000,rad=Math.PI/180;
 function distance(a,b){const x=(b[0]-a[0])*rad*Math.cos((a[1]+b[1])*rad/2),y=(b[1]-a[1])*rad;return Math.hypot(x,y)*R;}
 const turns={left:'左轉',right:'右轉','slight left':'向左前方行駛','slight right':'向右前方行駛','sharp left':'向左急轉','sharp right':'向右急轉',uturn:'迴轉',straight:'直行'};
 function instruction(s,language='zh'){
  if(language==='en'){
   const road=s.road&&/^[\x20-\x7e]+$/.test(s.road)?' onto '+s.road:'';
   const turn={left:'Turn left',right:'Turn right','slight left':'Bear left','slight right':'Bear right','sharp left':'Make a sharp left','sharp right':'Make a sharp right',uturn:'Make a U-turn',straight:'Continue straight'}[s.modifier]||'Continue';
   if(s.type==='arrive')return 'You have arrived. Stop in a safe place';
   if(s.type==='depart')return 'Start riding'+road;
   if(['roundabout','rotary','roundabout turn'].includes(s.type))return s.exit?'Enter the roundabout and take exit '+s.exit:'Enter the roundabout and follow road signs';
   if(['exit roundabout','exit rotary'].includes(s.type))return 'Exit the roundabout'+road;
   if(s.type==='merge')return 'Merge '+(s.modifier==='left'?'left':s.modifier==='right'?'right':'onto the road')+road;
   if(s.type==='fork')return (s.modifier.includes('left')?'Keep left':s.modifier.includes('right')?'Keep right':'Continue straight')+' at the fork'+road;
   if(['off ramp','on ramp'].includes(s.type))return turn+(s.type==='off ramp'?', leave the ramp':', enter the ramp')+road;
   return turn+road;
  }
  const road=s.road?'，沿'+s.road+'行駛':'',turn=turns[s.modifier];
  if(s.type==='arrive')return '抵達目的地，請在安全處停車';
  if(s.type==='depart')return '開始行駛'+road;
  if(['roundabout','rotary','roundabout turn'].includes(s.type))return s.exit?'進入圓環，從第 '+s.exit+' 個出口駛出':'進入圓環，依道路指示行駛';
  if(['exit roundabout','exit rotary'].includes(s.type))return '駛出圓環'+road;
  if(s.type==='merge')return (s.modifier==='left'?'向左':s.modifier==='right'?'向右':'')+'匯入道路'+road;
  if(s.type==='fork')return (s.modifier.includes('left')?'靠左':s.modifier.includes('right')?'靠右':'直行')+'通過分岔'+road;
  if(['off ramp','on ramp'].includes(s.type))return (turn||'沿道路前進')+(s.type==='off ramp'?'，離開匝道':'，進入匝道')+road;
  if(['turn','end of road','continue','new name'].includes(s.type))return (turn||'繼續前進')+road;
  return '依道路指示前進'+road;
 }
 const metres=(v,language='zh')=>v>=1000?(v/1000).toFixed(1)+(language==='en'?' kilometres':' 公里'):Math.max(0,Math.round(v/10)*10)+(language==='en'?' metres':' 公尺');
 function create(route,options={}){
  const coords=route.coordinates,steps=route.steps||[],cumulative=[0];
  for(let i=1;i<coords.length;i++)cumulative.push(cumulative[i-1]+distance(coords[i-1],coords[i]));
  const available=route.directionsAvailable===true&&steps.length>=2&&steps.every((s,i)=>Number.isInteger(s.shapeIndex)&&s.shapeIndex>=0&&s.shapeIndex<coords.length&&(!i||s.shapeIndex>=steps[i-1].shapeIndex));
  let progress=0,lastTime=null,lastFix=null,lastObserved=null,index=1,started=false,token=0;
  const spoken=new Set(),retryAfter=new Map();
  let speechLanguage=null;
  const unavailable={available:false,text:'這條路線沒有路口資料，請依地圖與道路標誌行駛',distance:'',speech:null};
  const junctionTypes=['fork','merge','on ramp','off ramp','roundabout','rotary','roundabout turn','exit roundabout','exit rotary'];
  const decisions=available?steps.filter(s=>junctionTypes.includes(s.type)||['turn','end of road'].includes(s.type)&&s.modifier!=='straight'||['continue','new name'].includes(s.type)&&s.modifier&&s.modifier!=='straight').map(s=>({at:cumulative[s.shapeIndex],complex:junctionTypes.includes(s.type)||/sharp|uturn/.test(s.modifier)})):[];
  function camera(){
   const nearby=decisions.filter(s=>s.at>=progress-30&&s.at<=progress+240);
   const special=nearby.some(s=>s.complex&&s.at<=progress+200);
   const dense=nearby.some((s,i)=>s.at<=progress+200&&nearby[i+1]&&nearby[i+1].at-s.at>=15&&nearby[i+1].at-s.at<=180);
   return {zoom:special||dense?18:17,complex:special||dense,reason:special?'complex_junction':dense?'consecutive_turns':'simple_route'};
  }
  function roadContext(at){
   const clean=value=>typeof value==='string'&&value.trim().length<=100&&!/[<>\x00-\x1f]|https?:\/\//i.test(value)?value.trim():'';
   let current=steps[0];for(const s of steps){if(cumulative[s.shapeIndex]>progress)break;if(s.type!=='arrive')current=s;}
   const road=clean(current?.road);if(!road)return null;
   // Only a validated turn between distinct named roads is called a junction.
   // Ramps, bridges, forks and distant upcoming instructions remain road labels.
   for(let i=Math.max(1,index-1);i<=Math.min(steps.length-1,index);i++){
    const from=clean(steps[i-1].road),to=clean(steps[i].road),step=steps[i];
    if(from&&to&&from!==to&&['turn','end of road'].includes(step.type)&&step.modifier!=='uturn'&&Math.abs(cumulative[step.shapeIndex]-progress)<=45){
     return {at,road:from,crossRoad:to,junction:coords[step.shapeIndex].slice()};
    }
   }
   return {at,road};
  }
  function health(now=Date.now()){
   if(lastObserved&&now-lastObserved<=5000)return null;
   const language=options.language?.()==='en'?'en':'zh';
   return {available,text:language==='en'?'Location signal is unstable. Turn guidance paused':'定位訊號不穩，暫停轉向提醒',distance:'',speech:null,reliable:false};
  }
  function update(position,now=Date.now()){
   const language=options.language?.()==='en'?'en':'zh';
   if(!available)return {...unavailable,text:language==='en'?'Turn-by-turn data is unavailable. Follow the map and road signs':'這條路線沒有路口資料，請依地圖與道路標誌行駛'};
   const c=position?.coords,t=position?.timestamp;
   if(!c||!Number.isFinite(t)||now-t>5000||t>now+1000||t<= (lastTime??-Infinity)||!Number.isFinite(c.accuracy)||c.accuracy<0||c.accuracy>35||!Number.isFinite(c.latitude)||Math.abs(c.latitude)>90||!Number.isFinite(c.longitude)||Math.abs(c.longitude)>180||Number.isFinite(c.speed)&&c.speed>60){lastFix=null;lastObserved=null;return health(now);}
   const elapsed=lastTime===null?0:(t-lastTime)/1000,speed=Number.isFinite(c.speed)&&c.speed>=0?c.speed:null,p=[c.longitude,c.latitude];
   // Search only plausible forward progress after the first fix. This prevents
   // snapping to a future crossing on a loop or to the end of a hairpin.
   const advance=started?Math.min(400,Math.max(35,(speed??15)*Math.min(elapsed,5)*1.6+c.accuracy*2)):150;
   let best=null;
   for(let i=0;i<coords.length-1;i++){
    if(cumulative[i+1]<progress-25||cumulative[i]>progress+advance)continue;
    const origin=coords[i],cos=Math.cos(origin[1]*rad),x=(coords[i+1][0]-origin[0])*cos*rad*R,y=(coords[i+1][1]-origin[1])*rad*R;
    const px=(p[0]-origin[0])*cos*rad*R,py=(p[1]-origin[1])*rad*R,q=Math.max(0,Math.min(1,(px*x+py*y)/(x*x+y*y||1))),at=cumulative[i]+q*(cumulative[i+1]-cumulative[i]);
    if(at>progress+advance)continue;
    const error=Math.hypot(px-q*x,py-q*y),cost=error+Math.max(0,at-progress)*.015;
    if(!best||cost<best.cost)best={at,error,cost};
   }
   lastTime=t;lastObserved=now;token++;
   if(!started&&(!best||best.error>35)&&distance(p,coords[0])<120)return {available,reliable:false,text:'請依地圖前往路線起點，再開始路口引導',distance:metres(distance(p,coords[0])),speech:null};
   if(!best||best.error>Math.max(35,c.accuracy*1.5)){lastFix=null;return {available,reliable:false,offRoute:true,text:'已偏離路線，等待重新規劃',distance:'',speech:null};}
   lastFix=now;started=true;
   // A stopped fix cannot advance the manoeuvre due to GPS drift.
   if(speed===null||speed>=1.4)progress=Math.max(progress,best.at);
   while(index<steps.length-1&&progress>cumulative[steps[index].shapeIndex]+12)index++;
   const step=steps[index],remaining=Math.max(0,cumulative[step.shapeIndex]-progress),total=cumulative.at(-1),left=Math.max(0,total-progress);
   let speech=null,phase=remaining<=Math.max(22,(speed??0)*2)?'near':remaining<=Math.max(60,Math.min(250,(speed??0)*12))?'advance':null;
   if(language!==speechLanguage){speechLanguage=language;spoken.clear();retryAfter.clear();}
   if(speed!==null&&speed>=1.4&&phase&&!spoken.has(index+':'+phase)&&now>=(retryAfter.get(index+':'+phase)||0)){
    spoken.add(index+':'+phase);if(phase==='near')spoken.add(index+':advance');
    const spokenInstruction=language==='en'?instruction(step,language).replace(/^Turn\b/,'turn'):instruction(step,language);
    speech={key:index+':'+phase,text:(phase==='advance'?(language==='en'?'In '+metres(remaining,'en')+', ':'前方 '+metres(remaining)+'，'):(language==='en'?'Now, ':'現在，'))+spokenInstruction,token,index};
   }
   return {available,reliable:true,index,step,camera:camera(),roadContext:roadContext(t),text:instruction(step,language),distance:metres(remaining,language),remainingMetres:left,remainingSeconds:route.duration*(total?left/total:0),speech,arrived:index===steps.length-1&&left<25};
  }
  function speechFailed(speech,now=Date.now()){if(!speech||speech.index!==index)return;spoken.delete(speech.key);retryAfter.set(speech.key,now+1500);}
  return {update,health,speechFailed,steps:available?steps:[],available,isRelevant(key){return !!lastFix&&Date.now()-lastFix<5000&&key.index===index;},canArrive(){return available?index===steps.length-1&&cumulative.at(-1)-progress<25:false;}};
 }
 return {create,instruction,metres,distance};
});
