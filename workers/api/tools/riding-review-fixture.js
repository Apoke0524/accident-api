// Only injected by the isolated review server with --riding-fixtures.
(function(){
    let sequence=0,requests=0,enabled=true;
    const watches=new Map();
    let coords={latitude:22.7333,longitude:120.2855,speed:20/3.6,heading:270,accuracy:5};
    function publish(){if(enabled)for(const watch of watches.values())watch.success({coords:{...coords},timestamp:Date.now()});}
    Object.defineProperty(navigator,'geolocation',{value:{
        watchPosition(success,error){const id=++sequence;requests++;watches.set(id,{success,error});setTimeout(publish,100);return id;},
        clearWatch(id){watches.delete(id);}
    }});
    setInterval(publish,1000);
    document.addEventListener('DOMContentLoaded',()=>{
        const panel=document.createElement('details');panel.id='ridingReview';
        panel.style.cssText='position:fixed;bottom:85px;left:12px;z-index:3000;background:white;border-radius:12px;padding:10px;max-width:calc(100vw - 40px);font-size:12px;box-shadow:0 2px 12px #233b5430';
        const summary=document.createElement('summary');summary.textContent='隔離 GPS 測試工具';panel.append(summary);
        const log=document.createElement('output');log.id='ridingReviewLog';log.style.cssText='display:block;white-space:pre-line;margin:8px 0';panel.append(log);
        const choices=[['向西 20',20,270,5],['停車／北向 0',0,0,5],['巡航 50',50,270,5],['中速 35',35,270,5],['速度未知',null,0,5],['方向未知',20,null,5],['誤差 100',20,0,100]];
        for(const [label,speed,heading,accuracy]of choices){
            const button=document.createElement('button');button.textContent=label;
            button.style.cssText='padding:8px;margin:2px;font-size:12px';
            button.onclick=()=>{enabled=true;coords={...coords,speed:speed===null?null:speed/3.6,heading,accuracy};publish();};panel.append(button);
        }
        const lost=document.createElement('button');lost.textContent='失去訊號';lost.onclick=()=>enabled=false;panel.append(lost);
        const denied=document.createElement('button');denied.textContent='模擬拒絕';denied.onclick=()=>{enabled=false;for(const watch of watches.values())watch.error({code:1});};panel.append(denied);
        document.body.append(panel);
        setInterval(()=>{log.textContent=`定位請求 ${requests} · 作用中 ${watches.size}\n縮放 ${map.getZoom()} · ${window.isFollowMode?'跟隨':'手動瀏覽'}\n圖案 ${typeof riderMode==='undefined'?'尚未定位':riderMode} · 保留方向 ${typeof currentHeading==='undefined'?'—':currentHeading}°\n輸入速度 ${coords.speed===null?'未知':Math.round(coords.speed*3.6)} km/h`;},250);
    });
})();
