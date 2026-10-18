(function(root){
 const el=id=>document.getElementById(id),dialog=el('reportHistoryDialog'),button=el('reportHistoryBtn');
 const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=String(text);return e;};
 const states={current:'目前通報',earlier:'較早通報',removed:'已下架'},sources={demo_closed:'示範處理已結案',owner_resolved:'你已下架',community_resolved:'三人確認已排除',moderator_resolved:'管理員已下架',pending:'待審核'};
 let account=null,revision=0,detailRequest=0,nextBefore=null,rows=[],loading=false,config=null;
 const configured=()=>config||(config=fetch(API_BASE_URL+'/api/reports/config',{cache:'no-store',signal:AbortSignal.timeout(20000)}).then(r=>{if(!r.ok)throw Error();return r.json();}).catch(()=>{config=null;return {historyEnabled:false};}));
 root.refreshReportHistoryAccess=user=>{
  if(account===user?.id){if(account&&button.hidden){const token=revision;configured().then(c=>{if(token===revision)button.hidden=!c.historyEnabled;});}return;}account=user?.id||null;revision++;loading=false;button.hidden=true;dialog.close();el('reportHistoryList').replaceChildren();el('reportHistoryDetail').replaceChildren();rows=[];nextBefore=null;
  if(account){const token=revision;configured().then(c=>{if(token===revision)button.hidden=!c.historyEnabled;});}
 };
 async function api(path){const r=await fetch(API_BASE_URL+'/api/my-reports'+path,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error(r.status===401?'請重新登入後查看。':r.status===404?'這則通報無法查閱。':'通報歷史暫時無法讀取，請稍後重試。');return r.json();}
 function status(row){return row.removalSource==='pending'?'待審核':row.stage==='closed'?'示範處理已結案':sources[row.removalSource]||states[row.visibility]||'狀態待確認';}
 function draw(){
  el('reportHistoryList').replaceChildren(...rows.map(row=>{const b=node('button','report-history-item');b.type='button';const top=node('span','report-history-heading');top.append(node('strong','',row.type),node('small','',status(row)));b.append(top,node('span','',row.location||'位置待確認'),node('time','',root.ReportProgress.time(row.createdAt)));b.onclick=()=>open(row.id);return b;}));
  el('reportHistoryMore').hidden=!nextBefore;
 }
 async function load(append=false){if(loading||!account)return;loading=true;const token=revision;el('reportHistoryMessage').textContent='正在載入…';
  try{const data=await api(append&&nextBefore?'?before='+nextBefore:'');if(token!==revision)return;if(!Array.isArray(data.reports))throw Error('通報歷史資料不完整。');rows=append?[...rows,...data.reports]:data.reports;nextBefore=data.nextBefore;draw();el('reportHistoryMessage').textContent=rows.length?'':'你還沒有發布通報。';}
  catch(e){if(token===revision)el('reportHistoryMessage').textContent=e.message;}finally{if(token===revision)loading=false;}
 }
 async function open(id){const token=revision,request=++detailRequest;el('reportHistoryMessage').textContent='正在讀取通報…';
  try{const row=await api('/'+id);if(token!==revision||request!==detailRequest||!dialog.open)return;
   const wrap=el('reportHistoryDetail');wrap.replaceChildren();const back=node('button','report-history-back','← 返回通報清單');back.type='button';back.onclick=()=>{wrap.hidden=true;wrap.replaceChildren();el('reportHistoryList').hidden=false;el('reportHistoryMore').hidden=!nextBefore;el('reportHistoryMessage').textContent='';};
   const record=node('article','report-history-record'),heading=node('header','report-history-record-heading'),badge=node('span','report-history-state',status(row));
   heading.append(node('h3','',`#${row.id} · ${row.type}`),badge);
   const meta=node('div','report-history-meta');meta.append(node('p','report-history-location',row.location||'位置待確認'),node('time','report-history-date',root.ReportProgress.time(row.createdAt)));
   const body=node('div','report-history-body');body.append(node('p','report-history-description',row.description||'未補充說明'));
   record.append(heading,meta,body);wrap.append(back,record);
   if(row.photoUrl){const image=node('img','report-history-photo');image.alt='你的原通報照片';image.src=API_BASE_URL+row.photoUrl;image.onerror=()=>{const note=node('p','profile-privacy','照片暫時無法顯示，返回清單後可重試。');image.replaceWith(note);};body.append(image);}else body.append(node('p','report-history-no-photo','這則通報未附照片。'));
   record.append(root.ReportProgress.render({stage:row.stage,updatedAt:row.updatedAt,messages:row.messages}));
   el('reportHistoryList').hidden=true;el('reportHistoryMore').hidden=true;wrap.hidden=false;el('reportHistoryMessage').textContent='';dialog.scrollTop=0;
  }catch(e){if(token===revision&&request===detailRequest)el('reportHistoryMessage').textContent=e.message;}
 }
 button.onclick=()=>{el('accountDialog').close();el('reportHistoryDetail').hidden=true;el('reportHistoryDetail').replaceChildren();el('reportHistoryList').hidden=false;dialog.showModal();void load();};
 el('reportHistoryClose').onclick=()=>dialog.close();el('reportHistoryMore').onclick=()=>load(true);
 dialog.addEventListener('close',()=>{revision++;loading=false;el('reportHistoryList').replaceChildren();el('reportHistoryDetail').replaceChildren();rows=[];nextBefore=null;});
 root.refreshReportHistoryAccess(root.currentAccount);
})(window);
