// 初始動畫 

window.addEventListener('load', () => {
    const splashScreen = document.getElementById('splash-screen');
    
    if (splashScreen) {
        setTimeout(() => {
            splashScreen.classList.add('splash-fade-out'); 
            
            setTimeout(() => {
                splashScreen.remove();
            }, 1500); 
             
        }, 2500); 
    }
});