/* 高雄機車安全預警系統 - 核心追蹤與預警邏輯 (正式版)
   包含：GPS追蹤、斷訊航位推算、動態天氣速限、扇形碰撞演算法、獨立冷卻語音預警
*/

let lastGpsTime = 0;
let currentLat = 0;
let currentLng = 0;
let currentSpeed = 0;   
let currentHeading = 0; 
let wakeLock = null;
let updateCount = 0;    
let gpsWatchId = null;

// 天氣與獨立冷卻機制狀態
let isRaining = false;
let currentWeatherCode = 0;
let lastWeatherCheck = 0;
let hotspotCooldowns = {};     // 記錄靜態熱點冷卻 (60秒)
let userReportCooldowns = {};  // 記錄民眾通報冷卻 (30秒)

// 確保開場語音完整播畢才解鎖後續警報
window.welcomeVoiceDone = false; 
document.addEventListener('click', function unlockAlerts() {
    setTimeout(() => { window.welcomeVoiceDone = true; }, 4000);
}, { once: true }); 

// 防止手機螢幕自動休眠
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
// 🌦️ 動態天氣檢查 (每10分鐘更新，影響系統速限與反應時間)
// ==========================================
async function checkWeather(lat, lng) {
    const now = Date.now();
    if (now - lastWeatherCheck < 600000) return;
    
    try {
        const response = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current_weather=true`);
        const data = await response.json();
        
        if (data && data.current_weather) {
            currentWeatherCode = data.current_weather.weathercode;
            isRaining = (currentWeatherCode >= 50); 
            lastWeatherCheck = now;
            console.log(`🌦️ 天氣更新：${isRaining ? '雨天' : '晴/陰天'} (代碼: ${currentWeatherCode})`);
        }
    } catch (err) {
        console.error("氣象 API 失敗，預設為晴天", err);
        isRaining = false;
    }
}

// ==========================================
// 🛠️ 空間幾何輔助函式 (方位角與夾角計算)
// ==========================================
function getBearing(lat1, lng1, lat2, lng2) {
    const toRad = Math.PI / 180;
    const toDeg = 180 / Math.PI;
    const dLng = (lng2 - lng1) * toRad;
    const rLat1 = lat1 * toRad;
    const rLat2 = lat2 * toRad;

    const y = Math.sin(dLng) * Math.cos(rLat2);
    const x = Math.cos(rLat1) * Math.sin(rLat2) - Math.sin(rLat1) * Math.cos(rLat2) * Math.cos(dLng);
    return (Math.atan2(y, x) * toDeg + 360) % 360; 
}

function getAngleDiff(angle1, angle2) {
    let diff = Math.abs(angle1 - angle2) % 360;
    return diff > 180 ? 360 - diff : diff;
}

// ==========================================
// 🎯 碰撞風險演算法 (扇形雷達與反應時間推算)
// ==========================================
window.checkCollisionRisk = function(lat, lng, heading) {
    if (!window.accidentPoints || window.accidentPoints.length === 0) return false;

    // 距離門檻 = (物理反應時間 + 語音播報所需2秒) * 當下時速。保底 60 公尺。
    const voiceDelay = 3.5;
    const reactionTime = (isRaining ? 3.0 : 2.5) + voiceDelay;
    let warningDist = Math.max(currentSpeed * reactionTime, 60); 
    const VIEW_ANGLE = 45; // 左右各45度，形成前方90度扇形偵測區
    const now = Date.now();

    for (let point of window.accidentPoints) {
        let dist = map.distance([lat, lng], [point.lat, point.lng]);
        
        if (dist < warningDist) {
            // 時速大於 5km/h (1.38 m/s) 時，嚴格要求熱點必須在車頭扇形視角內
            if (currentSpeed > 1.38) { 
                let targetBearing = getBearing(lat, lng, point.lat, point.lng);
                if (getAngleDiff(heading, targetBearing) > VIEW_ANGLE) continue; 
            }
            
            // 獨立冷卻機制：該座標 60 秒內不重複發報
            let pointKey = `${point.lat},${point.lng}`;
            if (hotspotCooldowns[pointKey] && (now - hotspotCooldowns[pointKey] < 60000)) continue; 

            console.log(`⚠️ 進入事故熱點！距離: ${Math.round(dist)}m`);
            hotspotCooldowns[pointKey] = now;
            return true; 
        }
    }
    return false;
};


function checkAndPlayAlerts() {
    // 💡 診斷 1：如果沒點擊螢幕，每 5 秒印出一次警告，提醒你要點擊！
    if (!window.welcomeVoiceDone) {
        if (updateCount % 50 === 0) console.warn("🔒 系統雷達已暫停：請在畫面上『任意點擊一次』解鎖語音！");
        return;
    }

    // 1. 動態速限決策 (天氣 vs 測速照相機)
    let currentRoadSpeedLimit = isRaining ? 60 : 70; 
    if (typeof speedCameras !== 'undefined' && typeof map !== 'undefined') {
        for (let cam of speedCameras) {
            if (map.distance([currentLat, currentLng], [cam.lat, cam.lng]) < 300) { 
                currentRoadSpeedLimit = cam.limit; 
                break; 
            }
        }
    }

    // 2. 觸發超速警告
    if (currentSpeed > (currentRoadSpeedLimit / 3.6) + 1) {
        if (typeof window.playWarningVoice === 'function') window.playWarningVoice('over_speed');
    }

    // 3. 觸發靜態事故熱點警告
    if (typeof window.checkCollisionRisk === 'function' && window.checkCollisionRisk(currentLat, currentLng, currentHeading)) {
        if (typeof window.playWarningVoice === 'function') window.playWarningVoice('accident_hotspot');
    }

    // 4. 觸發民眾即時通報警告
    if (typeof window.userReportedData !== 'undefined' && window.userReportedData.length > 0) {
        const now = Date.now();
        const reactionTime = (isRaining ? 3.0 : 2.5) + 2.0;
        let reportWarningDist = Math.max(currentSpeed * reactionTime, 60); 
        
        for (let report of window.userReportedData) {
            let rLat = report.lat || report.latitude;
            let rLng = report.lng || report.longitude;
            if (!rLat || !rLng) continue; 

            // 算出所有變數
            let dist = map.distance([currentLat, currentLng], [rLat, rLng]);
            let targetBearing = getBearing(currentLat, currentLng, rLat, rLng);
            let angleDiff = getAngleDiff(currentHeading, targetBearing);
            let reportKey = `${rLat},${rLng}`; 

            // 💡 診斷 2：只要進入範圍，絕對印出距離讓你確認！
            console.log(`[民眾雷達] 距離:${Math.round(dist)}m (門檻:${Math.round(reportWarningDist)}m) | 角度差:${Math.round(angleDiff)}°`);
            
            if (dist < reportWarningDist) {
                if (currentSpeed > 1.38 && angleDiff > 45) continue; 
                if (userReportCooldowns[reportKey] && (now - userReportCooldowns[reportKey] < 30000)) continue; 

                if (typeof window.playWarningVoice === 'function') {
                    console.log('🚨 成功觸發民眾通報語音：user_report');
                    window.playWarningVoice('user_report');
                    userReportCooldowns[reportKey] = now; 
                }
                break; 
            }
        }
    } else {
        // 💡 診斷 3：如果陣列真的是空的，印出警告
        if (updateCount % 50 === 0) console.warn("⚠️ 雷達未偵測到任何民眾通報資料 (陣列為空)");
    }
}

// =====================================
// 🛰️ 核心追蹤引擎 (真實 GPS + 斷訊航位推算)
// =====================================
function startTracking() {
    const statusDiv = document.getElementById('status');

    // 接收硬體 GPS 訊號
    gpsWatchId = navigator.geolocation.watchPosition((pos) => { 
        const coords = pos.coords;
        latestPosition = pos; 
        
        currentLat = coords.latitude;
        currentLng = coords.longitude;
        currentSpeed = coords.speed || 0;       
        
        // 停紅燈防禦：時速小於 1.8km/h 時鎖定車頭，防止風向標亂轉
        if (coords.heading !== null && !isNaN(coords.heading) && currentSpeed > 0.5) {
            currentHeading = coords.heading;
        } 
        lastGpsTime = Date.now();               

        checkWeather(currentLat, currentLng);
        checkAndPlayAlerts();

        // 渲染地圖圖標
        if (typeof userMarker === 'undefined' || !userMarker) { 
            userMarker = L.marker([currentLat, currentLng], { 
                icon: motoIcon, rotationAngle: currentHeading
            }).addTo(map); 
            map.flyTo([currentLat, currentLng], 17); 
        } else {
            userMarker.setLatLng([currentLat, currentLng]);
            if (typeof userMarker.setRotationAngle === 'function') userMarker.setRotationAngle(currentHeading);
        }
        
        if (typeof isFollowMode !== 'undefined' && isFollowMode) map.panTo([currentLat, currentLng]);
        
    }, (err) => { 
        console.warn('GPS 錯誤:', err); 
        if(err.code === 1 && statusDiv) statusDiv.innerHTML = "❌ 請允許定位權限";
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 });

    // 100ms 預測迴圈：處理 GPS 延遲與畫面平滑過渡
    setInterval(() => {
        updateCount++;
        if (!lastGpsTime || !statusDiv) return;

        const now = Date.now();
        const deltaTime = (now - lastGpsTime) / 1000; 
        const displaySpeed = Math.round(currentSpeed * 3.6); 

        // 動態天氣狀態文字
        let weatherText = "☀️ 晴天模式";
        if (currentWeatherCode >= 50) weatherText = "🌧️ 雨天模式";
        else if (currentWeatherCode >= 1 && currentWeatherCode <= 48) weatherText = "☁️ 陰天/多雲"; 

        if (deltaTime < 1.0) {
            statusDiv.style.backgroundColor = (typeof isFollowMode !== 'undefined' && isFollowMode) ? "rgba(232, 245, 233, 0.95)" : "rgba(232, 240, 254, 0.95)";
            statusDiv.innerHTML = `[#${updateCount}] ${(typeof isFollowMode !== 'undefined' && isFollowMode) ? "中心鎖定" : "自由瀏覽"} | ${weatherText}<br>時速: ${displaySpeed} km/h (📍 真實定位中)`;
        } 
        else if (deltaTime >= 1.0 && deltaTime <= 3.0) {
            // 啟動航位推算 (Dead Reckoning)
            statusDiv.style.backgroundColor = "#fff3cd";
            statusDiv.innerHTML = `[#${updateCount}] ${(typeof isFollowMode !== 'undefined' && isFollowMode) ? "中心鎖定" : "自由瀏覽"} | ${weatherText}<br>時速: ${displaySpeed} km/h (🚀 預測代打中)`;

            if (currentSpeed > 0) {
                const distanceMoved = currentSpeed * 0.1; 
                const radHeading = currentHeading * (Math.PI / 180);
                const R = 6378137; // 地球半徑
                
                currentLat += (distanceMoved * Math.cos(radHeading)) / R * (180 / Math.PI);
                currentLng += (distanceMoved * Math.sin(radHeading)) / (R * Math.cos(currentLat * (Math.PI / 180))) * (180 / Math.PI);

                if (typeof userMarker !== 'undefined' && userMarker) {
                    userMarker.setLatLng([currentLat, currentLng]);
                    if (typeof userMarker.setRotationAngle === 'function') userMarker.setRotationAngle(currentHeading);
                } 
                if (typeof isFollowMode !== 'undefined' && isFollowMode) map.panTo([currentLat, currentLng], { animate: false }); 
                
                checkAndPlayAlerts(); // 預測期間依然維持警報系統運作
            }
        } 
        else {
            // 防呆機制：超過3秒未收到真實訊號，停止盲目推算
            statusDiv.style.backgroundColor = "#f8d7da";
            statusDiv.innerHTML = `[#${updateCount}] ⚠️ GPS 訊號遺失 (超過3秒)<br>停止推算...`;
        }
    }, 100); 
}

// 系統初始化啟動
requestWakeLock();
if (typeof loadAccidentData === 'function') loadAccidentData();
startTracking();
