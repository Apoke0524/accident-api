/* 高雄機車安全預警系統 - 核心追蹤與預警邏輯 (正式版 + 扇形雷達升級版 + 語音與預測修正版)
   包含：GPS追蹤、斷訊預測、天氣動態調整、扇形碰撞演算法、語音預警
*/

let lastGpsTime = 0;
let currentLat = 0;
let currentLng = 0;
let currentSpeed = 0;   
let currentHeading = 0; 
let wakeLock = null;
let updateCount = 0;    
let gpsWatchId = null;

// 天氣與熱點防連扣變數
let isRaining = false;
let lastWeatherCheck = 0;
let lastAlertedHotspot = null;  
let lastHotspotAlertTime = 0;   

// 👉 確保開始語音講完後，才開始播其他語音
window.welcomeVoiceDone = false; 
document.addEventListener('click', function unlockAlerts() {
    setTimeout(() => { window.welcomeVoiceDone = true; }, 4000);
}, { once: true }); 

async function requestWakeLock() {
    try {
        if ('wakeLock' in navigator) {
            wakeLock = await navigator.wakeLock.request('screen');
            document.addEventListener('visibilitychange', async () => {
                if (wakeLock !== null && document.visibilityState === 'visible') {
                    wakeLock = await navigator.wakeLock.request('screen');
                }
            });
        }
    } catch (err) { console.warn('螢幕喚醒鎖失敗:', err); }
}

// ==========================================
// 🌦️ 0. 動態天氣檢查 (使用免費 Open-Meteo API)
// ==========================================
async function checkWeather(lat, lng) {
    const now = Date.now();
    // 限制每 10 分鐘 (600000 毫秒) 才戳一次 API，避免浪費資源
    if (now - lastWeatherCheck < 600000) return;
    
    try {
        const response = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current_weather=true`);
        const data = await response.json();
        
        if (data && data.current_weather) {
            const weatherCode = data.current_weather.weathercode;
            // 依據 WMO 天氣代碼：大於等於 50 通常代表有毛毛雨、陣雨或大雨
            isRaining = (weatherCode >= 50); 
            lastWeatherCheck = now;
            
            console.log(`🌦️ 天氣更新：當前狀態為 ${isRaining ? '下雨 (速限60, 反應3s)' : '晴天/陰天 (速限70, 反應2.5s)'} (氣象代碼: ${weatherCode})`);
        }
    } catch (err) {
        console.error("氣象 API 獲取失敗，預設為晴天模式:", err);
        isRaining = false;
    }
}

// ==========================================
// 🛠️ 輔助數學函式：計算兩點之間的方位角 (Bearing)
// ==========================================
function getBearing(lat1, lng1, lat2, lng2) {
    const toRad = Math.PI / 180;
    const toDeg = 180 / Math.PI;

    const dLng = (lng2 - lng1) * toRad;
    const rLat1 = lat1 * toRad;
    const rLat2 = lat2 * toRad;

    const y = Math.sin(dLng) * Math.cos(rLat2);
    const x = Math.cos(rLat1) * Math.sin(rLat2) -
              Math.sin(rLat1) * Math.cos(rLat2) * Math.cos(dLng);

    let bearing = Math.atan2(y, x) * toDeg;
    return (bearing + 360) % 360; 
}

// ==========================================
// 🛠️ 輔助數學函式：計算兩個角度的最小差值
// ==========================================
function getAngleDiff(angle1, angle2) {
    let diff = Math.abs(angle1 - angle2) % 360;
    return diff > 180 ? 360 - diff : diff;
}

// ==========================================
// 🎯 1. 碰撞風險演算法 (靜態事故熱點) - 扇形雷達版
// ==========================================
window.checkCollisionRisk = function(lat, lng, heading) {
    if (!window.accidentPoints || window.accidentPoints.length === 0) return false;

    // 🛠️ 修正一：加上 TTS 語音播報的緩衝時間 (預設播報約需 2 秒)
    const voiceDelay = 2.0;
    const reactionTime = (isRaining ? 3.0 : 2.5) + voiceDelay;
    
    // 🛠️ 修正一：保底距離從 30 提高到 60 公尺，確保低速也有足夠時間聽完語音
    let warningDist = Math.max(currentSpeed * reactionTime, 60); 
    
    // 扇形雷達視角：左右各容許 45 度 (代表前方 90 度的扇形範圍)
    const VIEW_ANGLE = 45; 

    for (let point of window.accidentPoints) {
        let dist = map.distance([lat, lng], [point.lat, point.lng]);
        
        if (dist < warningDist) {
            
            // 時速大於 5 km/h (約 1.38 m/s) 才嚴格檢查角度，避免靜止時 GPS 亂飄
            if (currentSpeed > 1.38) { 
                let targetBearing = getBearing(lat, lng, point.lat, point.lng);
                let angleDiff = getAngleDiff(heading, targetBearing);
                
                // 如果夾角大於容許視角，代表熱點不在前方，直接跳過！
                if (angleDiff > VIEW_ANGLE) {
                    continue; 
                }
            }

            const now = Date.now();
            
            // 同一條路防連扣機制 (距離小於 500 公尺，且 60 秒內不重複提醒)
            if (lastAlertedHotspot) {
                let distFromLastHotspot = map.distance([point.lat, point.lng], [lastAlertedHotspot.lat, lastAlertedHotspot.lng]);
                if (distFromLastHotspot < 500 && (now - lastHotspotAlertTime < 60000)) {
                    return false; 
                }
            }

            console.log(`⚠️ 進入事故熱點！距離: ${Math.round(dist)}m, 方向符合`);
            
            lastAlertedHotspot = { lat: point.lat, lng: point.lng };
            lastHotspotAlertTime = now;
            
            return true; 
        }
    }
    return false;
};

// =====================================
// 📢 2. 判斷是否需要發出語音警報
// =====================================
function checkAndPlayAlerts() {
    // 開場語音還沒播完前，不檢查警報
    if (!window.welcomeVoiceDone) return;

    // 預設速限依據天氣判斷
    let currentRoadSpeedLimit = isRaining ? 60 : 70; 

    // 條件A：動態測速照相速限判斷
    if (typeof speedCameras !== 'undefined' && typeof map !== 'undefined') {
        for (let cam of speedCameras) {
            let dist = map.distance([currentLat, currentLng], [cam.lat, cam.lng]);
            if (dist < 300) { 
                currentRoadSpeedLimit = cam.limit; 
                break; 
            }
        }
    }

    const speedLimitMS = (currentRoadSpeedLimit / 3.6) + 1; 

    // 條件B：超速警告
    if (currentSpeed > speedLimitMS) {
        if (typeof window.playWarningVoice === 'function') {
            window.playWarningVoice('over_speed');
        }
    }

    // 條件C：事故熱點警告
    if (typeof window.checkCollisionRisk === 'function') {
        if (window.checkCollisionRisk(currentLat, currentLng, currentHeading)) {
            if (typeof window.playWarningVoice === 'function') {
                window.playWarningVoice('accident_hotspot');
            }
        }
    }

    // 條件D：民眾即時通報警告 (加入扇形視角判斷)
    if (typeof window.userReportedData !== 'undefined' && window.userReportedData.length > 0) {
        
        // 🛠️ 修正一：同樣為民眾通報加上 TTS 緩衝時間與提高保底距離
        const voiceDelay = 2.0;
        const reactionTime = (isRaining ? 3.0 : 2.5) + voiceDelay;
        let reportWarningDist = Math.max(currentSpeed * reactionTime, 60); 
        
        const VIEW_ANGLE = 45;
        
        for (let report of window.userReportedData) {
            let dist = map.distance([currentLat, currentLng], [report.lat, report.lng]);
            
            if (dist < reportWarningDist) {
                // 通報點也要在前方才警告
                if (currentSpeed > 1.38) {
                    let targetBearing = getBearing(currentLat, currentLng, report.lat, report.lng);
                    let angleDiff = getAngleDiff(currentHeading, targetBearing);
                    if (angleDiff > VIEW_ANGLE) {
                        continue; // 不在前方，跳過
                    }
                }

                if (typeof window.playWarningVoice === 'function') {
                    window.playWarningVoice('user_report');
                }
                break; 
            }
        }
    }
}

// =====================================
// 🛰️ 3. 真實 GPS 追蹤與地圖渲染
// =====================================
function startTracking() {
    const statusDiv = document.getElementById('status');

    gpsWatchId = navigator.geolocation.watchPosition((pos) => { 
        const coords = pos.coords;
        latestPosition = pos; 
        
        currentLat = coords.latitude;
        currentLng = coords.longitude;
        currentSpeed = coords.speed || 0;       
        currentHeading = coords.heading || 0;   
        lastGpsTime = Date.now();               

        checkWeather(currentLat, currentLng);
        checkAndPlayAlerts();

        if (typeof userMarker === 'undefined' || !userMarker) { 
            userMarker = L.marker([currentLat, currentLng], { 
                icon: motoIcon,
                rotationAngle: currentHeading
            }).addTo(map); 
            map.flyTo([currentLat, currentLng], 17); 
        } else {
            userMarker.setLatLng([currentLat, currentLng]);
            if (typeof userMarker.setRotationAngle === 'function') {
                userMarker.setRotationAngle(currentHeading);
            }
        }
        
        if (typeof isFollowMode !== 'undefined' && isFollowMode) {
            map.panTo([currentLat, currentLng]);
        }
    }, (err) => { 
        console.warn('GPS 錯誤:', err); 
        if(err.code === 1 && statusDiv) statusDiv.innerHTML = "❌ 請允許定位權限";
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 });

    // GPS 預測與斷訊處理
    setInterval(() => {
        updateCount++;
        if (!lastGpsTime) return;

        const now = Date.now();
        const deltaTime = (now - lastGpsTime) / 1000; 
        const displaySpeed = Math.round(currentSpeed * 3.6); 

        const weatherText = isRaining ? "🌧️ 雨天模式" : "☀️ 晴天模式";

        if (!statusDiv) return;

        if (deltaTime < 1.0) {
            statusDiv.style.backgroundColor = (typeof isFollowMode !== 'undefined' && isFollowMode) ? "rgba(232, 245, 233, 0.95)" : "rgba(232, 240, 254, 0.95)";
            statusDiv.innerHTML = `[#${updateCount}] ${(typeof isFollowMode !== 'undefined' && isFollowMode) ? "中心鎖定" : "自由瀏覽"} | ${weatherText}<br>時速: ${displaySpeed} km/h (📍 真實定位中)`;
        } 
        else if (deltaTime >= 1.0 && deltaTime <= 3.0) {
            statusDiv.style.backgroundColor = "#fff3cd";
            statusDiv.innerHTML = `[#${updateCount}] ${(typeof isFollowMode !== 'undefined' && isFollowMode) ? "中心鎖定" : "自由瀏覽"} | ${weatherText}<br>時速: ${displaySpeed} km/h (🚀 預測代打中)`;

            if (currentSpeed > 0) {
                const distanceMoved = currentSpeed * 0.1; 
                const radHeading = currentHeading * (Math.PI / 180);
                const R = 6378137; 
                const deltaLat = (distanceMoved * Math.cos(radHeading)) / R;
                const deltaLng = (distanceMoved * Math.sin(radHeading)) / (R * Math.cos(currentLat * (Math.PI / 180)));

                currentLat += deltaLat * (180 / Math.PI);
                currentLng += deltaLng * (180 / Math.PI);

                if (typeof userMarker !== 'undefined' && userMarker) {
                    userMarker.setLatLng([currentLat, currentLng]);
                    if (typeof userMarker.setRotationAngle === 'function') userMarker.setRotationAngle(currentHeading);
                } 
                if (typeof isFollowMode !== 'undefined' && isFollowMode) map.panTo([currentLat, currentLng], { animate: false }); 
                
                // 🛠️ 修正二：將判斷警報的邏輯加入預測迴圈中，確保不被真實 GPS 延遲拖累
                checkAndPlayAlerts(); 
            }
        } 
        else {
            statusDiv.style.backgroundColor = "#f8d7da";
            statusDiv.innerHTML = `[#${updateCount}] ⚠️ GPS 訊號遺失 (超過3秒)<br>停止推算...`;
        }
    }, 100); 
}

// 啟動系統
requestWakeLock();
if (typeof loadAccidentData === 'function') loadAccidentData();
startTracking();