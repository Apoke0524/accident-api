/* 高雄機車安全預警系統 - 核心追蹤與預警邏輯 (正式版)
   包含：GPS追蹤、斷訊航位推算、動態天氣速限、扇形碰撞演算法、獨立冷卻語音預警、視覺呼吸燈警報
*/
let lastGpsTime = 0;
let currentLat = 0;
let currentLng = 0;
let currentSpeed = 0;   
let currentHeading = 0; 
let wakeLock = null;
let updateCount = 0;    
let gpsWatchId = null;
let userMarker = null;
let latestPosition = null;
let routingControl = null;
window.isFollowMode = true;

// ==========================================
// 💡 新增：自動注入紅色邊緣呼吸燈 CSS 與控制函數
// ==========================================
const warningStyle = document.createElement('style');
warningStyle.innerHTML = `
    @keyframes redBreathing {
        0% { box-shadow: inset 10px 0 30px rgba(220, 53, 69, 0), inset -10px 0 30px rgba(220, 53, 69, 0); }
        50% { box-shadow: inset 40px 0 80px rgba(220, 53, 69, 0.6), inset -40px 0 80px rgba(220, 53, 69, 0.6); }
        100% { box-shadow: inset 10px 0 30px rgba(220, 53, 69, 0), inset -10px 0 30px rgba(220, 53, 69, 0); }
    }
    .screen-warning-overlay {
        position: fixed;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        pointer-events: none; /* 絕對不能阻擋手指操作地圖！ */
        z-index: 99999;
        opacity: 0;
        transition: opacity 0.3s ease-in-out;
    }
    .screen-warning-overlay.active {
        opacity: 1;
        animation: redBreathing 1.2s infinite ease-in-out;
    }
`;
document.head.appendChild(warningStyle);

window.warningTimeout = null;
window.triggerScreenWarning = function() {
    let overlay = document.getElementById('danger-breathing-overlay');
    // 如果尚未建立，自動在畫面上生成這層隱形防護罩
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'danger-breathing-overlay';
        overlay.className = 'screen-warning-overlay';
        document.body.appendChild(overlay);
    }
    
    // 啟動動畫
    overlay.classList.add('active');
    
    // 5 秒後自動熄滅 (時間可依據你的語音長度調整)
    if (window.warningTimeout) clearTimeout(window.warningTimeout);
    window.warningTimeout = setTimeout(() => {
        overlay.classList.remove('active');
    }, 3500); 
};


// 天氣與獨立冷卻機制狀態
let isRaining = false;
let currentWeatherCode = 0;
let lastWeatherCheck = 0;
let hotspotCooldowns = {};     // 記錄靜態熱點冷卻 (60秒)
let userReportCooldowns = {};  // 記錄民眾通報冷卻 (30秒)

// 確保開場語音完整播畢才解鎖後續警報
window.welcomeVoiceDone = false; 
const pendingAlerts = new Set();

function requestAlert(type, isRelevant, onStarted = () => {}) {
    if (pendingAlerts.has(type) || typeof window.playWarningVoice !== 'function') return;
    pendingAlerts.add(type);
    window.playWarningVoice(type, { isRelevant }).then(started => {
        if (started) onStarted();
    }).finally(() => pendingAlerts.delete(type));
}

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

function findCollisionRisk(lat, lng, heading) {
    if (!window.accidentPoints || window.accidentPoints.length === 0) return null;

    const voiceDelay = 3.7;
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
            return { point, key: pointKey };
        }
    }
    return null;
}

window.checkCollisionRisk = (lat, lng, heading) => Boolean(findCollisionRisk(lat, lng, heading));

function checkAndPlayAlerts() {
    if (!window.welcomeVoiceDone) {
        if (updateCount % 50 === 0) console.warn("🔒 請點擊『開始導航』，並等待歡迎語音播放完畢。");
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

    // Request hazards before overspeed; points enter cooldown only after playback starts.
    const risk = findCollisionRisk(currentLat, currentLng, currentHeading);
    if (risk) {
        requestAlert('accident_hotspot', () => {
            const currentRisk = findCollisionRisk(currentLat, currentLng, currentHeading);
            return currentRisk?.key === risk.key && Date.now() - lastGpsTime <= 3000;
        }, () => {
            hotspotCooldowns[risk.key] = Date.now();
            window.triggerScreenWarning();
        });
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

            let dist = map.distance([currentLat, currentLng], [rLat, rLng]);
            let targetBearing = getBearing(currentLat, currentLng, rLat, rLng);
            let angleDiff = getAngleDiff(currentHeading, targetBearing);
            let reportKey = `${rLat},${rLng}`; 
            
            if (dist < reportWarningDist) {
                if (currentSpeed > 1.38 && angleDiff > 45) continue; 
                if (userReportCooldowns[reportKey] && (now - userReportCooldowns[reportKey] < 30000)) continue; 

                if (typeof window.playWarningVoice === 'function') {
                    requestAlert('user_report', () => {
                        if (Date.now() - lastGpsTime > 3000) return false;
                        if (!window.userReportedData.some(item => `${item.lat || item.latitude},${item.lng || item.longitude}` === reportKey)) return false;
                        const distance = map.distance([currentLat, currentLng], [rLat, rLng]);
                        const angle = getAngleDiff(currentHeading, getBearing(currentLat, currentLng, rLat, rLng));
                        return distance < Math.max(currentSpeed * reactionTime, 60) && (currentSpeed <= 1.38 || angle <= 45);
                    }, () => {
                        userReportCooldowns[reportKey] = Date.now();
                        window.triggerScreenWarning();
                    });
                }
                break; 
            }
        }
    } else {
        if (updateCount % 50 === 0) console.warn("⚠️ 雷達未偵測到任何民眾通報資料 (陣列為空)");
    }
    if (currentSpeed > (currentRoadSpeedLimit / 3.6) + 1) {
        requestAlert('over_speed', () => Date.now() - lastGpsTime <= 3000
            && currentSpeed > (currentRoadSpeedLimit / 3.6) + 1);
    }
}

function startTracking() {
    const statusDiv = document.getElementById('status');

    gpsWatchId = navigator.geolocation.watchPosition((pos) => { 
        const coords = pos.coords;
        latestPosition = pos; 
        
        currentLat = coords.latitude;
        currentLng = coords.longitude;
        currentSpeed = coords.speed || 0;       
        
        if (coords.heading !== null && !isNaN(coords.heading) && currentSpeed > 0.5) {
            currentHeading = coords.heading;
        } 
        lastGpsTime = Date.now();               

        checkWeather(currentLat, currentLng);
        checkAndPlayAlerts();

        if (typeof userMarker === 'undefined' || !userMarker) { 
            userMarker = L.marker([currentLat, currentLng], { 
                icon: motoIcon, rotationAngle: currentHeading
            }).addTo(map); 
            map.flyTo([currentLat, currentLng], 17); 
        } else {
            userMarker.setLatLng([currentLat, currentLng]);
            if (typeof userMarker.setRotationAngle === 'function') userMarker.setRotationAngle(currentHeading);
        }
        
        if (typeof window.isFollowMode !== 'undefined' && window.isFollowMode) map.panTo([currentLat, currentLng]);
        
    }, (err) => { 
        console.warn('GPS 錯誤:', err); 
        if(err.code === 1 && statusDiv) statusDiv.innerHTML = "❌ 請允許定位權限";
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 });

    setInterval(() => {
        updateCount++;
        if (!lastGpsTime || !statusDiv) return;

        const now = Date.now();
        const deltaTime = (now - lastGpsTime) / 1000; 
        const displaySpeed = Math.round(currentSpeed * 3.6); 

        let weatherText = "☀️ 晴天模式";
        if (currentWeatherCode >= 50) weatherText = "🌧️ 雨天模式";
        else if (currentWeatherCode >= 1 && currentWeatherCode <= 48) weatherText = "☁️ 陰天/多雲"; 

        if (deltaTime < 1.0) {
            statusDiv.style.backgroundColor = (typeof window.isFollowMode !== 'undefined' && window.isFollowMode) ? "rgba(232, 245, 233, 0.95)" : "rgba(232, 240, 254, 0.95)";
            statusDiv.innerHTML = `[#${updateCount}] ${(typeof window.isFollowMode !== 'undefined' && window.isFollowMode) ? "中心鎖定" : "自由瀏覽"} | ${weatherText}<br>時速: ${displaySpeed} km/h (📍 真實定位中)`;
        } 
        else if (deltaTime >= 1.0 && deltaTime <= 3.0) {
            statusDiv.style.backgroundColor = "#fff3cd";
            statusDiv.innerHTML = `[#${updateCount}] ${(typeof window.isFollowMode !== 'undefined' && window.isFollowMode) ? "中心鎖定" : "自由瀏覽"} | ${weatherText}<br>時速: ${displaySpeed} km/h (🚀 預測代打中)`;

            if (currentSpeed > 0) {
                const distanceMoved = currentSpeed * 0.1; 
                const radHeading = currentHeading * (Math.PI / 180);
                const R = 6378137; 
                
                currentLat += (distanceMoved * Math.cos(radHeading)) / R * (180 / Math.PI);
                currentLng += (distanceMoved * Math.sin(radHeading)) / (R * Math.cos(currentLat * (Math.PI / 180))) * (180 / Math.PI);

                if (typeof userMarker !== 'undefined' && userMarker) {
                    userMarker.setLatLng([currentLat, currentLng]);
                    if (typeof userMarker.setRotationAngle === 'function') userMarker.setRotationAngle(currentHeading);
                } 
                if (typeof window.isFollowMode !== 'undefined' && window.isFollowMode) map.panTo([currentLat, currentLng], { animate: false }); 
                
                checkAndPlayAlerts(); 
            }
        } 
        else {
            statusDiv.style.backgroundColor = "#f8d7da";
            statusDiv.innerHTML = `[#${updateCount}] ⚠️ GPS 訊號遺失 (超過3秒)<br>停止推算...`;
        }
    }, 100); 
}

// 系統初始化啟動
requestWakeLock();
if (typeof loadAccidentData === 'function') loadAccidentData();
startTracking();
