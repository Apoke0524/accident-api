(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ReportProgress=api;})(typeof window==='undefined'?globalThis:window,function(){
 const labels={none:'尚無處理資訊',accepted:'已受理',processing:'處理中',closed:'已結案'};
 function time(value){const d=new Date(value);return value&&Number.isFinite(d.getTime())?d.toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):'時間待確認';}
 function model(progress){const stage=Object.hasOwn(labels,progress?.stage)?progress.stage:'none';return {stage,label:labels[stage],updatedAt:progress?.updatedAt||null,messages:Array.isArray(progress?.messages)?progress.messages.filter(m=>m&&typeof m.text==='string'&&m.text.trim()).slice(0,20):[]};}
 function render(progress){
  const data=model(progress),node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
  const section=node('section','report-progress');section.dataset.stage=data.stage;section.setAttribute('aria-label','示範處理進度');
  const head=node('div','report-progress-heading');head.append(node('span','report-progress-caption','示範處理進度'),node('small','report-progress-demo','非正式受理'));section.append(head);
  const names=['accepted','processing','closed'],current=names.indexOf(data.stage),track=node('ol','report-progress-track');track.setAttribute('aria-label',data.label);
  for(const [index,name]of names.entries()){
   const state=index<current?'complete':index===current?'current':'pending',step=node('li','report-progress-step is-'+state);
   const dot=node('span','report-progress-dot');dot.setAttribute('aria-hidden','true');step.append(dot,node('span','report-progress-label',labels[name]));
   if(index===current)step.setAttribute('aria-current','step');track.append(step);
  }
  section.append(track);
  if(current<0)section.append(node('p','report-progress-empty','尚無處理資訊'));
  if(data.updatedAt)section.append(node('p','report-progress-time',time(data.updatedAt)+' 更新'));
  if(data.messages.length){
   const details=node('details','report-progress-comments'),summary=node('summary','',`處理留言 · ${data.messages.length} 則`),list=node('ol','');
   for(const message of data.messages){const item=node('li','');item.append(node('time','',time(message.at)),node('p','',message.text));list.append(item);}
   details.append(summary,list);section.append(details);
  }
  return section;
 }
 return {labels,time,model,render};
});
