/* No network, storage, logging or scoring. A new run discards the old samples. */
const statusBox=document.getElementById('status'),resultBox=document.getElementById('result');
let tracker=null,watch=null,timer=null,active=false,issues=[],generation=0,stoppedAt=null;
const summary=()=>({...tracker.summary(active?performance.now():stoppedAt),issues});
function render(){if(tracker)resultBox.textContent=JSON.stringify(summary(),null,2);}
function motion(event){if(active)tracker.motionSample({acceleration:event.acceleration,rotationRate:event.rotationRate},performance.now());}
function visibility(){if(active)tracker.visibility(document.visibilityState);render();}
function stop(){
 generation++;if(active)stoppedAt=performance.now();active=false;window.removeEventListener('devicemotion',motion);document.removeEventListener('visibilitychange',visibility);
 if(watch!==null)navigator.geolocation.clearWatch(watch);watch=null;clearInterval(timer);timer=null;
 document.getElementById('start').disabled=false;document.getElementById('stop').disabled=true;
 document.getElementById('download').disabled=!tracker;render();
 if(tracker)statusBox.textContent='已停止；摘要只代表本次觀察，不證明可可靠評分。';
}
document.getElementById('start').addEventListener('click',async()=>{
 stop();const run=++generation;tracker=SensorQualityProbe.create();issues=[];stoppedAt=null;render();
 if(!isSecureContext){issues.push('insecure_context');statusBox.textContent='需要可信 HTTPS 或 localhost；不能在一般手機 HTTP 網址驗證。';render();return;}
 if(typeof DeviceMotionEvent==='undefined'){issues.push('motion_unsupported');statusBox.textContent='瀏覽器沒有動作感測介面。';render();return;}
 document.getElementById('start').disabled=true;
 try{
  // This call stays directly within the click gesture required by iOS.
  const result=typeof DeviceMotionEvent.requestPermission==='function'?await DeviceMotionEvent.requestPermission():'granted';
  if(run!==generation)return;
  if(result!=='granted'){issues.push('motion_permission_denied');stop();return;}
 }catch{if(run!==generation)return;issues.push('motion_permission_failed');stop();return;}
 active=true;tracker.visibility(document.visibilityState);
 window.addEventListener('devicemotion',motion);document.addEventListener('visibilitychange',visibility);
 document.getElementById('stop').disabled=false;document.getElementById('download').disabled=true;
 statusBox.textContent='正在本機觀察；沒有上傳座標或原始感測資料。';
 if(navigator.geolocation)watch=navigator.geolocation.watchPosition(p=>{
  if(active&&run===generation)tracker.gpsSample({coords:p.coords,timestamp:p.timestamp,receivedAt:Date.now()},performance.now());
 },()=>{if(active&&run===generation&&!issues.includes('gps_unavailable'))issues.push('gps_unavailable');}, {enableHighAccuracy:true,maximumAge:0,timeout:10000});
 else issues.push('gps_unsupported');
 timer=setInterval(render,1000);
});
document.getElementById('stop').addEventListener('click',stop);
document.getElementById('download').addEventListener('click',()=>{
 if(!tracker||active)return;
 const url=URL.createObjectURL(new Blob([JSON.stringify(summary(),null,2)],{type:'application/json'})),link=document.createElement('a');
 link.href=url;link.download='sensor-quality-summary.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
window.addEventListener('pagehide',stop);
