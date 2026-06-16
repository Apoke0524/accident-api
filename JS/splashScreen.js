// JS/splashScreen.js
console.log("👉 splashScreen.js 檔案已成功載入！");

const splashScreen = document.getElementById('splash-screen');
const mainApp = document.getElementById('main-app'); 
const voiceSelect = document.getElementById('splashVoiceSelect');

// 💡 關鍵修復：把整個啟動流程包裝成全域函式，讓 HTML 的 onclick 可以精準呼叫！
window.forceStartSystem = function() {
    console.log("🖱️ 按鈕被點擊，forceStartSystem 成功執行！");
    
    // 1. 抓取選擇的語音包
    const selectedLang = voiceSelect ? voiceSelect.value : 'zh';

    if (typeof window.changeVoicePack === 'function') {
        window.changeVoicePack(selectedLang);
    } else {
        window.currentVoicePack = selectedLang;
    }

    // 2. 播放歡迎語音與解鎖音效權限
    const welcomeAudio = new Audio(`./alert/audio/${selectedLang}/hello.mp3`);
    welcomeAudio.volume = 1.0;
    
    welcomeAudio.play().then(() => {
        console.log(`🔓 語音解鎖成功！語言：${selectedLang}`);
        window.welcomeVoiceDone = false;
        setTimeout(() => { window.welcomeVoiceDone = true; }, 4000);
    }).catch(error => {
        console.warn("⚠️ 播放歡迎語音失敗，但系統繼續運行:", error);
        window.welcomeVoiceDone = true; 
    });

    // 3. 顯示主程式地圖介面
    if (mainApp) {
        mainApp.style.visibility = "visible";
        mainApp.style.pointerEvents = "auto";
        mainApp.style.opacity = "1";
    }

    // 重新計算地圖大小 (解決 Leaflet 在隱藏 div 中初始化會破圖的問題)
    setTimeout(() => {
        if (typeof map !== 'undefined' && map.invalidateSize) {
            map.invalidateSize();
        }
    }, 100);

    // 4. 淡出並隱藏開場畫面
    if (splashScreen) {
        splashScreen.style.transition = "opacity 0.5s ease";
        splashScreen.style.opacity = "0";
        setTimeout(() => {
            splashScreen.style.display = "none";
        }, 500);
    }
};