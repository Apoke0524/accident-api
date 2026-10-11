// Synthetic public-location samples for the LOCAL disposable review only.
(function(){
 let step=0,simulate=false;const watchers=new Map();let nextId=0;
 const position=()=>({timestamp:Date.now(),coords:{latitude:22.639263,longitude:120.303238+step*.00004,accuracy:5,speed:simulate?4:0,heading:simulate?90:null}});
 Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(ok){ok(position());},watchPosition(ok){const id=++nextId;watchers.set(id,ok);ok(position());return id;},clearWatch(id){watchers.delete(id);}}});
 Object.defineProperty(window,'DeviceMotionEvent',{configurable:true,value:{requestPermission:async()=>'granted'}});
 setInterval(()=>{if(simulate&&window.getNavigationState?.().active)step++;for(const ok of watchers.values())ok(position());},1000);
 setInterval(()=>{if(!simulate||!window.getNavigationState?.().active)return;const event=new Event('devicemotion');Object.defineProperties(event,{acceleration:{value:{x:.1,y:0,z:.02}},rotationRate:{value:{alpha:0,beta:.5,gamma:0}}});window.dispatchEvent(event);},40);
 document.addEventListener('DOMContentLoaded',()=>{
  const note=document.createElement('aside');note.id='ridePreviewBadge';note.style.cssText='position:fixed;left:16px;top:112px;z-index:9900;background:#fff;color:#203a4d;padding:6px 10px;border-radius:10px;font:11px system-ui;box-shadow:0 2px 10px #0002';
  note.style.bottom='auto';note.style.right='auto';note.style.width='auto';note.style.height='fit-content';
  note.append(document.createTextNode('隔離測試 · 模擬 GPS／動作／AI，資料不進 Neon '));const button=document.createElement('button');button.type='button';button.textContent='啟動模擬騎乘';button.onclick=()=>{simulate=!simulate;button.textContent=simulate?'停止模擬移動':'啟動模擬騎乘';};note.append(button);document.body.append(note);
  const style=document.createElement('style');style.textContent='body.route-planning-open #ridePreviewBadge{display:none}';document.head.append(style);
 });
})();
