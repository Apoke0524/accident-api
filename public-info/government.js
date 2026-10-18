(function(){
 'use strict';
 const el=id=>document.getElementById(id),labels=window.ReportProgress.labels;
 const allStages=Object.keys(labels),visible={current:'目前通報',earlier:'較早通報',removed:'已下架'};
 const visibilityLabel=row=>row.removalSource==='owner_resolved'?'民眾已下架':visible[row.visibility];
 const removals={demo_closed:'示範 admin 結案',owner_resolved:'本人下架',community_resolved:'三帳號確認排除',moderator_resolved:'管理員下架',moderation_resolved:'已下架',pending:'待審核'};
 const districts={臺北市:'中正區 大同區 中山區 松山區 大安區 萬華區 信義區 士林區 北投區 內湖區 南港區 文山區'.split(' '),高雄市:'楠梓區 左營區 鼓山區 三民區 鹽埕區 前金區 新興區 苓雅區 前鎮區 旗津區 小港區 鳳山區 大寮區 鳥松區 林園區 仁武區 大樹區 大社區 岡山區 路竹區 橋頭區 燕巢區 田寮區 阿蓮區 梓官區 彌陀區 永安區 湖內區 旗山區 美濃區 內門區 六龜區 杉林區 甲仙區 桃源區 那瑪夏區 茂林區'.split(' ')};
 const errors={government_not_enabled:'示範工作台尚未開放。',government_login_failed:'帳號或密碼不正確。',government_login_limited:'嘗試次數較多，請稍後再登入。',government_revision_conflict:'這筆通報已更新，請重新載入後確認再送出。',government_stage_conflict:'處理階段不能倒退；若無變更，請填寫說明或留言。',report_not_public:'這筆通報目前無法更新，請重新載入確認狀態。',government_cannot_undo:'這筆通報不符合撤銷誤結案條件。',correction_reason_required:'請填寫誤結案的更正原因。',government_write_limited:'操作較頻繁，請稍候再試。',report_not_found:'這筆通報目前無法查閱。',invalid_government_filter:'請確認通報編號與篩選條件。'};
 let authenticated=false,epoch=0,caseRevision=0,filterRevision=0,queuedLoad=false,view='current',rows=[],nextBefore=null,selected=null,detail=null,loading=false,writing=false,dirty=false,stale=false,mapObject=null;
 const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=String(text);return e;};
 const time=v=>v?new Date(v).toLocaleString('zh-TW',{hour12:false}):'時間待確認';
 function banner(text=''){el('governmentError').textContent=text;el('governmentError').hidden=!text;}
 function reset(){authenticated=false;epoch++;rows=[];selected=detail=null;dirty=stale=false;mapObject?.remove();mapObject=null;el('governmentApp').hidden=true;el('governmentLogin').hidden=false;el('governmentCaseList').replaceChildren();el('governmentDetail').replaceChildren();document.body.classList.remove('viewing-case');}
 async function api(path,body){
  const requestEpoch=epoch;
  const response=await fetch('/api/government/'+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',headers:body===undefined?undefined:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
  let value;try{value=await response.json();}catch{throw Error('服務暫時無法讀取，請稍後重試。');}
  if(!response.ok){if(response.status===401&&path!=='login'&&requestEpoch===epoch){reset();el('governmentLoginMessage').textContent='登入已失效，請重新登入。';}throw Error(errors[value?.error]||(response.status===403?'此帳號沒有示範管理權限。':'操作暫時無法完成，請稍後重試。'));}
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('服務回應不完整，請稍後重試。');
  return value;
 }
 function filters(){const p=new URLSearchParams({view});for(const [key,id]of [['stage','governmentStage'],['type','governmentType'],['county','governmentCounty'],['district','governmentDistrict'],['id','governmentQuery']]){const value=el(id).value.trim().replace(key==='id'?/^#/:/$^/,'');if(value)p.set(key,value);}return p;}
 function drawList(){
  const cards=rows.map(row=>{const card=node('button','case-item');card.type='button';card.setAttribute('aria-current',String(row.id===selected));const top=node('div','case-item-top');top.append(node('span','',`#${row.id}`),node('span','visibility',visibilityLabel(row)));card.append(top,node('h3','',row.type),node('p','',row.location||'位置待確認'));const bottom=node('div','case-item-footer');bottom.append(node('span','',window.ReportProgress.time(row.createdAt)),node('strong','',labels[row.stage]||labels.none));card.append(bottom);card.onclick=()=>openCase(row.id);return card;});
  el('governmentCaseList').replaceChildren(...cards);el('governmentCount').textContent=`已載入 ${rows.length} 筆`;el('governmentListMessage').textContent=rows.length?'':'此範圍目前沒有通報。';el('governmentLoadMore').hidden=!nextBefore;
 }
 async function load(append=false){
  if(!authenticated||writing)return;if(loading){queuedLoad=true;return;}loading=true;const token=epoch,filterToken=filterRevision;el('governmentRefresh').disabled=true;
  if(!rows.length)el('governmentListMessage').textContent='正在載入真實通報…';
  try{
   const p=filters();if(append&&nextBefore)p.set('before',nextBefore);const data=await api('reports?'+p);if(token!==epoch||filterToken!==filterRevision)return;
   if(!Array.isArray(data.reports))throw Error('通報清單格式不完整，保留上次資料。');
   rows=append?[...rows,...data.reports.filter(r=>!rows.some(old=>old.id===r.id))]:data.reports;nextBefore=data.nextBefore;drawList();banner();el('governmentSyncTime').textContent='上次同步 '+time(data.syncedAt);
   if(selected!==null){const caseId=selected,caseToken=caseRevision,newer=await api('reports/'+caseId);if(token!==epoch||selected!==caseId||caseToken!==caseRevision||filterToken!==filterRevision)return;
    if(dirty){if(detail&&newer.revision!==detail.revision){stale=true;const status=el('governmentCaseStatus');if(status)status.textContent='這筆通報已被更新，請按「重新載入此筆」再處理。';const submit=el('governmentCaseSubmit');if(submit)submit.disabled=true;}}
    else if(!detail||newer.revision!==detail.revision||newer.visibility!==detail.visibility||newer.removalSource!==detail.removalSource||newer.resolutionVotes!==detail.resolutionVotes){detail=newer;renderDetail();}
   }
  }catch(e){if(token===epoch&&filterToken===filterRevision){banner(e.message+' 上次成功資料可能已過舊。');el('governmentListMessage').textContent=rows.length?'保留上次成功的清單。':'載入失敗，尚無可顯示的資料。';}}
  finally{loading=false;el('governmentRefresh').disabled=false;if(queuedLoad){queuedLoad=false;void load();}}
 }
 async function openCase(id){
  if(writing)return;
  const token=epoch,caseToken=++caseRevision;selected=id;dirty=stale=false;drawList();document.body.classList.add('viewing-case');el('governmentDetail').replaceChildren(node('p','detail-inner','正在載入通報…'));
  try{const data=await api('reports/'+id);if(token!==epoch||selected!==id||caseToken!==caseRevision)return;detail=data;renderDetail();el('governmentDetail').focus();}
  catch(e){if(token===epoch&&selected===id&&caseToken===caseRevision)el('governmentDetail').replaceChildren(node('p','detail-inner',e.message));}
 }
 function fact(list,label,value){const wrap=node('div','');wrap.append(node('dt','',label),node('dd','',value||'未提供'));list.append(wrap);}
 function inputGroup(label,control,hint){const wrap=node('div',''),head=node('label','field-label',label);head.htmlFor=control.id;if(hint)head.append(node('span','',hint));wrap.append(head,control);return wrap;}
 function destroyMap(){mapObject?.remove();mapObject=null;}
 function renderDetail(){
  if(!detail)return;destroyMap();const data=detail,wrap=node('div','detail-inner');
  const back=node('button','secondary mobile-back','← 返回清單');back.type='button';back.onclick=()=>{document.body.classList.remove('viewing-case');selected=null;detail=null;dirty=false;destroyMap();drawList();};wrap.append(back);
  const top=node('div','detail-top'),title=node('div','');title.append(node('p','eyebrow',`通報 #${data.id}`),node('h2','',data.type));top.append(title,node('span','visibility',visibilityLabel(data)));wrap.append(top);
  const facts=node('dl','detail-facts');fact(facts,'建立時間',time(data.createdAt));fact(facts,'地區（依通報地址）',[data.region?.county,data.region?.district].filter(Boolean).join(' · ')||'地區未判定');fact(facts,'位置',data.location);fact(facts,'通行情況',data.situation);wrap.append(facts,node('p','case-description',data.description||'未補充說明'));
  if(Number.isFinite(Number(data.latitude))&&Number.isFinite(Number(data.longitude))){const map=node('div','case-map');map.setAttribute('aria-label','通報位置地圖');wrap.append(map,node('p','map-coordinates',`座標 ${Number(data.latitude).toFixed(6)}, ${Number(data.longitude).toFixed(6)}`));requestAnimationFrame(()=>{
   if(selected!==data.id||!map.isConnected)return;if(!window.maplibregl){map.textContent=`位置座標：${Number(data.latitude).toFixed(6)}, ${Number(data.longitude).toFixed(6)}（地圖暫不可用）`;return;}
   try{mapObject=new maplibregl.Map({container:map,style:'https://tiles.openfreemap.org/styles/liberty',center:[Number(data.longitude),Number(data.latitude)],zoom:15});mapObject.addControl(new maplibregl.NavigationControl({showCompass:false}));new maplibregl.Marker({color:'#b95440'}).setLngLat([Number(data.longitude),Number(data.latitude)]).addTo(mapObject);}catch{map.textContent='地圖暫不可用；座標 '+data.latitude+', '+data.longitude;}
  });}
  const photo=node('div','case-photo');if(data.photoUrl){const image=node('img','');image.alt='這則通報的原始現場照片';image.src=data.photoUrl;image.loading='lazy';image.onerror=()=>{photo.replaceChildren(node('p','','照片暫時無法載入。'));const retry=node('button','secondary','重試照片');retry.type='button';retry.onclick=()=>{image.src=data.photoUrl+'?retry='+Date.now();photo.replaceChildren(image);};photo.append(retry);};photo.append(image);}else photo.append(node('p','','這則通報未附照片。'));wrap.append(photo);
  const heading=node('div','section-heading');heading.append(node('h3','','示範處理進度'));const reload=node('button','quiet','重新載入此筆');reload.type='button';reload.title='清除未送出的內容並讀取最新資料';reload.onclick=()=>{if(!writing)openCase(data.id);};heading.append(reload);wrap.append(heading);
  const status=node('div','progress-status');status.append(node('strong','',labels[data.stage]||labels.none),node('small','',data.updatedAt?'更新於 '+time(data.updatedAt):'尚無處理更新'));wrap.append(status);
  const message=node('p','form-status');message.id='governmentCaseStatus';message.setAttribute('role','status');
  const ownerWithdrawn=data.removalSource==='owner_resolved';
  if(ownerWithdrawn)wrap.append(node('p','readonly-note',data.stage==='closed'?'民眾已自行下架，處理已結案；紀錄保留且不再顯示於地圖。':'民眾已自行下架；仍可更新處理進度，更新不會恢復地圖顯示。'));
  if(data.stage!=='closed'&&(data.visibility!=='removed'||ownerWithdrawn)){
   const form=node('form','progress-form'),stage=node('select','');stage.id='governmentNextStage';const start=allStages.indexOf(data.stage);for(const name of allStages.slice(Math.max(0,start))){const option=node('option','',labels[name]);option.value=name;stage.append(option);}stage.value=data.stage;
   const internal=node('textarea','');internal.id='governmentInternalNote';internal.maxLength=1000;internal.placeholder='僅後台可見，不會公開給民眾';
   const publicMessage=node('textarea','');publicMessage.id='governmentPublicMessage';publicMessage.maxLength=1000;publicMessage.placeholder='選填。將以「示範處理留言」公開顯示';
   const submit=node('button','primary','儲存進度');submit.id='governmentCaseSubmit';submit.type='submit';
   form.append(inputGroup('處理狀態',stage),inputGroup('內部說明',internal,'選填 · 不公開'),inputGroup('示範處理留言',publicMessage,'選填 · 民眾可見'),node('p','','這些操作是平台示範，不代表政府正式受理。'),submit);
   let confirming=false;form.oninput=()=>{dirty=true;confirming=false;submit.textContent='儲存進度';};
   form.onsubmit=async event=>{event.preventDefault();if(writing||stale)return;
    if(stage.value==='closed'&&!confirming){confirming=true;submit.textContent='確認示範結案';message.textContent=ownerWithdrawn?'確認將處理進度標記為已結案？此通報會繼續保持下架，原通報者仍可在通報歷史查看。':'結案後會從公開地圖下架，原通報者仍可在通報歷史查看。再次發生問題請建立新通報。';return;}
    writing=true;submit.disabled=true;const token=epoch;message.textContent='正在儲存…';
    try{await api('reports/'+data.id+'/progress',{revision:data.revision,stage:stage.value,internalNote:internal.value,publicMessage:publicMessage.value});if(token!==epoch)return;dirty=false;detail=await api('reports/'+data.id);renderDetail();banner();}
    catch(e){if(token===epoch)message.textContent=e.message;}finally{writing=false;submit.disabled=stale;if(authenticated)void load();}
   };wrap.append(form);
  }else{
   if(!ownerWithdrawn)wrap.append(node('p','readonly-note',`下架來源：${removals[data.removalSource]||'已下架'}。原通報內容保留，此筆僅供查閱。`));
   if(data.stage==='closed'){
    const undo=node('details','undo-block');undo.append(node('summary','','撤銷誤結案'),node('p','','只用於更正自己的誤結案，需填原因。若另有本人下架或社群排除，撤銷後仍不公開。'));
    const reason=node('textarea','');reason.id='governmentUndoReason';reason.maxLength=500;reason.setAttribute('aria-label','誤結案更正原因');reason.placeholder='請說明為何撤銷這次誤結案';
    const confirm=node('button','secondary','確認撤銷誤結案');confirm.type='button';
    confirm.onclick=async()=>{if(!reason.value.trim()){message.textContent='請填寫更正原因。';reason.focus();return;}if(writing)return;writing=true;confirm.disabled=true;const token=epoch;
     try{await api('reports/'+data.id+'/undo-close',{revision:data.revision,reason:reason.value});if(token!==epoch)return;dirty=false;detail=await api('reports/'+data.id);renderDetail();}
     catch(e){if(token===epoch)message.textContent=e.message;}finally{writing=false;confirm.disabled=false;if(authenticated)void load();}
    };undo.append(reason,confirm);wrap.append(undo);
   }
  }
  wrap.append(message);
  const historyHead=node('div','section-heading');historyHead.append(node('h3','','處理歷程'));wrap.append(historyHead);
  const timeline=node('ol','timeline');const appendEvents=events=>{for(const e of events){const li=node('li','');li.append(node('time','',time(e.at)),node('h4','',e.action==='undo_close'?'撤銷誤結案':e.oldStage===e.newStage?'補充說明／留言':`${labels[e.oldStage]} → ${labels[e.newStage]}`));li.append(node('p','internal-note','操作帳號：'+e.actor));if(e.reason)li.append(node('p','','更正原因：'+e.reason));if(e.internalNote)li.append(node('p','internal-note','內部：'+e.internalNote));if(e.publicMessage){const c=node('div','public-comment');c.append(node('small','','示範處理留言 · 公開'),node('p','',e.publicMessage));li.append(c);}timeline.append(li);}};
  appendEvents(data.events||[]);wrap.append(timeline);if(!data.events?.length)wrap.append(node('p','muted','尚無處理歷程。'));
  if(data.moreEvents){const more=node('button','secondary','載入較早歷程');more.type='button';let before=data.events.at(-1)?.id;more.onclick=async()=>{more.disabled=true;try{const page=await api(`reports/${data.id}/events?before=${before}`);if(selected!==data.id)return;appendEvents(page.events);before=page.nextBefore;more.hidden=!before;}catch(e){message.textContent=e.message;}finally{more.disabled=false;}};wrap.append(more);}
  wrap.append(node('p','detail-footer','原始通報內容、位置、照片與排除票數不會被此工作台修改。'));el('governmentDetail').replaceChildren(wrap);
 }
 el('governmentCounty').onchange=()=>{const county=el('governmentCounty').value,select=el('governmentDistrict');select.replaceChildren();const blank=node('option','',county?'全部行政區':'先選縣市');blank.value='';select.append(blank);for(const name of districts[county]||[]){const o=node('option','',name);o.value=name;select.append(o);}if(county){const unknown=node('option','','行政區未判定');unknown.value='unknown';select.append(unknown);}select.disabled=!county;};
 el('governmentFilters').onsubmit=e=>{e.preventDefault();filterRevision++;nextBefore=null;void load();};
 const views=[['governmentCurrent','current'],['governmentOwnerRemoved','owner-removed'],['governmentHistory','history']];
 const scopeNotes={current:'顯示仍公開、在目前路況時效內的通報。','owner-removed':'民眾自行下架的通報。保留原處理進度，不視為政府結案。',history:'包含仍公開的較早通報、政府示範結案及其他原因下架的紀錄；民眾自行下架另列。'};
 for(const [id,next]of views)el(id).onclick=()=>{if(writing)return;view=next;filterRevision++;for(const [tab,value]of views)el(tab).setAttribute('aria-pressed',String(view===value));el('governmentScopeNote').textContent=scopeNotes[view];nextBefore=null;void load();};
 el('governmentLoadMore').onclick=()=>load(true);el('governmentRefresh').onclick=()=>load();
 function enter(){authenticated=true;epoch++;el('governmentLogin').hidden=true;el('governmentApp').hidden=false;el('governmentLoginMessage').textContent='';void load();}
 el('governmentLoginForm').onsubmit=async e=>{e.preventDefault();el('governmentLoginSubmit').disabled=true;el('governmentLoginMessage').textContent='正在登入…';try{await api('login',{username:el('governmentUsername').value,password:el('governmentPassword').value});enter();}catch(error){el('governmentLoginMessage').textContent=error.message;}finally{el('governmentPassword').value='';el('governmentLoginSubmit').disabled=false;}};
 el('governmentLogout').onclick=async()=>{if(writing)return;el('governmentLogout').disabled=true;try{await api('logout',{});reset();el('governmentLoginMessage').textContent='已登出。';}catch(e){banner('登出尚未完成，請重試。');}finally{el('governmentLogout').disabled=false;}};
 setInterval(()=>{if(authenticated&&document.visibilityState==='visible')void load();},60000);
 document.addEventListener('visibilitychange',()=>{if(authenticated&&document.visibilityState==='visible')void load();});
 api('session').then(s=>{if(s.authenticated)enter();else{el('governmentLoginMessage').textContent=s.configured?'':'管理帳號尚未設定，請聯絡平台管理者。';el('governmentLoginSubmit').disabled=!s.configured;}}).catch(e=>{el('governmentLoginMessage').textContent=e.message;el('governmentLoginSubmit').disabled=false;});
})();
