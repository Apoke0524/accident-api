'use strict';
(() => {
 const $=id=>document.getElementById(id),ns='http://www.w3.org/2000/svg';
 const labels={fastest:'最快',safe:'較低暴露',balanced:'平衡'};
 let snapshot,roads,current,strategy='fastest';
 const minutes=seconds=>(seconds/60).toFixed(1)+' 分';
 const svgNode=(name,attributes)=>{const node=document.createElementNS(ns,name);for(const [key,value] of Object.entries(attributes))node.setAttribute(key,String(value));return node;};
 function draw(selected){
  const geometry=current.candidates.flatMap(route=>route.coordinates),xs=geometry.map(p=>p[0]*Math.cos(22.7*Math.PI/180)),ys=geometry.map(p=>p[1]);
  const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys),scale=Math.min(520/Math.max(maxX-minX,.0001),330/Math.max(maxY-minY,.0001));
  const centerX=(minX+maxX)/2,centerY=(minY+maxY)/2;
  const project=p=>[310+(p[0]*Math.cos(22.7*Math.PI/180)-centerX)*scale,215-(p[1]-centerY)*scale];
  $('diagram').replaceChildren();
  const ordered=[...current.candidates.filter(route=>route.id!==selected.id),selected];
  for(const route of ordered)$('diagram').append(svgNode('polyline',{points:route.coordinates.map(p=>project(p).join(',')).join(' '),class:route.id===selected.id?'active':'', 'aria-hidden':'true'}));
  for(const [label,p] of [['起點',selected.coordinates[0]],['終點',selected.coordinates.at(-1)]]){
   const [x,y]=project(p);$('diagram').append(svgNode('circle',{cx:x,cy:y,r:7}));const text=svgNode('text',{x:x+12,y:y-12});text.textContent=label;$('diagram').append(text);
  }
 }
 function render(){
  const selected=current.selection[strategy],selectedRoad=roads.results.find(group=>group.id===current.id),evidence=selectedRoad?.candidates.find(route=>route.id===selected.id);
  const same=current.selection.fastest.id===current.selection.safe.id&&current.selection.safe.id===current.selection.balanced.id;
  $('state').textContent=current.candidates.length+' 條不同候選 · '+(same?'三種策略選到同一路線。':'較低暴露候選上限：最快路線時間的 1.5 倍。');
  $('strategies').replaceChildren();
  for(const [key,label] of Object.entries(labels)){
   const route=current.selection[key],button=document.createElement('button');button.type='button';button.className='strategy';button.setAttribute('aria-pressed',String(strategy===key));button.setAttribute('aria-label',label+'路線 '+minutes(route.duration));
   const title=document.createElement('strong');title.textContent=label;const time=document.createElement('span');time.className='duration';time.textContent=minutes(route.duration);const detail=document.createElement('small');detail.textContent=(route.distance/1000).toFixed(2)+' 公里 · A1:'+route.counts.A1+' A2:'+route.counts.A2;
   button.append(title,time,detail);button.addEventListener('click',()=>{strategy=key;render();});$('strategies').append(button);
  }
  $('chosenTitle').textContent=labels[strategy]+'路線';$('chosenSummary').textContent=minutes(selected.duration)+' · '+(selected.distance/1000).toFixed(2)+' 公里（引擎估計）';
  $('counts').replaceChildren();for(const [label,value] of [['A1',selected.counts.A1],['A2',selected.counts.A2],['通報',selected.counts.report]]){const span=document.createElement('span');span.textContent=label+': '+value;$('counts').append(span);}
  $('roadStatus').textContent=evidence?.status==='missing_evidence'||!evidence?'缺少道路核對資料，不能進入正式導航。':'道路仍待人工核對，不能視為白牌合法路線。';
  const flagged=evidence?.roads?.filter(road=>road.flags.length).length||0;
  $('roadDetails').textContent=evidence?.roads?evidence.roads.length+' 個道路段，'+flagged+' 個含橋梁、特殊用途或其他待核對資訊；沒有完成道路合法性查核。':'沒有可用的逐段道路證據。';
  const sample=selectedRoad?.riskSample||[],ambiguous=sample.filter(p=>p.status!=='provisional_way_match').length;
  $('riskDetails').textContent='本行程最快路線抽樣 '+sample.length+' 個 A1 位置，'+ambiguous+' 個未能明確對應道路。這不是全市或所有候選的核對結果。';
  $('sourceDetails').textContent='路線快照：'+snapshot.retrievedAt.slice(0,10)+'；歷史資料版本：'+snapshot.historyVersion+'。資料缺少事故日期及事件 ID，不能推算事故率。';
  draw(current.candidates.find(route=>route.id===selected.id));
 }
 async function start(){try{
  const responses=await Promise.all([fetch('/route-snapshot.json'),fetch('/road-snapshot.json')]);if(responses.some(r=>!r.ok))throw Error('snapshot_unavailable');
  [snapshot,roads]=await Promise.all(responses.map(r=>r.json()));
  if(!Array.isArray(snapshot.results)||!snapshot.results.length||!Array.isArray(roads.results))throw Error('invalid_snapshot');
  for(const group of snapshot.results){
   if(!group.candidates?.length||!group.selection||!Object.keys(labels).every(k=>group.candidates.some(route=>route.id===group.selection[k]?.id)))throw Error('invalid_selection');
   for(const route of group.candidates)if(!Number.isFinite(route.duration)||!Number.isFinite(route.distance)||!route.counts||!Array.isArray(route.coordinates)||route.coordinates.length<2||route.coordinates.some(p=>!Array.isArray(p)||p.length<2||!p.every(Number.isFinite)))throw Error('invalid_route');
  }
  $('caseSelect').replaceChildren();snapshot.results.forEach((group,i)=>{const option=document.createElement('option');option.value=String(i);option.textContent=group.name;$('caseSelect').append(option);});
  current=snapshot.results[0];$('caseSelect').disabled=false;$('caseSelect').addEventListener('change',()=>{current=snapshot.results[Number($('caseSelect').value)];render();});render();$('review').hidden=false;
 }catch{$('state').textContent='研究快照無法載入。請重新啟動本機驗證工具，正式網站不受影響。';$('review').hidden=true;$('caseSelect').disabled=true;}}
 start();
})();
