window.forceStartSystem=function(){
    if(window.systemStarted||!window.currentAccount?.id)return;
    window.systemStarted=true;
    window.welcomeVoiceDone=false;
    window.playWarningVoice('hello',{onFinished:()=>{window.welcomeVoiceDone=true;}}).then(started=>{
        if(!started)window.onVoiceBlocked?.();
    });
    const app=document.getElementById('main-app'),entrance=document.getElementById('splash-screen');
    app.style.visibility='visible';app.style.pointerEvents='auto';app.style.opacity='1';
    // A late animation timer must not hide the entrance after logout.
    entrance.style.display='none';
    window.isFollowMode=true;
    window.startTracking?.();
    setTimeout(()=>{if(typeof map!=='undefined')map.invalidateSize();},100);
};
