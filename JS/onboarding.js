(function(root){
    'use strict';
    const el=id=>document.getElementById(id),dialog=el('onboardingDialog'),card=el('onboardingCard'),spotlight=el('onboardingSpotlight');
    const steps=[
        {target:'#accountAvatar',icon:'◎',title:'你的個人檔案',text:'更換頭貼、暱稱，也能設定機車與油耗。'},
        {target:'#placeSearch',icon:'⌕',title:'想去哪裡？',text:'搜尋地點，選擇路線後就能開始導航。'},
        {target:'#reportBtn',icon:'✎',title:'分享現場路況',text:'停妥後通報道路狀況，讓下一位騎士知道。'},
        {target:'#layersBtn',icon:'◉',title:'看懂地圖上的點',text:'查看 A1、A2 與民眾通報，也能切換圖層。'},
        {target:'.leaflet-control-zoom',icon:'＋',title:'地圖看近、看遠',text:'用 ＋／− 調整大小，看看附近或整段路。'},
        {target:'#locationControl',icon:'⌖',title:'回到你的位置',text:'點一下回到目前位置；請允許瀏覽器定位。'}
    ];
    const seenInMemory=new Set();
    let owner=null,index=0,timer=null,frame=null,returnFocus=null;
    const key=id=>'rider-guide:v1:'+id;
    function seen(id){try{return seenInMemory.has(id)||root.localStorage.getItem(key(id))==='done';}catch{return seenInMemory.has(id);}}
    function remember(){if(!owner)return;seenInMemory.add(owner);try{root.localStorage.setItem(key(owner),'done');}catch{/* Browsing remains available when storage is disabled. */}}
    function clearScheduled(){root.clearTimeout(timer);timer=null;if(frame!==null)root.cancelAnimationFrame(frame);frame=null;}
    function stop(){clearScheduled();owner=null;if(dialog.open)dialog.close();spotlight.hidden=true;}
    function finish(){remember();stop();const target=returnFocus;returnFocus=null;if(target?.isConnected&&target.getBoundingClientRect().width)target.focus();}
    function position(){
        frame=null;if(!dialog.open)return;
        if(root.currentAccount?.id!==owner||!root.systemStarted){stop();return;}
        const bounds=dialog.getBoundingClientRect(),width=bounds.width,height=bounds.height;
        const target=document.querySelector(steps[index].target),rect=target?.getBoundingClientRect();
        const visible=rect&&rect.width>0&&rect.height>0&&rect.bottom>0&&rect.top<height;
        spotlight.hidden=!visible;
        const clamp=(n,min,max)=>Math.max(min,Math.min(n,Math.max(min,max)));
        if(visible){
            const left=clamp(rect.left-6,6,width-6),top=clamp(rect.top-6,6,height-6);
            Object.assign(spotlight.style,{left:left+'px',top:top+'px',width:Math.max(0,Math.min(rect.right+6,width-6)-left)+'px',height:Math.max(0,Math.min(rect.bottom+6,height-6)-top)+'px'});
        }
        const cardHeight=card.getBoundingClientRect().height,cardWidth=card.getBoundingClientRect().width;
        let top=(height-cardHeight)/2,left=(width-cardWidth)/2;
        if(visible){
            left=clamp(rect.left+rect.width/2-cardWidth/2,16,width-cardWidth-16);
            const above=rect.top-18-cardHeight,below=rect.bottom+18;
            top=index<3?below:above;
            if(top<16||top+cardHeight>height-16)top=above>=16?above:below;
            if(above<16&&below+cardHeight>height-16){
                // A short landscape viewport has more room beside the control.
                if(rect.left-18-cardWidth>=16){left=rect.left-18-cardWidth;top=rect.top+rect.height/2-cardHeight/2;}
                else if(rect.right+18+cardWidth<=width-16){left=rect.right+18;top=rect.top+rect.height/2-cardHeight/2;}
            }
            top=clamp(top,16,height-cardHeight-16);
        }
        card.style.left=left+'px';card.style.top=top+'px';
    }
    function schedulePosition(){if(dialog.open&&frame===null)frame=root.requestAnimationFrame(position);}
    function render(){
        const step=steps[index];el('onboardingProgress').textContent=(index+1)+' / '+steps.length;
        el('onboardingTitle').textContent=step.title;el('onboardingDescription').textContent=step.text;el('onboardingIcon').textContent=step.icon;
        el('onboardingBack').hidden=index===0;
        el('onboardingNext').textContent=index===steps.length-1?'開始使用 ✓':'繼續 →';
        card.querySelectorAll('.guide-progress i').forEach((dot,i)=>dot.classList.toggle('is-current',i<=index));
        position();el('onboardingNext').focus();
    }
    function start(force=false){
        const id=root.currentAccount?.id;
        if(!id||!root.systemStarted||dialog.open||(!force&&seen(id)))return;
        // Do not interrupt account security, navigation or an unfinished report.
        if(document.querySelector('dialog[open]')||!el('routePanel').hidden||el('reportModal').style.display!=='none')return;
        owner=id;index=0;returnFocus=el('accountAvatar');spotlight.hidden=false;dialog.showModal();render();
    }
    function maybeStart(){clearScheduled();const id=root.currentAccount?.id;if(!id||seen(id))return;timer=root.setTimeout(()=>{timer=null;if(root.currentAccount?.id===id)start();},250);}
    el('onboardingNext').addEventListener('click',()=>{if(index===steps.length-1)finish();else{index++;render();}});
    el('onboardingBack').addEventListener('click',()=>{if(index>0){index--;render();}});
    el('onboardingSkip').addEventListener('click',finish);
    dialog.addEventListener('cancel',event=>{event.preventDefault();finish();});
    dialog.addEventListener('close',()=>{clearScheduled();owner=null;});
    el('restartGuideBtn').addEventListener('click',()=>{root.closeAccount?.();start(true);});
    root.addEventListener('resize',schedulePosition);root.visualViewport?.addEventListener('resize',schedulePosition);
    root.Onboarding={maybeStart,stop};
})(window);
