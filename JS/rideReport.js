(function(root){
 'use strict';
 const el=id=>document.getElementById(id),owner=()=>root.currentAccount?.id;
 let selected=null,revision=0,eventLayer=null,currentReport=null,mapTrip=null,exportBusy=false,exportRequest=null;
 const exportErrors={report_email_unverified:'請先在個人檔案確認 Email，才能寄送報告。',auth_mail_quota:'本月共用寄信額度已達 1,500 封，仍可下載 PDF。',report_mail_rate_limit:'同一趟每 10 分鐘最多寄一次，每個帳戶每小時最多 5 次。請先查看信箱。',auth_mail_unavailable:'寄送狀態無法確認，請先查看信箱再重試；仍可下載 PDF。',auth_mail_not_configured:'寄信服務暫時不可用，仍可下載 PDF。',report_export_unavailable:'PDF 暫時無法匯出，請稍後重試。',report_export_rate_limit:'匯出過於頻繁，請稍候一分鐘。'};
 function resetExport(){el('rideReportExportMenu').open=false;exportRequest?.abort();exportRequest=null;exportBusy=false;el('rideEmailDialog').close();el('rideReportDownload').disabled=false;el('rideReportEmail').disabled=false;el('rideEmailConfirm').disabled=false;}
 async function exportReport(action){if(!selected||!currentReport||exportBusy)return;el('rideReportExportMenu').open=false;const id=selected,who=owner(),v=revision,controller=new AbortController();exportRequest=controller;exportBusy=true;el('rideReportDownload').disabled=true;el('rideReportEmail').disabled=true;el('rideEmailConfirm').disabled=true;const status=el(action==='email'?'rideEmailMessage':'rideReportActionMessage');status.textContent=action==='email'?'正在交給 Gmail 寄送，請不要重複點擊…':'正在準備 PDF…';const timer=setTimeout(()=>controller.abort(),45000);
  try{const response=await fetch(API_BASE_URL+'/api/rides/'+id+'/'+action,{method:action==='email'?'POST':'GET',credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:action==='email'?{'Content-Type':'application/json'}:undefined,body:action==='email'?JSON.stringify({consent:true}):undefined});
   if(!response.ok){const data=await response.json();throw Error(exportErrors[data.error]||'暫時無法完成，請稍後重試。');}
   if(action==='pdf'){if(!response.headers.get('Content-Type')?.startsWith('application/pdf'))throw Error('PDF 格式異常，請稍後重試。');const blob=await response.blob();if(v!==revision||who!==owner())return;const url=URL.createObjectURL(blob),link=node('a','');link.href=url;link.download='riding-report.pdf';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);status.textContent='PDF 已下載。';}
   else{await response.json();if(v!==revision||who!==owner())return;status.textContent='已交給 Gmail 寄送，請查收；若未收到，仍可下載 PDF。';}
  }catch(error){if(v===revision&&who===owner())status.textContent=error.name==='AbortError'?(action==='email'?'寄送狀態無法確認，請先查看信箱，避免重複寄送。':'匯出等候逾時，請重試。'):error.message;}
  finally{clearTimeout(timer);if(v===revision){exportBusy=false;exportRequest=null;el('rideReportDownload').disabled=false;el('rideReportEmail').disabled=false;el('rideEmailConfirm').disabled=false;}}
 }
 el('rideReportDownload').onclick=()=>exportReport('pdf');
 el('rideReportEmail').onclick=async()=>{if(!selected||exportBusy)return;el('rideReportExportMenu').open=false;const v=revision,who=owner();el('rideReportEmail').disabled=true;try{const response=await fetch(API_BASE_URL+'/api/account/security',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000)});const data=await response.json();if(v!==revision||who!==owner())return;if(!response.ok)throw Error('請重新登入後再試。');if(!data.emailVerified)throw Error(exportErrors.report_email_unverified);if(!data.mailEnabled)throw Error(exportErrors.auth_mail_not_configured);el('rideEmailRecipient').textContent=root.currentAccount.email;el('rideEmailMessage').textContent='';el('rideEmailDetails').open=false;el('rideEmailDialog').showModal();}catch(error){if(v===revision)el('rideReportActionMessage').textContent=error.message;}finally{if(v===revision)el('rideReportEmail').disabled=false;}};
 el('rideEmailConfirm').onclick=()=>exportReport('email');el('rideEmailClose').onclick=()=>el('rideEmailDialog').close();
 const names={observation_too_short:'有效觀測未滿 30 秒',motion_rate_low:'動作資料不足',motion_gap:'動作資料有中斷',gps_gap:'定位資料有缺口',gps_insufficient:'定位品質不足',background_interruption:'曾切換背景或鎖屏',non_monotonic_samples:'資料時間順序異常',distance_too_short:'有效距離未滿 100 公尺',calibration_pending:'手機架方向與事件門檻待實測校準',raw_expired:'原始資料已到期',analysis_coverage_low:'有效感測區間不足（須達 30 秒、50% 覆蓋及 100 公尺）',analysis_capacity:'行程較長，暫保留軌跡與基本摘要，完整事件分析待開放'};
 const errors={coach_invalid_response:'AI 回覆未通過格式或內容檢查，請稍後重試；既有報告仍可查看。',coach_unavailable:'AI 服務暫時無法回應，請稍後重試；既有報告仍可查看。',database_unavailable:'報告儲存服務暫時無法連線，請稍後重試。',ride_rate_limit:'操作次數較多，請稍候一分鐘再試。',coach_data_insufficient:'這趟資料尚未達評分條件，保留基本報告，不會呼叫 AI。',coach_not_configured:'AI 教練尚未開放；基本報告仍可查看。',coach_quota_exceeded:'試用額度暫時用完，基本報告仍可查看。',coach_in_progress:'這份報告正在生成，稍後重新開啟即可。',ride_not_finished:'行程尚未結束，請先結束導航並等待保存。',sign_in_required:'登入已失效，請重新登入。'};
 async function api(id,action,body){const response=await fetch(API_BASE_URL+'/api/rides/'+id+(action?'/'+action:''),{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(action==='coach'?60000:30000)});const data=await response.json();if(!response.ok)throw Error(errors[data.error]||'暫時無法取得報告，請稍後重試。');return data;}
 function node(tag,text){const n=document.createElement(tag);n.textContent=text;return n;}
 const number=(v,digits=1)=>Number.isFinite(v)?v.toFixed(digits):'尚未記錄';
 function eventName(event){return event.type==='braking'?'急煞':'過彎動作';}
 function roadLabel(event){const l=event.location,valid=s=>typeof s==='string'&&s.trim().length>0&&s.length<=100&&!/[<>\x00-\x1f]|https?:\/\//i.test(s);return l&&valid(l.road)?valid(l.crossRoad)&&l.crossRoad!==l.road?l.road+'與'+l.crossRoad+'路口附近':l.road+'路段附近':null;}
 function eventPosition(event,index){return roadLabel(event)||(Number.isFinite(event.distanceKm)?'有效行程約第 '+event.distanceKm.toFixed(1)+' 公里處':'事件地圖標記 '+(index+1));}
 function eventStrength(event){return event.intensity>=2?'較強':event.intensity>=1.5?'明顯':'接近門檻';}
 function eventDetails(event,index=0){
  const details=node('div',''),m=event.measurements;
  details.append(node('strong',eventName(event)+' · '+new Date(event.at).toLocaleTimeString('zh-TW')),node('p',event.detail),node('p',eventPosition(event,index)),node('p','觀測強度：'+eventStrength(event)+'（不代表危險程度）'));
  if(m){details.append(node('p','當時 GPS 速度：'+number(m.speedKmh)+' km/h · 已持續 '+number(m.durationMs/1000)+' 秒'));
   if(Number.isFinite(m.decelerationMps2))details.append(node('p','GPS 減速度：'+number(m.decelerationMps2,2)+' m/s²'));
   if(Number.isFinite(m.rotationDegS))details.append(node('p','手機旋轉速率：'+number(m.rotationDegS)+' °/s（不是車身傾角）'));}
  if(event.type==='cornering')details.append(node('small','彎道速度過快尚未判定。'));
  if(event.location)details.append(node('small','路段依導航與當時定位對照，標示附近位置。'));
  return details;
 }
 function paintComparison(c){const box=el('rideReportComparison');box.replaceChildren();box.hidden=true;
  if(c?.status!=='available'||!Number.isInteger(c.previousRides)||c.previousRides<1||c.previousRides>5||![c.current?.brakingPerKm,c.current?.corneringPerKm,c.previous?.brakingPerKm,c.previous?.corneringPerKm].every(Number.isFinite))return;
  box.hidden=false;box.append(node('strong','相近路線 · 近 '+c.previousRides+' 次對照'));
  const grid=node('div','');grid.className='ride-comparison-grid';
  for(const [label,type]of [['急煞','brakingPerKm'],['過彎動作','corneringPerKm']]){const card=node('div','');card.append(node('span',label+' · 每公里'),node('strong',number(c.current[type])+' 次'),node('small','先前 '+number(c.previous[type])+' 次'));grid.append(card);}box.append(grid);
  if(c.history?.length){const details=node('details','');details.append(node('summary','看前幾次'));const list=node('ol','');c.history.slice(0,5).forEach((h,i)=>list.append(node('li','前 '+(i+1)+' 次 · '+number(h.distanceKm)+' 公里 · 急煞 '+number(h.brakingPerKm)+'／過彎 '+number(h.corneringPerKm)+' 次／公里')));details.append(list);box.append(details);}
  box.append(node('small','僅比較同方向、軌跡相近且記錄條件接近的行程；次數變化不代表安全改善。'));
 }
 function clearMap(){eventLayer?.remove();eventLayer=null;mapTrip=null;el('rideMapReview').hidden=true;}
 async function eventMap(eventIndex=null){
  el('rideReportExportMenu').open=false;
  const id=selected,report=currentReport,who=owner(),v=revision;if(!id||!report)return;
  el('rideReportMap').disabled=true;el('rideReportActionMessage').textContent='正在讀取軌跡與事件…';
  try{
   const trip=mapTrip?.id===id?mapTrip.trip:await api(id,'');
   if(v!==revision||who!==owner()||id!==selected)return;
   mapTrip={id,trip};eventLayer?.remove();root.RideCapture?.clearTrack?.();
   const layers=[],segments=[];let part=[],previous=null;
   for(const chunk of trip.chunks||[])for(const p of chunk.payload.gps){if(p[6]||previous!==null&&p[0]-previous>5000){if(part.length)segments.push(part);part=[];}part.push([p[1],p[2]]);previous=p[0];}if(part.length)segments.push(part);
   if(segments.length)layers.push(L.polyline(segments,{color:'#1764c0',weight:4}));
   const markers=report.analysis.events.map((event,index)=>L.circleMarker([event.latitude,event.longitude],{radius:index===eventIndex?10:7,color:event.type==='braking'?'#bd5b22':'#7656b7',weight:2,fillOpacity:.8}).bindPopup(eventDetails(event,index)));
   layers.push(...markers);
   if(!layers.length){el('rideReportActionMessage').textContent=trip.raw_available?'這趟尚無可用軌跡或事件。':'原始軌跡已到期，沒有可顯示的事件。';return;}
   eventLayer=L.layerGroup(layers).addTo(map);root.isFollowMode=false;
   if(eventIndex!==null){const event=report.analysis.events[eventIndex];map.setView([event.latitude,event.longitude],17);markers[eventIndex].openPopup();}
   else {const positions=segments.flat().concat(report.analysis.events.map(e=>[e.latitude,e.longitude]));map.fitBounds(L.latLngBounds(positions),{padding:[55,100],maxZoom:17});}
   el('rideMapCaption').textContent=(trip.raw_available?'軌跡與事件':'軌跡已到期 · 保留事件')+' · 急煞 '+(report.analysis.counts.braking??'尚未判定')+'／過彎 '+(report.analysis.counts.cornering??'尚未判定');
   el('rideMapReview').hidden=false;el('rideReportActionMessage').textContent='';el('rideReportDialog').close();
  }catch(error){if(v===revision)el('rideReportActionMessage').textContent=error.message;}
  finally{if(v===revision)el('rideReportMap').disabled=false;}
 }
 function paint(report){const a=report.analysis,coach=report.coach;
  currentReport=report;
  el('rideReportScore').textContent=a.scoreReady?String(a.score):'—';el('rideReportScoreNote').textContent=a.scoreReady?(a.scoringStatus==='experimental'?'騎乘參考分數':'騎乘表現分數'):a.reasons.includes('calibration_pending')?'事件評分尚未開放':'有效感測資料不足';
  el('rideReportMetrics').replaceChildren();for(const [title,value] of [['有效距離',a.distanceKm.toFixed(2)+' 公里'],['記錄時間',(a.durationSeconds/60).toFixed(1)+' 分'],['急煞',a.counts.braking===null?'尚未判定':a.counts.braking+' 次'],['過彎動作',a.counts.cornering===null?'尚未判定':a.counts.cornering+' 次']]){const item=document.createElement('div');item.append(node('span',title),node('strong',value));el('rideReportMetrics').append(item);}
  el('rideReportQuality').textContent=(Number.isFinite(a.coveragePercent)?'這趟可分析的記錄：'+a.coveragePercent+'%。':'')+(a.scoreReady?'依有效記錄計算，記錄缺口不計次、不計分。':'記錄不足，暫不判定次數與分數。');
  el('rideReportDiagnostics').textContent=a.reasons.map(r=>names[r]||'記錄有缺口').join('；')+(a.recording?'。'+(a.recording.permission==='granted'?'已選 GPS 與動作資料':'僅 GPS／動作未授權')+'；最長定位中斷 '+number(a.recording.maxGpsGapMs/1000)+' 秒。GPS '+a.gpsSamples+' 筆、動作 '+a.motionSamples+' 筆（約 '+a.recording.motionHz+' Hz），速度資料 '+a.recording.knownSpeedPercent+'% 可用。':'');
  el('rideReportSubscores').replaceChildren();for(const [title,value]of [['急煞子分數',a.brakingScore],['過彎子分數',a.corneringScore]]){const item=node('div','');item.append(node('span',title),node('strong',a.scoreReady&&Number.isFinite(value)?value+' / 100':'尚未判定'));el('rideReportSubscores').append(item);}
  el('rideReportEvents').replaceChildren();a.events.forEach((event,index)=>{const details=node('details',''),summary=node('summary','');summary.append(node('strong',eventName(event)+' · '+eventStrength(event)),node('span',eventPosition(event,index)+' · '+new Date(event.at).toLocaleTimeString('zh-TW')));details.className='ride-event';details.append(summary,eventDetails(event,index));const button=node('button','在地圖查看這次事件');button.type='button';button.className='ride-secondary';button.onclick=()=>void eventMap(index);details.append(button);el('rideReportEvents').append(details);});
  if(!a.events.length)el('rideReportEvents').append(node('p',a.scoreReady?'未觀測到事件；不等於安全保證。':'資料不足／待校準，尚未判定事件。'));
  el('rideReportTips').replaceChildren();if(coach?.tips)for(const tip of coach.tips){const index=tip.eventRef-1,event=Number.isInteger(index)?a.events[index]:null;
   const context=event?(roadLabel(event)?roadLabel(event)+' · '+eventName(event):Number.isFinite(event.distanceKm)?'約第 '+event.distanceKm.toFixed(1)+' 公里處的'+eventName(event):'事件 '+tip.eventRef+'（'+eventName(event)+'）')+'：':'';
   const item=node('li',event?'':tip.text);if(event){const label=node('strong',context),text=node('span',tip.text);label.className='ride-tip-context';text.className='ride-tip-advice';item.append(label,text);}el('rideReportTips').append(item);}
  paintComparison(a.comparison||coach?.comparison);
  const ready=report.coach_status==='ready'&&coach?.version==='event-coach-3',upgrade=report.coach_status==='ready'&&!ready;el('rideReportConsentWrap').hidden=!a.scoreReady||ready;el('rideReportConsent').checked=false;
  el('rideReportGenerate').hidden=ready||!a.scoreReady;el('rideReportCoachNote').textContent=coach?.tips?.length?'AI 生成，僅供騎乘後參考。':a.scoreReady?'生成後，可在這裡回顧這趟的重點與建議。':'這趟記錄不足，暫不生成 AI 建議。';el('rideReportCoachStatus').hidden=!ready&&!upgrade;el('rideReportCoachStatus').textContent=ready?'已生成':'可更新';el('rideReportGenerate').disabled=!a.scoreReady||ready;el('rideReportGenerate').textContent=ready?'報告已生成':!a.scoreReady?'待資料達標後生成 AI 建議':upgrade?'更新 AI 教練建議':'一鍵生成 AI 教練報告';
  el('rideReportActionMessage').textContent=ready?'':upgrade?'舊建議已保留；可勾選同意後更新為事件建議，會使用一次 AI 額度。':'';
 }
 async function show(id){resetExport();root.closeAccount?.();clearMap();currentReport=null;const who=owner(),v=++revision;selected=id;el('rideReportDialog').showModal();el('rideReportBody').hidden=true;el('rideReportActionMessage').textContent='';el('rideReportMessage').textContent='正在整理你的騎乘…';try{const report=await api(id,'report');if(v!==revision||who!==owner())return;paint(report);el('rideReportMessage').textContent='';el('rideReportBody').hidden=false;}catch(error){if(v===revision)el('rideReportMessage').textContent=error.message;}}
 el('rideReportGenerate').onclick=async()=>{if(!selected)return;if(!el('rideReportConsent').checked){el('rideReportActionMessage').textContent='請先確認匿名摘要的 AI 使用方式。';el('rideReportConsent').focus();return;}const id=selected,who=owner(),v=revision;el('rideReportGenerate').disabled=true;el('rideReportActionMessage').textContent='正在生成教練建議…';try{const report=await api(id,'coach',{consent:true,...(currentReport?.coach_status==='ready'?{refresh:true}:{})});if(v!==revision||who!==owner())return;paint(report);}catch(error){if(v===revision){el('rideReportActionMessage').textContent=error.message;el('rideReportGenerate').disabled=false;}}};
 el('rideReportMap').onclick=()=>void eventMap();
 el('rideReportExportMenu').addEventListener('keydown',event=>{if(event.key==='Escape'&&el('rideReportExportMenu').open){event.preventDefault();event.stopPropagation();el('rideReportExportMenu').open=false;el('rideReportExportMenu').querySelector('summary').focus();}});
 el('rideReportDialog').addEventListener('click',event=>{if(!el('rideReportExportMenu').contains(event.target))el('rideReportExportMenu').open=false;});
 el('rideMapReturn').onclick=()=>{if(selected&&currentReport){el('rideMapReview').hidden=true;el('rideReportDialog').showModal();}};
 el('rideMapClose').onclick=()=>{revision++;resetExport();selected=null;currentReport=null;clearMap();};
 el('rideReportClose').onclick=()=>{revision++;resetExport();selected=null;currentReport=null;clearMap();el('rideReportDialog').close();};
 el('rideReportDialog').addEventListener('cancel',()=>{revision++;resetExport();selected=null;currentReport=null;clearMap();});
 root.RideReport={show,reset(){revision++;resetExport();selected=null;currentReport=null;clearMap();el('rideReportDialog').close();}};
})(window);
