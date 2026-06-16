// JS/splashScreen.js
console.log("👉 splashScreen.js 檔案已成功載入！");

// 拔掉 DOMContentLoaded，因為腳本已經在 body 最底部，DOM 一定已經存在了
const splashScreen = document.getElementById('splash-screen');
const mainApp = document.getElementById('main-app'); 
const startAppBtn = document.getElementById('startAppBtn');
const voiceSelect = document.getElementById('splashVoiceSelect');

// 檢查有沒有抓到按鈕
if (!startAppBtn) {
    console.error("❌ 找不到 startAppBtn 按鈕，請檢查 HTML id！");
} else {
    console.log("✅ 成功抓到按鈕，已經綁定點擊事件！");
    
    // 綁定點擊事件
    startAppBtn.addEventListener('click', function() {
        console.log("🖱️ 按鈕被點擊了！");
        
        const selectedLang = voiceSelect ? voiceSelect.value : 'zh';

        if (typeof window.changeVoicePack === 'function') {
            window.changeVoicePack(selectedLang);
        } else {
            window.currentVoicePack = selectedLang;
        }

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

        // 顯示主程式
        if (mainApp) {
            mainApp.style.visibility = "visible";
            mainApp.style.pointerEvents = "auto";
            mainApp.style.opacity = "1";
        }

        setTimeout(() => {
            if (typeof map !== 'undefined' && map.invalidateSize) {
                map.invalidateSize();
            }
        }, 100);

        // 隱藏開場畫面
        if (splashScreen) {
            splashScreen.style.transition = "opacity 0.5s ease";
            splashScreen.style.opacity = "0";
            setTimeout(() => {
                splashScreen.style.display = "none";
            }, 500);
        }
    });
}