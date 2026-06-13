// ==========================================
// 📝 JS/splashScreen.js - 更新為 Fade Out 退場
// ==========================================

window.addEventListener('load', () => {
    const splashScreen = document.getElementById('splash-screen');
    
    // 確保元素存在才執行，避免報錯
    if (splashScreen) {
        // 設定 2.5 秒後啟動「平滑淡化」的動畫
        setTimeout(() => {
            splashScreen.classList.add('splash-fade-out'); // 🌟 改用新的 class
            
            // 等淡出動畫播完後（因為我們 CSS 設定 1.5s 淡出，所以這裡等長一點），將元素移除
            setTimeout(() => {
                splashScreen.remove();
            }, 1500); // 這裡等 1.5 秒
            
        }, 2500); 
    }
});