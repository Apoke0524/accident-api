(function(root){
 'use strict';
 const el=id=>document.getElementById(id),owner=()=>root.currentAccount?.id;
 let selected=null,revision=0,eventLayer=null,currentReport=null,mapTrip=null;
 const names={observation_too_short:'有效觀測未滿 30 秒',motion_rate_low:'動作資料不足',motion_gap:'動作資料有中斷',gps_gap:'定位資料有缺口',gps_insufficient:'定位品質不足',background_interruption:'曾切換背景或鎖屏',non_monotonic_samples:'資料時間順序異常',distance_too_short:'有效距離未滿 100 公尺',calibration_pending:'手機架方向與事件門檻待實測校準',raw_expired:'原始資料已到期',analysis_capacity:'行程較長，暫保留軌跡與基本摘要，完整事件分析待開放'};
 const errors={coach_data_insufficient:'這趟資料尚未達評分條件，保留基本報告，不會呼叫 AI。',coach_not_configured:'AI 教練尚未開放；基本報告仍可查看。',coach_quota_exceeded:'試用額度暫時用完，基本報告仍可查看。',coach_in_progress:'這份報告正在生成，稍後重新開啟即可。',ride_not_finished:'行程尚未結束，請先結束導航並等待保存。',sign_in_required:'登入已失效，請重新登入。'};
 async function api(id,action,body){const response=await fetch(API_BASE_URL+'/api/rides/'+id+(action?'/'+action:''),{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(30000)});const data=await response.json();if(!response.ok)throw Error(errors[data.error]||'暫時無法取得報告，請稍後重試。');return data;}
 function node(tag,text){const n=document.createElement(tag);n.textContent=text;return n;}
 const number=(v,digits=1)=>Number.isFinite(v)?v.toFixed(digits):'尚未記錄';
 function eventName(event){return event.type==='braking'?'急煞':'過彎動作';}
 function eventDetails(event){
  const details=node('div',''),m=event.measurements;
  details.append(node('strong',eventName(event)+' · '+new Date(event.at).toLocaleTimeString('zh-TW')),node('p',event.detail),node('p','觀測強度：'+number(event.intensity)+' × 判定門檻（上限 3×）'));
  if(m){details.append(node('p','當時 GPS 速度：'+number(m.speedKmh)+' km/h · 已持續 '+number(m.durationMs/1000)+' 秒'));
   if(Number.isFinite(m.decelerationMps2))details.append(node('p','GPS 減速度：'+number(m.decelerationMps2,2)+' m/s²'));
   if(Number.isFinite(m.rotationDegS))details.append(node('p','手機旋轉速率：'+number(m.rotationDegS)+' °/s（不是車身傾角）'));}
  if(event.type==='cornering')details.append(node('small','彎道速度過快尚未判定。'));
  return details;
 }
 function clearMap(){eventLayer?.remove();eventLayer=null;mapTrip=null;el('rideMapReview').hidden=true;}
 async function eventMap(eventIndex=null){
  const id=selected,report=currentReport,who=owner(),v=revision;if(!id||!report)return;
  el('rideReportMap').disabled=true;el('rideReportMessage').textContent='正在讀取軌跡與事件…';
  try{
   const trip=mapTrip?.id===id?mapTrip.trip:await api(id,'');
   if(v!==revision||who!==owner()||id!==selected)return;
   mapTrip={id,trip};eventLayer?.remove();root.RideCapture?.clearTrack?.();
   const layers=[],segments=[];let part=[],previous=null;
   for(const chunk of trip.chunks||[])for(const p of chunk.payload.gps){if(p[6]||previous!==null&&p[0]-previous>5000){if(part.length)segments.push(part);part=[];}part.push([p[1],p[2]]);previous=p[0];}if(part.length)segments.push(part);
   if(segments.length)layers.push(L.polyline(segments,{color:'#1764c0',weight:4}));
   const markers=report.analysis.events.map((event,index)=>L.circleMarker([event.latitude,event.longitude],{radius:index===eventIndex?10:7,color:event.type==='braking'?'#bd5b22':'#7656b7',weight:2,fillOpacity:.8}).bindPopup(eventDetails(event)));
   layers.push(...markers);
   if(!layers.length){el('rideReportMessage').textContent=trip.raw_available?'這趟尚無可用軌跡或事件。':'原始軌跡已到期，沒有可顯示的事件。';return;}
   eventLayer=L.layerGroup(layers).addTo(map);root.isFollowMode=false;
   if(eventIndex!==null){const event=report.analysis.events[eventIndex];map.setView([event.latitude,event.longitude],17);markers[eventIndex].openPopup();}
   else {const positions=segments.flat().concat(report.analysis.events.map(e=>[e.latitude,e.longitude]));map.fitBounds(L.latLngBounds(positions),{padding:[55,100],maxZoom:17});}
   el('rideMapCaption').textContent=(trip.raw_available?'軌跡與事件':'軌跡已到期 · 保留事件')+' · 急煞 '+(report.analysis.counts.braking??'尚未判定')+'／過彎 '+(report.analysis.counts.cornering??'尚未判定');
   el('rideMapReview').hidden=false;el('rideReportMessage').textContent='';el('rideReportDialog').close();
  }catch(error){if(v===revision)el('rideReportMessage').textContent=error.message;}
  finally{if(v===revision)el('rideReportMap').disabled=false;}
 }
 function paint(report){const a=report.analysis,coach=report.coach;
  currentReport=report;
  el('rideReportScore').textContent=a.scoreReady?String(a.score):'—';el('rideReportScoreNote').textContent=a.scoreReady?'騎乘表現分數':'資料不足／待校準';
  el('rideReportMetrics').replaceChildren();for(const [title,value] of [['有效距離',a.distanceKm.toFixed(2)+' 公里'],['記錄時間',(a.durationSeconds/60).toFixed(1)+' 分'],['急煞',a.counts.braking===null?'尚未判定':a.counts.braking+' 次'],['過彎動作',a.counts.cornering===null?'尚未判定':a.counts.cornering+' 次']]){const item=document.createElement('div');item.append(node('span',title),node('strong',value));el('rideReportMetrics').append(item);}
  el('rideReportQuality').textContent=a.reasons.map(r=>names[r]||'資料不足').join('；')||'依有效資料計算；分數不代表事故機率。';
  el('rideReportSubscores').replaceChildren();for(const [title,value]of [['急煞子分數',a.brakingScore],['過彎子分數',a.corneringScore]]){const item=node('div','');item.append(node('span',title),node('strong',a.scoreReady&&Number.isFinite(value)?value+' / 100':'尚未判定'));el('rideReportSubscores').append(item);}
  el('rideReportEvents').replaceChildren();a.events.forEach((event,index)=>{const details=node('details',''),summary=node('summary',eventName(event)+' · '+new Date(event.at).toLocaleTimeString('zh-TW'));details.className='ride-event';details.append(summary,eventDetails(event));const button=node('button','在地圖查看這次事件');button.type='button';button.className='ride-secondary';button.onclick=()=>void eventMap(index);details.append(button);el('rideReportEvents').append(details);});
  if(!a.events.length)el('rideReportEvents').append(node('p',a.scoreReady?'未觀測到事件；不等於安全保證。':'資料不足／待校準，尚未判定事件。'));
  el('rideReportTips').replaceChildren();if(coach?.tips)for(const tip of coach.tips)el('rideReportTips').append(node('li',tip.text));
  const ready=report.coach_status==='ready';el('rideReportConsentWrap').hidden=!a.scoreReady||ready;el('rideReportConsent').checked=false;
  el('rideReportGenerate').disabled=!a.scoreReady||ready;el('rideReportGenerate').textContent=ready?'報告已生成':!a.scoreReady?'待資料達標後生成 AI 建議':'一鍵生成 AI 教練報告';
  el('rideReportMessage').textContent=ready?'同一份報告已保存，再次查看不會消耗 AI 額度。':'';
 }
 async function show(id){root.closeAccount?.();clearMap();currentReport=null;const who=owner(),v=++revision;selected=id;el('rideReportDialog').showModal();el('rideReportBody').hidden=true;el('rideReportMessage').textContent='正在整理你的騎乘…';try{const report=await api(id,'report');if(v!==revision||who!==owner())return;paint(report);el('rideReportBody').hidden=false;}catch(error){if(v===revision)el('rideReportMessage').textContent=error.message;}}
 el('rideReportGenerate').onclick=async()=>{if(!selected)return;if(!el('rideReportConsent').checked){el('rideReportMessage').textContent='請先確認匿名摘要的 AI 使用方式。';el('rideReportConsent').focus();return;}const id=selected,who=owner(),v=revision;el('rideReportGenerate').disabled=true;el('rideReportMessage').textContent='正在生成教練建議…';try{const report=await api(id,'coach',{consent:true});if(v!==revision||who!==owner())return;paint(report);}catch(error){if(v===revision){el('rideReportMessage').textContent=error.message;el('rideReportGenerate').disabled=false;}}};
 el('rideReportMap').onclick=()=>void eventMap();
 el('rideMapReturn').onclick=()=>{if(selected&&currentReport){el('rideMapReview').hidden=true;el('rideReportDialog').showModal();}};
 el('rideMapClose').onclick=()=>{revision++;selected=null;currentReport=null;clearMap();};
 el('rideReportClose').onclick=()=>{revision++;selected=null;currentReport=null;clearMap();el('rideReportDialog').close();};
 el('rideReportDialog').addEventListener('cancel',()=>{revision++;selected=null;currentReport=null;clearMap();});
 root.RideReport={show,reset(){revision++;selected=null;currentReport=null;clearMap();el('rideReportDialog').close();}};
})(window);
