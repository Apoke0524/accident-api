let currentVoicePack = 'zh';
let currentAudio = null;
const lastPlayedTimes = {};
const voiceQueue = [];
const voicePriorities = { hello: 4, user_report: 3, accident_hotspot: 2, over_speed: 1 };
let activeVoice = null;
let voiceAudio=null;
const getVoiceAudio=()=>voiceAudio||(voiceAudio=new Audio());
let primingGeneration=0;
window.prepareVoiceFromGesture=function(){
    if(activeVoice)return Promise.resolve(true);
    const generation=++primingGeneration;
    const audio=getVoiceAudio();audio.src=`./alert/audio/${currentVoicePack}/hello.mp3`;audio.muted=true;
    return new Promise(resolve=>{
        let settled=false;
        const finish=ok=>{
            if(settled)return;settled=true;clearTimeout(timer);
            if(generation===primingGeneration&&!activeVoice){audio.pause();audio.currentTime=0;audio.muted=false;}
            resolve(ok);
        };
        const timer=setTimeout(()=>finish(false),1500);
        try{Promise.resolve(audio.play()).then(()=>finish(true),()=>finish(false));}
        catch{finish(false);}
    });
};

// Each request resolves when playback starts, or false if it fails/expires.
// The queue rechecks relevance before playing so old road warnings are discarded.
window.playWarningVoice = function(alertType, options = {}) {
    const now = Date.now();
    if (activeVoice?.type === alertType || voiceQueue.some(item => item.type === alertType)) {
        return Promise.resolve(false);
    }
    if (alertType !== 'hello' && lastPlayedTimes[alertType] !== undefined
        && now - lastPlayedTimes[alertType] < 10000) return Promise.resolve(false);
    return new Promise(resolve => {
        voiceQueue.push({ type: alertType, options, resolve, expiresAt: now + 10000 });
        voiceQueue.sort((a, b) => (voicePriorities[b.type] || 0) - (voicePriorities[a.type] || 0));
        playNextVoice();
    });
};

function playNextVoice() {
    if (activeVoice) return;
    const request = voiceQueue.shift();
    if (!request) return;
    const now = Date.now();
    if (now >= request.expiresAt || (request.options.isRelevant && !request.options.isRelevant())
        || (request.type !== 'hello' && lastPlayedTimes[request.type] !== undefined
            && now - lastPlayedTimes[request.type] < 10000)) {
        request.resolve(false);
        request.options.onFinished?.();
        playNextVoice();
        return;
    }

    const audio = getVoiceAudio();
    ++primingGeneration;
    audio.src=`./alert/audio/${currentVoicePack}/${request.type}.mp3`;
    audio.muted=false;
    audio.volume = 1;
    currentAudio = audio;
    activeVoice = request;
    let finished = false;
    let started = false;
    let watchdog;
    const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(watchdog);
        audio.pause();
        audio.removeEventListener('ended', finish);
        audio.removeEventListener('error', fail);
        if (!started) request.resolve(false);
        currentAudio = null;
        activeVoice = null;
        request.options.onFinished?.();
        playNextVoice();
    };
    const fail = error => {
        console.warn(`語音播放失敗: ${request.type}`, error);
        finish();
        window.onVoiceBlocked?.();
    };
    audio.addEventListener('ended', finish);
    audio.addEventListener('error', fail);
    // Release the queue even if play() never settles or the media stalls.
    watchdog = setTimeout(() => fail(new Error('Audio start timeout')), 5000);
    try {
        Promise.resolve(audio.play()).then(() => {
            if (finished) return;
            started = true;
            lastPlayedTimes[request.type] = Date.now();
            request.resolve(true);
            clearTimeout(watchdog);
            watchdog = setTimeout(() => fail(new Error('Audio playback timeout')), 30000);
        }).catch(fail);
    } catch (error) {
        fail(error);
    }
}

window.changeVoicePack = function(packName) {
    if (['zh', 'tw', 'en'].includes(packName)) currentVoicePack = packName;
};

window.unlockAudio = function() {
    return window.playWarningVoice('hello');
};
window.stopVoicePlayback=function(){
    for(const request of voiceQueue.splice(0)){request.resolve(false);request.options.onFinished?.();}
    if(voiceAudio){voiceAudio.pause();voiceAudio.dispatchEvent(new Event('ended'));}
};
