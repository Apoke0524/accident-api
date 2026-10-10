(function(root){
 'use strict';
 const el=id=>document.getElementById(id),owner=()=>root.currentAccount?.id;
 let selected=null,revision=0,eventLayer=null;
 const names={observation_too_short:'有效觀測未滿 30 秒',motion_rate_low:'動作資料不足',motion_gap:'動作資料有中斷',gps_gap:'定位資料有缺口',gps_insufficient:'定位品質不足',background_interruption:'曾切換背景或鎖屏',non_monotonic_samples:'資料時間順序異常',distance_too_short:'有效距離未滿 100 公尺',calibration_pending:'手機架方向與事件門檻待實測校準',raw_expired:'原始資料已到期',analysis_capacity:'行程較長，暫保留軌跡與基本摘要，完整事件分析待開放'};
 const errors={coach_data_insufficient:'這趟資料尚未達評分條件，保留基本報告，不會呼叫 AI。',coach_not_configured:'AI 教練尚未開放；基本報告仍可查看。',coach_quota_exceeded:'試用額度暫時用完，基本報告仍可查看。',coach_in_progress:'這份報告正在生成，稍後重新開啟即可。',ride_not_finished:'行程尚未結束，請先結束導航並等待保存。',sign_in_required:'登入已失效，請重新登入。'};
 async function api(id,action,body){const response=await fetch(API_BASE_URL+'/api/rides/'+id+'/'+action,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(30000)});const data=await response.json();if(!response.ok)throw Error(errors[data.error]||'暫時無法取得報告，請稍後重試。');return data;}
 function node(tag,text){const n=document.createElement(tag);n.textContent=text;return n;}
 function paint(report){const a=report.analysis,coach=report.coach;
  el('rideReportScore').textContent=a.scoreReady?String(a.score):'—';el('rideReportScoreNote').textContent=a.scoreReady?'騎乘表現分數':'資料不足／待校準';
  el('rideReportMetrics').replaceChildren();for(const [title,value] of [['有效距離',a.distanceKm.toFixed(2)+' 公里'],['記錄時間',(a.durationSeconds/60).toFixed(1)+' 分'],['急煞',a.counts.braking===null?'尚未判定':a.counts.braking+' 次'],['過彎動作',a.counts.cornering===null?'尚未判定':a.counts.cornering+' 次']]){const item=document.createElement('div');item.append(node('span',title),node('strong',value));el('rideReportMetrics').append(item);}
  el('rideReportQuality').textContent=a.reasons.map(r=>names[r]||'資料不足').join('；')||'依有效資料計算；分數不代表事故機率。';
  el('rideReportEvents').replaceChildren();for(const event of a.events){const button=node('button',(event.type==='braking'?'急煞':'過彎動作')+' · '+new Date(event.at).toLocaleTimeString('zh-TW')+' · '+event.detail);button.type='button';button.className='ride-secondary';button.onclick=()=>{eventLayer?.remove();eventLayer=L.layerGroup([L.circleMarker([event.latitude,event.longitude],{radius:8,color:'#d88629',fillOpacity:.8}).bindPopup(node('span',event.detail))]).addTo(map);map.setView([event.latitude,event.longitude],17);el('rideReportDialog').close();root.isFollowMode=false;};el('rideReportEvents').append(button);}
  el('rideReportTips').replaceChildren();if(coach?.tips)for(const tip of coach.tips)el('rideReportTips').append(node('li',tip.text));
  const ready=report.coach_status==='ready';el('rideReportConsentWrap').hidden=!a.scoreReady||ready;el('rideReportConsent').checked=false;
  el('rideReportGenerate').disabled=!a.scoreReady||ready;el('rideReportGenerate').textContent=ready?'報告已生成':!a.scoreReady?'待資料達標後生成 AI 建議':'一鍵生成 AI 教練報告';
  el('rideReportMessage').textContent=ready?'同一份報告已保存，再次查看不會消耗 AI 額度。':'';
 }
 async function show(id){root.closeAccount?.();const who=owner(),v=++revision;selected=id;el('rideReportDialog').showModal();el('rideReportBody').hidden=true;el('rideReportMessage').textContent='正在整理你的騎乘…';try{const report=await api(id,'report');if(v!==revision||who!==owner())return;paint(report);el('rideReportBody').hidden=false;}catch(error){if(v===revision)el('rideReportMessage').textContent=error.message;}}
 el('rideReportGenerate').onclick=async()=>{if(!selected)return;if(!el('rideReportConsent').checked){el('rideReportMessage').textContent='請先確認匿名摘要的 AI 使用方式。';el('rideReportConsent').focus();return;}const id=selected,who=owner(),v=revision;el('rideReportGenerate').disabled=true;el('rideReportMessage').textContent='正在生成教練建議…';try{const report=await api(id,'coach',{consent:true});if(v!==revision||who!==owner())return;paint(report);}catch(error){if(v===revision){el('rideReportMessage').textContent=error.message;el('rideReportGenerate').disabled=false;}}};
 el('rideReportClose').onclick=()=>{revision++;selected=null;el('rideReportDialog').close();};
 el('rideReportDialog').addEventListener('cancel',()=>{revision++;selected=null;});
 root.RideReport={show,reset(){revision++;selected=null;eventLayer?.remove();eventLayer=null;el('rideReportDialog').close();}};
})(window);
