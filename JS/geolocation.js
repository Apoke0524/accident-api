/* 高雄機車安全預警系統 - 核心追蹤與預警邏輯 (正式版)
   包含：GPS追蹤、速度縮放、動態天氣速限、扇形碰撞演算法、獨立冷卻語音預警、視覺呼吸燈警報
*/
let lastGpsTime = 0;
let currentLat = 0;
let currentLng = 0;
let currentSpeed = null;
let currentHeading = 0; 
let wakeLock = null;
let updateCount = 0;    
let gpsWatchId = null;
let gpsGeneration = 0;
let gpsStatusTimer = null;
let userMarker = null;
let latestPosition = null;
let latestUsable=false;
window.isFollowMode = true;
const ridingCamera=window.RidingCamera.create();
let riderMode=null,cameraZoom=null,noticeTimer=null;
function showLocationNotice(text){
    const notice=document.getElementById('locationNotice');if(!notice)return;
    clearTimeout(noticeTimer);notice.textContent=text;notice.hidden=false;
    noticeTimer=setTimeout(()=>{notice.hidden=true;},6000);
}
function displayRider(mode){
    if(!userMarker)return;
    if(mode!==riderMode){userMarker.setIcon(riderIcons[mode]);riderMode=mode;}
    userMarker.setRotationAngle?.(currentHeading);
}
function followPosition(force=false){
    if(!window.isFollowMode||!latestUsable||!latestPosition||Date.now()-lastGpsTime>3000)return;
    const coords=latestPosition.coords;
    if(!Number.isFinite(coords.accuracy)||coords.accuracy<0||coords.accuracy>50)return;
    window.followCameraUpdating=true;
    try{
        const zoom=cameraZoom??map.getZoom();
        if(force||map.getZoom()!==zoom)map.setView([currentLat,currentLng],zoom,{animate:false});
        else map.panTo([currentLat,currentLng],{animate:false});
    }finally{window.followCameraUpdating=false;}
}
window.followCurrentLocation=function(){
    window.isFollowMode=true;
    if(latestUsable&&latestPosition&&Date.now()-lastGpsTime<=3000&&Number.isFinite(latestPosition.coords.accuracy)&&latestPosition.coords.accuracy<=50){
        followPosition(true);
    }else if(gpsWatchId!==null&&!lastGpsTime&&document.getElementById('locationControl')?.dataset.locationState==='waiting'){
        showLocationNotice('正在等待定位，請允許瀏覽器取得位置。');
    }else startTracking();
};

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
const occupiedHotspots = new Set();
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
document.addEventListener?.('visibilitychange',()=>{if(gpsWatchId!==null&&document.visibilityState==='visible')requestWakeLock();});
async function requestWakeLock() {
    try {
        if ('wakeLock' in navigator) {
            wakeLock = await navigator.wakeLock.request('screen');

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
            let pointKey = point.id || `${point.lat},${point.lng}`;
            if (occupiedHotspots.has(pointKey)) continue;
            if (hotspotCooldowns[pointKey] && (now - hotspotCooldowns[pointKey] < 60000)) continue; 

            console.log(`⚠️ 進入事故熱點！距離: ${Math.round(dist)}m`);
            return { point, key: pointKey };
        } else if (dist > warningDist+40) occupiedHotspots.delete(point.id || `${point.lat},${point.lng}`);
    }
    return null;
}

window.checkCollisionRisk = (lat, lng, heading) => Boolean(findCollisionRisk(lat, lng, heading));

function alertPositionReady(){
    return !(Date.now()-lastGpsTime>3000 || (latestPosition && (!latestUsable || !Number.isFinite(currentSpeed) || !Number.isFinite(latestPosition.coords.accuracy) || latestPosition.coords.accuracy>50 || (currentSpeed>1.38 && (!Number.isFinite(latestPosition.coords.heading)||latestPosition.coords.heading<0||latestPosition.coords.heading>=360)))));
}

function checkAndPlayAlerts() {
    if(!alertPositionReady())return;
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
            return currentRisk?.key === risk.key && alertPositionReady();
        }, () => {
            for(const point of window.accidentPoints) {
                if(map.distance([risk.point.lat,risk.point.lng],[point.lat,point.lng])<=100) {
                    const key=point.id||`${point.lat},${point.lng}`;
                    hotspotCooldowns[key]=Date.now();
                    occupiedHotspots.add(key);
                }
            }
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
                        if (!alertPositionReady()) return false;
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
        requestAlert('over_speed', () => alertPositionReady()
            && currentSpeed > (currentRoadSpeedLimit / 3.6) + 1);
    }
}

function setLocationAppearance(state, title) {
    const card=document.getElementById('status');
    if(card?.dataset)card.dataset.locationState=state;
    const heading=document.getElementById('statusHeading');
    if(heading)heading.textContent=title;
    const control=document.getElementById('locationControl');
    if(control) {
        control.dataset.locationState=state;
        control.setAttribute('aria-label',title+'，按一下定位並回到目前位置');
        control.title=title+' · 點擊回到目前位置';
    }
}

function startTracking() {
    requestWakeLock();
    const statusDiv = document.getElementById('statusText') || document.getElementById('status');
    const button = document.getElementById('enableLocationBtn');
    const hint = document.getElementById('locationHint');
    const current = ++gpsGeneration;
    if (gpsWatchId !== null) navigator.geolocation?.clearWatch(gpsWatchId);
    gpsWatchId = null; lastGpsTime = 0; latestPosition = null;latestUsable=false;
    ridingCamera.invalidate();displayRider('dot');
    const fail = (code) => {
        if (current !== gpsGeneration) return;
        lastGpsTime = 0; latestPosition = null;latestUsable=false;
        ridingCamera.invalidate();displayRider('dot');
        const reasons = {
            1: ['定位未獲允許 · 語音預警暫停', '請檢查此網站的定位權限與系統定位服務；瀏覽環境也可能限制定位。若在內嵌瀏覽器無法啟用，請以 Chrome／Safari 開啟同一網址，再試一次。'],
            2: ['定位暫時無法取得 · 語音預警暫停', '請確認系統定位已開啟、移至 GPS 訊號較好的位置，再重試。'],
            3: ['定位等候逾時 · 語音預警暫停', '這次尚未取得位置，會繼續等待；也可以在訊號較好的位置重新定位。'],
            unsupported: ['此瀏覽器不支援定位 · 可瀏覽地圖', '請用支援定位的 Chrome／Safari 開啟。'],
            insecure: ['此連線無法啟用定位 · 可瀏覽地圖', '請使用網站的 HTTPS 網址開啟。'],
            policy: ['此瀏覽環境限制定位 · 可瀏覽地圖', '請以 Chrome／Safari 開啟同一網址，再啟用定位。']
        };
        const reason = reasons[code] || reasons[2];
        setLocationAppearance('blocked',reason[0].split(' · ')[0]);
        showLocationNotice(reason[0]+'；按定位鈕可重試。');
        if(statusDiv) statusDiv.textContent = '可瀏覽地圖 · 語音預警暫停';
        if(hint) hint.textContent = reason[1];
        if(button) { button.textContent = '重試'; button.setAttribute?.('aria-label','重新啟用定位'); }
    };
    if (!navigator.geolocation) { fail('unsupported'); return; }
    if (window.isSecureContext === false) { fail('insecure'); return; }
    const policy = document.permissionsPolicy || document.featurePolicy;
    if (policy?.allowsFeature && !policy.allowsFeature('geolocation')) { fail('policy'); return; }
    if(button) { button.textContent = '重新定位'; button.setAttribute?.('aria-label','重新定位'); }
    if(hint) hint.textContent = '請在瀏覽器允許此網站定位，並開啟系統定位服務。位置亦用於取得附近天氣。';
    setLocationAppearance('waiting','等待 GPS 定位');
    if(statusDiv) statusDiv.textContent = '等待位置更新 · 可先瀏覽地圖';

    gpsWatchId = navigator.geolocation.watchPosition((pos) => { 
        if (current !== gpsGeneration) return;
        if(button) button.textContent = '重新定位';
        if(hint) hint.textContent = '已取得位置。位置過期、誤差過大或移動方向不明時會暫停相關預警；可重新定位。';
        const coords=pos.coords,now=Date.now();
        window.RideCapture?.position(pos);
        const stale=Number.isFinite(pos.timestamp)&&(now-pos.timestamp>3000||pos.timestamp>now+1000);
        const state=stale?{usable:false,mode:'dot',heading:null,zoom:null}:ridingCamera.update(coords,now);
        latestPosition=pos;lastGpsTime=now;latestUsable=state.usable;
        currentSpeed=Number.isFinite(coords.speed)&&coords.speed>=0?coords.speed:null;
        if(!state.usable||stale){
            ridingCamera.invalidate();displayRider('dot');
            if(stale){lastGpsTime=0;latestPosition=null;setLocationAppearance('waiting','等待新的位置更新');}
            else setLocationAppearance('waiting','定位誤差較大');
            return;
        }
        currentLat=coords.latitude;currentLng=coords.longitude;
        window.onNavigationPosition?.(pos);
        if(state.heading!==null)currentHeading=state.heading;
        cameraZoom=state.zoom;
        setLocationAppearance('active','定位已啟用');
        const notice=document.getElementById('locationNotice');if(notice)notice.hidden=true;
        checkWeather(currentLat,currentLng);checkAndPlayAlerts();
        if(!userMarker){
            riderMode=state.mode;
            userMarker=L.marker([currentLat,currentLng],{
                icon:riderIcons[state.mode],rotationAngle:currentHeading,interactive:false,zIndexOffset:2000
            }).addTo(map);
        }else{
            userMarker.setLatLng([currentLat,currentLng]);displayRider(state.mode);
        }
        followPosition();

    }, (err) => { 
        fail(err.code);
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 });

    if (gpsStatusTimer === null) gpsStatusTimer = setInterval(() => {
        updateCount++;
        if (!lastGpsTime || !statusDiv) return;

        const now = Date.now();
        const deltaTime = (now - lastGpsTime) / 1000; 
        const displaySpeed = Number.isFinite(currentSpeed)?Math.round(currentSpeed * 3.6):'—';
        const accuracy=latestPosition?.coords.accuracy;
        const usableAccuracy=latestUsable&&Number.isFinite(accuracy)&&accuracy>=0&&accuracy<=50;

        let weatherText = lastWeatherCheck ? '晴／陰天' : '天氣尚未取得';
        if (currentWeatherCode >= 50) weatherText = "🌧️ 雨天模式";
        else if (currentWeatherCode >= 1 && currentWeatherCode <= 48) weatherText = "☁️ 陰天/多雲"; 

        if (deltaTime < 1.0) {
            setLocationAppearance(usableAccuracy?'active':'waiting',usableAccuracy?'定位已啟用':'定位誤差較大');
            const directionUnknown=currentSpeed>1.38&&!Number.isFinite(latestPosition?.coords.heading);
            statusDiv.innerHTML = `${window.isFollowMode ? '跟隨位置' : '瀏覽地圖'} · ${weatherText}<br>${displaySpeed} km/h · ${latestPosition?.coords.accuracy>50 ? '定位誤差較大，預警暫停' : !Number.isFinite(currentSpeed) ? '速度尚未取得，預警與自動縮放暫停' : directionUnknown ? '方向尚未取得，預警暫停' : 'GPS 定位中'}`;
        } 
        else if (deltaTime >= 1.0 && deltaTime <= 3.0) {
            setLocationAppearance(usableAccuracy?'active':'waiting','等待位置更新');
            statusDiv.innerHTML = `正在等待定位更新<br>${displaySpeed} km/h · 暫停位置推算`;

        } 
        else {
            ridingCamera.invalidate();displayRider('dot');
            setLocationAppearance('blocked','定位訊號中斷');
            statusDiv.innerHTML = 'GPS 訊號已過期<br>語音預警暫停，等待定位更新';
        }
    }, 100); 
}

// 載入地圖資料；定位與螢幕喚醒在進入地圖後才啟動。
if (typeof loadAccidentData === 'function') loadAccidentData();
window.startTracking = startTracking;
window.stopTracking=function(){
    window.RideCapture?.reset();
    window.closeNavigationUI?.();
    gpsGeneration++;
    if(gpsWatchId!==null)navigator.geolocation?.clearWatch(gpsWatchId);
    if(gpsStatusTimer!==null)clearInterval(gpsStatusTimer);
    gpsWatchId=null;gpsStatusTimer=null;lastGpsTime=0;latestPosition=null;latestUsable=false;
    currentSpeed=null;currentLat=0;currentLng=0;currentHeading=0;
    ridingCamera.reset();cameraZoom=null;riderMode=null;
    clearTimeout(noticeTimer);const notice=document.getElementById('locationNotice');if(notice)notice.hidden=true;
    if(typeof userMarker!=='undefined'&&userMarker){userMarker.remove();userMarker=null;}
    Promise.resolve(wakeLock?.release?.()).catch(()=>{});wakeLock=null;
    setLocationAppearance('idle','定位未啟用');
    const status=document.getElementById('statusText');if(status)status.textContent='瀏覽地圖 · 語音預警暫停';
    const button=document.getElementById('enableLocationBtn');if(button){button.textContent='啟用';button.setAttribute?.('aria-label','啟用定位');}
};
document.getElementById('enableLocationBtn')?.addEventListener('click', startTracking);
