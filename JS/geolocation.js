/*  目前測試結果報告 : 
        1. 延遲已經解決沒有問題
        2. 精準度在大路上沒有問題，但遇到小巷時會產生1~15公尺偏移
    解決辦法 : 
        1. 付費Google API
        2. 放棄治療(當成未來展望也可以)
        3. 自己寫(Map Matching/Snap to Road)演算法(爆幹吃效能)
*/
/*
    靜止不動時系統會自己休息不去讀取信號，直到你移動(減少少效能浪費)
*/ 

let lastGpsTime = 0;
let currentLat = 0;
let currentLng = 0;
let currentSpeed = 0;   // 單位：公尺/秒 (m/s)
let currentHeading = 0; // 單位：角度 (0~360)
let wakeLock = null;

// 螢幕喚醒鎖
async function requestWakeLock() {
    try {
        if ('wakeLock' in navigator) {
            wakeLock = await navigator.wakeLock.request('screen');
            console.log('螢幕喚醒鎖已啟動，保持最高效能！');
            document.addEventListener('visibilitychange', async () => {
                if (wakeLock !== null && document.visibilityState === 'visible') {
                    wakeLock = await navigator.wakeLock.request('screen');
                }
            });
        }
    } catch (err) {
        console.warn('螢幕喚醒鎖失敗:', err);
    }
}

/* 自適應:若有抓到位置依照位置為主，抓不到用預測的 */
function startTracking() {
    const statusDiv = document.getElementById('status');

    navigator.geolocation.watchPosition((pos) => { 
        const coords = pos.coords;
        latestPosition = pos; 
        
        currentLat = coords.latitude;
        currentLng = coords.longitude;
        currentSpeed = coords.speed || 0;       
        currentHeading = coords.heading || 0;   
        lastGpsTime = Date.now();               

       if (!userMarker) { 
            // 第一次建立圖標時，順便把「初始車頭角度 (rotationAngle)」塞進去
            userMarker = L.marker([currentLat, currentLng], { 
                icon: motoIcon,
                rotationAngle: currentHeading // 👈 這裡加上角度
            }).addTo(map); 
            
            map.flyTo([currentLat, currentLng], 17); 
        } else {
            // 圖標已經存在時，除了更新經緯度，也要更新車頭角度
            userMarker.setLatLng([currentLat, currentLng]);
            
            // 確保旋轉套件有載入成功，才執行旋轉 (避免報錯)
            if (typeof userMarker.setRotationAngle === 'function') {
                userMarker.setRotationAngle(currentHeading); // 👈 更新角度
            }
        }
        
        if (isFollowMode) map.panTo([currentLat, currentLng]);
        
    }, (err) => { 
        console.warn('GPS 錯誤:', err); 
        if(err.code === 1) statusDiv.innerHTML = "❌ 請允許定位權限";
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 });

    //推算
    setInterval(() => {
        updateCount++;
        
        if (!lastGpsTime) {
            statusDiv.innerHTML = `[#${updateCount}] 🛰️ 正在搜尋 GPS...`;
            return;
        }

        const now = Date.now();
        const deltaTime = (now - lastGpsTime) / 1000; // 計算距離上次收到真實 GPS 過了幾秒
        const displaySpeed = Math.round(currentSpeed * 3.6); // 換算成時速 km/h


        // 自適應判斷
        if (deltaTime < 1.0) {
            //狀況 A：一秒內有更新 (完全信任真實數據)
            statusDiv.style.backgroundColor = isFollowMode ? "rgba(232, 245, 233, 0.95)" : "rgba(232, 240, 254, 0.95)";
            statusDiv.innerHTML = `[#${updateCount}] ${isFollowMode ? "中心鎖定" : "自由瀏覽"}<br>時速: ${displaySpeed} km/h (📍 真實定位中)`;
            return; 
        } 
        else if (deltaTime >= 1.0 && deltaTime <= 3.0) {
            //硬體慢了在 1~3 秒的容忍範圍
            // 預測演算法
            statusDiv.style.backgroundColor = "#fff3cd";
            statusDiv.innerHTML = `[#${updateCount}] ${isFollowMode ? "中心鎖定" : "自由瀏覽"}<br>時速: ${displaySpeed} km/h (🚀 預測代打中)`;

            // **演算法核心計算**
            if (currentSpeed > 0) {
                const distanceMoved = currentSpeed * 0.1; 
                const radHeading = currentHeading * (Math.PI / 180);
                const R = 6378137; 

                const deltaLat = (distanceMoved * Math.cos(radHeading)) / R;
                const deltaLng = (distanceMoved * Math.sin(radHeading)) / (R * Math.cos(currentLat * (Math.PI / 180)));

                currentLat += deltaLat * (180 / Math.PI);
                currentLng += deltaLng * (180 / Math.PI);

                if (userMarker)
                {
                    userMarker.setLatLng([currentLat, currentLng]);
                    userMarker.setRotationAngle(currentHeading);
                } 
                if (isFollowMode) map.panTo([currentLat, currentLng], { animate: false }); 
            }
        } 
        else {
            // 超過 3 秒沒訊號停止推算
            statusDiv.style.backgroundColor = "#f8d7da";
            statusDiv.innerHTML = `[#${updateCount}] ⚠️ GPS 訊號遺失 (超過3秒)<br>停止推算，等待重新連線...`;
        }

    }, 100); 
}

requestWakeLock();
if (typeof loadAccidentData === 'function') loadAccidentData();
startTracking();