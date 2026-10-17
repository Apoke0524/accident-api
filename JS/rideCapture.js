(function(root){
 'use strict';
 const el=id=>document.getElementById(id),owner=()=>root.currentAccount?.id;
 let current=null,pendingStart=null,revision=0,timer=null,enabled=false,historyRevision=0;
 const ready=fetch(API_BASE_URL+'/api/rides/config',{credentials:'same-origin',cache:'no-store'}).then(r=>r.ok?r.json():null).then(c=>{enabled=c?.enabled===true;el('rideHistoryBtn').hidden=!enabled;}).catch(()=>{});
 const status=text=>{el('rideStatus').textContent=text;el('rideStatus').hidden=!text;};
 function captureStatus(c){if(c.error)return c.error;const prefix=c.moving?'騎乘中':'等待騎乘開始',state=c.recorder.currentStatus(Date.now());return prefix+' · '+(c.permission!=='granted'?'僅 GPS，動作資料不足':state==='initializing'?'正在確認感測':state==='gps_unavailable'?'等待穩定定位':state==='motion_unavailable'?'動作感測暫時不足':'GPS 與動作記錄');}
 async function api(path,body,method){
  const r=await fetch(API_BASE_URL+'/api/rides'+path,{method:method||(body===undefined?'GET':'POST'),credentials:'same-origin',cache:'no-store',headers:body===undefined?undefined:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error(r.status===401?'登入已失效，請重新登入。':r.status===409?'資料狀態已變更，請重新檢查行程。':r.status===410?'原始資料已到期。':'行程尚未完整儲存，請保持此頁開啟並重試。');
  return r.json();
 }
 function removeListeners(){clearInterval(timer);timer=null;root.removeEventListener('devicemotion',motion);}
 function motion(event){if(current&&!current.ended&&owner()===current.owner){if(Date.now()-current.startedAt>=root.RideRecorder.config.maxDurationMs){finish('duration_limit');return;}current.recorder.sample(event,Date.now());collect();}}
 function collect(force=false){const c=current;if(!c)return;const chunk=c.recorder.drain(Date.now(),force);if(chunk){c.queue.push({...chunk,sequence:c.sequence++});if(c.queue.length>=8&&!c.ended){finish('buffer_full');return;}}void upload(c);}
 async function upload(c){
  if(c.uploading||current!==c||owner()!==c.owner||Date.now()<(c.retryAt||0)||!c.queue.length&&!c.ended)return;c.uploading=true;
  try{
   while(c.queue.length&&current===c&&owner()===c.owner){await api('/'+c.id+'/chunks',c.queue[0]);if(current!==c||owner()!==c.owner)return;c.queue.shift();}
   if(c.ended&&current===c&&owner()===c.owner){await api('/'+c.id+'/finish',c.ended);if(current!==c||owner()!==c.owner)return;current=null;status('行程已儲存 · 可在「騎乘紀錄」查看');void showHistory();}
   else if(current===c){c.failures=0;c.error='';status(captureStatus(c));}
  }catch(error){if(current===c){c.failures=(c.failures||0)+1;c.retryAt=Date.now()+Math.min(60000,5000*2**Math.min(4,c.failures-1));c.error=error.message;status(error.message);el('rideHistoryMessage').textContent=error.message;}}
  finally{c.uploading=false;}
 }
 function finish(reason='manual'){
  const c=current;if(!c||c.ended)return;removeListeners();const now=Math.min(Date.now(),c.startedAt+root.RideRecorder.config.maxDurationMs);
  c.ended={endedAt:now,reason,summary:c.recorder.finish(now)};status('正在儲存行程…');collect(true);void upload(c);
 }
 async function authorize(withMotion){
  if(!pendingStart)return;
  const request=pendingStart,who=owner(),version=revision;
  if(!who||current)return;
  // iOS requires requestPermission in this direct click, before any await.
  let permissionPromise=Promise.resolve(withMotion?'unsupported':'gps_only');
  if(withMotion&&root.isSecureContext!==false&&root.DeviceMotionEvent){try{permissionPromise=typeof root.DeviceMotionEvent.requestPermission==='function'?root.DeviceMotionEvent.requestPermission():Promise.resolve('granted');}catch{permissionPromise=Promise.resolve('denied');}}
  for(const id of ['rideRecordMotion','rideRecordGps','rideSkip'])el(id).disabled=true;
  el('rideConsentNote').textContent='正在確認權限與建立行程…';
  try{
   let permission=await permissionPromise.catch(()=>'denied');if(!['granted','denied','unsupported','gps_only'].includes(permission))permission='denied';
   if(version!==revision||who!==owner())return;
   const startedAt=Date.now(),id=root.crypto.randomUUID();await api('',{id,startedAt,permission});
   if(version!==revision||who!==owner())return;
   current={id,owner:who,startedAt,permission,sequence:0,queue:[],uploading:false,ended:null,recorder:root.RideRecorder.create({startedAt,destination:request.destination,quality:root.SensorQualityProbe.create()})};
   if(permission==='granted')root.addEventListener('devicemotion',motion);
   timer=setInterval(()=>{if(!current||current.ended)return;if(Date.now()-current.startedAt>=root.RideRecorder.config.maxDurationMs)finish('duration_limit');else{status(captureStatus(current));collect();}},2000);
   status(permission==='granted'?'等待騎乘開始 · 取得 GPS 與動作資料':'等待騎乘開始 · 僅 GPS，動作資料不足');
   closeConsent(true);
  }catch(error){if(version===revision)el('rideConsentNote').textContent=error.message;}
  finally{for(const id of ['rideRecordMotion','rideRecordGps','rideSkip'])el(id).disabled=false;}
 }
 function closeConsent(result){revision++;const start=pendingStart;pendingStart=null;el('rideConsentDialog').close();start?.resolve(result);}
 async function requestStart(destination){
  await ready;if(!enabled)return true;
  if(current&&!current.ended)return true; // A reroute or preference change continues the same trip.
  if(current?.ended){status('上一趟尚未完整儲存；本次先只導航，可到騎乘紀錄重試。');return true;}
  if(!owner())return false;
  if(pendingStart)return false;
  return new Promise(resolve=>{pendingStart={destination:{lat:destination.lat,lng:destination.lng},resolve};el('rideConsentNote').textContent='結束後提供試驗版急煞／過彎動作次數與參考分數；尚未完成實車校準，可能漏判或誤判。僅分析有效感測區間。請正常騎乘，不需刻意急煞或快速過彎。';el('rideConsentDialog').showModal();el('rideRecordMotion').focus();});
 }
 function position(pos){const c=current;if(!c||c.ended||owner()!==c.owner)return;if(Date.now()-c.startedAt>=root.RideRecorder.config.maxDurationMs){finish('duration_limit');return;}const state=c.recorder.position(pos,Date.now(),root.getRideRoadContext?.());c.moving=state.moving||c.moving;if(state.arrived&&root.canNavigationArrive?.()!==false){finish('arrived');root.endNavigationForArrival?.();}else status(captureStatus(c));collect();}
 const reasonNames={observation_too_short:'觀測時間不足',motion_rate_low:'動作頻率不足',motion_fields_missing:'缺少線性加速度／旋轉資料',motion_gap:'動作資料中斷',gps_insufficient:'GPS 品質不足',gps_gap:'GPS 有缺口',background_interruption:'曾進入背景或鎖屏',non_monotonic_samples:'時間順序異常',calibration_pending:'參考結果請查看騎乘報告'};
 function textNode(tag,text){const n=document.createElement(tag);n.textContent=text;return n;}
 async function showHistory(){
  if(!enabled||!owner())return;root.closeAccount?.();el('rideHistoryDialog').showModal();el('rideHistoryList').replaceChildren();el('rideHistoryMessage').textContent='載入中…';
  const version=++historyRevision,who=owner();el('rideRetry').hidden=!current?.ended;
  try{const data=await api('');if(version!==historyRevision||who!==owner())return;el('rideHistoryMessage').textContent=data.trips.length?'':'還沒有騎乘紀錄。';
   for(const trip of data.trips){const card=document.createElement('article');card.className='ride-history-card';const time=new Date(trip.started_at).toLocaleString('zh-TW'),s=trip.summary||{};
    const distance=Number.isFinite(s.distanceKm)?s.distanceKm.toFixed(2)+' 公里':'距離待分析';
    const seconds=Number.isFinite(s.durationSeconds)?s.durationSeconds:trip.ended_at?Math.max(0,(Date.parse(trip.ended_at)-Date.parse(trip.started_at))/1000):null;
    const duration=Number.isFinite(seconds)?Math.round(seconds/60)+' 分鐘':'記錄中';
    const score=s.scoreReady&&Number.isFinite(s.score)?'參考分數 '+s.score:'分數待分析';
    const summary=textNode('p',distance+' · '+duration+' · '+score);summary.className='ride-history-summary';
    card.append(textNode('strong',time),summary,textNode('p',trip.status==='recording'?'記錄未結束／尚未同步完成':trip.status==='interrupted'?'行程中斷':s.movingAt===null?'未偵測到騎乘，僅定位紀錄':'行程已結束'),textNode('small','資料品質：'+(s.reasons?.map(r=>reasonNames[r]||'資料不足').join('、')||'參考結果請查看騎乘報告')));
    const view=textNode('button','查看軌跡'),report=textNode('button','騎乘報告'),del=textNode('button','刪除整趟');view.type=report.type=del.type='button';view.onclick=()=>void showTrip(trip.id);report.disabled=trip.status==='recording';report.onclick=()=>{el('rideHistoryDialog').close();void root.RideReport?.show(trip.id);};del.onclick=()=>{el('rideDeleteDialog').showModal();el('rideDeleteConfirm').onclick=async()=>{el('rideDeleteConfirm').disabled=true;try{await api('/'+trip.id,undefined,'DELETE');if(current?.id===trip.id)reset();root.RideReport?.reset();el('rideDeleteDialog').close();void showHistory();}catch(error){el('rideHistoryMessage').textContent=error.message;el('rideDeleteDialog').close();}finally{el('rideDeleteConfirm').disabled=false;}};};card.append(view,report,del);el('rideHistoryList').append(card);
   }
  }catch(error){if(version===historyRevision)el('rideHistoryMessage').textContent=error.message;}
 }
 let track=null;
 async function showTrip(id){const version=++historyRevision,who=owner();el('rideHistoryMessage').textContent='正在讀取軌跡…';try{const trip=await api('/'+id);if(version!==historyRevision||who!==owner())return;
   track?.remove();track=null;const segments=[];let part=[],previous=null,count=0;
   for(const chunk of trip.chunks)for(const p of chunk.payload.gps){if(p[6]||previous!==null&&p[0]-previous>root.RideRecorder.config.gapMs){if(part.length)segments.push(part);part=[];}part.push([p[1],p[2]]);previous=p[0];count++;}if(part.length)segments.push(part);
   el('rideHistoryMessage').textContent=!trip.raw_available?'原始資料已於 10 天期限後清除。':count?'GPS '+count+' 筆；動作 '+trip.chunks.reduce((n,c)=>n+c.payload.motionCount,0)+' 筆。試驗次數與參考分數請看騎乘報告。':'尚無可用 GPS 軌跡。';
   if(count){track=L.polyline(segments,{color:'#1764c0',weight:4}).addTo(map);map.fitBounds(track.getBounds(),{padding:[50,50],maxZoom:17});el('rideHistoryDialog').close();root.isFollowMode=false;status('正在查看已儲存軌跡；定位鈕可回到目前位置。');}
  }catch(error){if(version===historyRevision)el('rideHistoryMessage').textContent=error.message;}}
 function reset(){revision++;historyRevision++;removeListeners();current=null;closeConsent(false);track?.remove();track=null;root.RideReport?.reset();status('');for(const id of ['rideHistoryDialog','rideDeleteDialog'])el(id).close();}
 el('rideRecordMotion').onclick=()=>void authorize(true);el('rideRecordGps').onclick=()=>void authorize(false);el('rideSkip').onclick=()=>closeConsent(true);el('rideConsentCancel').onclick=()=>closeConsent(false);
 el('rideConsentDialog').addEventListener('cancel',event=>{event.preventDefault();if(!el('rideRecordMotion').disabled)closeConsent(false);});
 el('rideHistoryBtn').onclick=()=>void showHistory();el('rideHistoryClose').onclick=()=>el('rideHistoryDialog').close();el('rideDeleteCancel').onclick=()=>el('rideDeleteDialog').close();el('rideRetry').onclick=()=>{if(current){current.retryAt=0;void upload(current);}};
 document.addEventListener('visibilitychange',()=>{if(current&&!current.ended){current.recorder.visibility(document.visibilityState,Date.now());if(document.visibilityState!=='visible'){status('背景中斷 · 返回後續記同一行程');collect(true);}}});
 root.addEventListener('pagehide',()=>finish('page_exit'));
 root.RideCapture={requestStart,position,finish,reset,clearTrack(){track?.remove();track=null;},cancelStart:()=>closeConsent(false)};
})(window);
