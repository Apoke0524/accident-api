// JS/voiceAlert.js
let currentVoicePack = 'zh'; 
let currentAudio = null;
let lastPlayedTimes = {}; 

window.playWarningVoice = function(alertType) {
    const now = Date.now();
    
    // 如果有聲音在播，就不打斷
    if (currentAudio && !currentAudio.ended) return; 

    // 防連扣：同一種警報 10 秒內不重複播放
    if (lastPlayedTimes[alertType] && (now - lastPlayedTimes[alertType] < 10000)) return;

    // 動態讀取音檔路徑
    const audioSrc = `./alert/audio/${currentVoicePack}/${alertType}.mp3`;
    currentAudio = new Audio(audioSrc);
    currentAudio.volume = 1.0; 
    
    currentAudio.play().then(() => {
        lastPlayedTimes[alertType] = now; 
    }).catch(error => {
        console.warn(`尚未解鎖音效或找不到音檔: ${alertType}`, error);
    });
};

window.changeVoicePack = function(packName) {
    currentVoicePack = packName;
    console.log(`語言切換為: ${packName}`);
};

window.unlockAudio = function() {
    // 播放一個無聲音效來解鎖瀏覽器限制
    const silentAudio = new Audio('./alert/audio/zh/gps_weak.mp3'); 
    silentAudio.volume = 0; 
    silentAudio.play().then(() => {
        alert("🔓 語音預警系統已啟動！");
    }).catch(e => console.log("解鎖失敗", e));
};