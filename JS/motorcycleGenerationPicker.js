(function(root){
 const el=id=>document.getElementById(id),dialog=el('generationDialog'),registry=root.MotorcycleGenerations;
 let pending=null,active=null;
 function finish(result){const resolve=pending;pending=null;active=null;dialog.close();resolve?.(result);}
 function choose({brand,model,age,saving=false}){
  const bike=registry.resolve(brand,model);if(!bike)return Promise.resolve({model});
  if(pending)finish(null);active=bike;
  const suggested=bike.choice||registry.suggest(bike.group,age);
  el('generationConfirm').textContent=saving?'確認並儲存設定':'確認車款';
  el('generationTitle').textContent='你的'+bike.group.name+'是哪一'+(bike.group.usesYears?'款':'代')+'？';
  el('generationHint').textContent=bike.choice?'保留你之前的選擇，也可以依外觀更正。':suggested?'依車齡先選「'+suggested.label+'」，僅供參考，請核對外觀。':'選擇符合你的機車；不確定也可以稍後設定。';
  const choices=el('generationChoices');choices.replaceChildren();
  let earlier=null;
  for(const choice of [...bike.group.choices].reverse()){
   const card=document.createElement('label'),input=document.createElement('input'),picture=document.createElement('span'),title=document.createElement('strong'),meta=document.createElement('small');
   card.className='generation-card'+(choice.image?'':' missing');input.type='radio';input.name='motorcycleGeneration';input.value=choice.id;input.setAttribute('aria-label',choice.label);input.checked=choice===suggested;
   picture.className='generation-picture'+(choice.transparent?' transparent':'');
   const outline=el('profileMotorcyclePlaceholder').cloneNode(true);outline.removeAttribute('id');outline.removeAttribute('hidden');outline.setAttribute('aria-label','車款參考圖待補');picture.append(outline);
   if(choice.image){const image=document.createElement('img');image.alt=bike.group.name+' '+choice.label+' 參考圖';image.src=choice.image;image.loading='lazy';image.onload=()=>{outline.setAttribute('hidden','');};image.onerror=()=>{image.hidden=true;outline.removeAttribute('hidden');};picture.append(image);}
   title.textContent=choice.label;meta.textContent=choice.note||(choice.since?choice.since+' 年起':'早期車款')+(choice.image?'':' · 參考圖待補');
   card.append(input,picture,title,meta);
   if(choice.earlier){
    if(!earlier){const details=document.createElement('details'),summary=document.createElement('summary');details.className='generation-earlier';summary.textContent=bike.group.earlierLabel||'較早車款';earlier=document.createElement('div');earlier.className='generation-earlier-options';details.append(summary,earlier);choices.append(details);}
    earlier.append(card);if(choice===suggested)earlier.parentElement.open=true;
   }else choices.append(card);
  }
  const sync=()=>{el('generationConfirm').disabled=!choices.querySelector('input:checked');};sync();choices.onchange=sync;
  dialog.showModal();return new Promise(resolve=>{pending=resolve;});
 }
 el('generationForm').addEventListener('submit',event=>{event.preventDefault();const choice=active?.group.choices.find(c=>c.id===el('generationChoices').querySelector('input:checked')?.value);if(choice)finish({model:registry.value(active.group,choice),label:choice.label});});
 el('generationLater').addEventListener('click',()=>{if(active)finish({model:registry.value(active.group,null),label:'稍後設定'});});
 el('generationCancel').addEventListener('click',()=>finish(null));
 dialog.addEventListener('cancel',event=>{event.preventDefault();finish(null);});
 dialog.addEventListener('close',()=>{if(pending)finish(null);});
 root.GenerationPicker={choose,cancel:()=>finish(null)};
})(window);
