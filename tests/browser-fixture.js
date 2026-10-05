// Served only by LocalTestServer; never referenced by the production index.html.
window.API_BASE_URL = location.origin;
let gpsCallback;
let gpsFailure;
let nextAudioFailure = false;
const audioEvents = [];
const dialogEvents = [];
// The test adapter records native dialogs in the page and accepts test-data deletion.
// This avoids browser-automation transport stalls; production dialogs are unchanged.
window.alert = message => {
    dialogEvents.push(`alert: ${message}`);
    const log = document.getElementById('test-dialog-log');
    if (log) log.textContent = dialogEvents.slice(-4).join('\n');
};
window.confirm = message => {
    dialogEvents.push(`confirm accepted (test data): ${message}`);
    const log = document.getElementById('test-dialog-log');
    if (log) log.textContent = dialogEvents.slice(-4).join('\n');
    return true;
};
let simulatedPosition = { latitude: 22.7333, longitude: 120.2855, speed: 0, heading: 0, accuracy: 5 };
function publishPosition() {
    gpsCallback?.({ coords: { ...simulatedPosition }, timestamp: Date.now() });
}
Object.defineProperty(navigator, 'geolocation', { value: {
    watchPosition(success, failure) {
        gpsCallback = success;
        gpsFailure = failure;
        setTimeout(publishPosition, 100);
        setInterval(publishPosition, 1000);
        return 1;
    }, clearWatch() {}
}});

const NativeAudio = window.Audio;
window.Audio = function(source) {
    const audio = new NativeAudio(nextAudioFailure ? '/test-missing-audio.mp3' : source);
    nextAudioFailure = false;
    const record = event => {
        audioEvents.push(`${event}: ${source.split('/').pop()}`);
        const log = document.getElementById('test-audio-log');
        if (log) log.textContent = audioEvents.slice(-12).join('\n');
    };
    audio.addEventListener('playing', () => record('playing'));
    audio.addEventListener('ended', () => record('ended'));
    audio.addEventListener('error', () => record('error'));
    return audio;
};

document.addEventListener('DOMContentLoaded', () => {
    const panel = document.createElement('details');
    panel.id = 'test-controls';
    panel.open = true;
    panel.style.cssText = 'position:fixed;bottom:8px;left:8px;z-index:1000000;background:white;padding:10px;border:2px solid #555;max-width:320px;font:13px sans-serif;';
    panel.innerHTML = `<summary>本機測試工具（模擬 GPS）</summary>
        <label for="test-scenario">定位情境</label>
        <select id="test-scenario"><option value="stopped">停止（遠離事故點）</option><option value="hazard">前方事故＋超速</option><option value="report">通報附近低速</option><option value="lost">GPS 中斷</option></select>
        <button id="test-apply">套用定位情境</button>
        <button id="test-fail-audio">下一次語音失敗</button>
        <button id="test-toggle-db">切換測試資料庫狀態</button><span id="test-db-state">資料庫正常</span>
        <pre id="test-audio-log"></pre><pre id="test-dialog-log"></pre>`;
    document.body.appendChild(panel);
    panel.querySelector('#test-apply').onclick = () => {
        const scenario = panel.querySelector('#test-scenario').value;
        if (scenario === 'lost') {
            gpsCallback = null;
            gpsFailure?.({code:2,message:'Simulated GPS loss'});
            return;
        }
        // Recover callback from the existing watch by using only the fixture's saved reference.
        gpsCallback = savedGpsCallback;
        simulatedPosition = scenario === 'hazard'
            ? { latitude:22.7333,longitude:120.2855,speed:25,heading:0,accuracy:5 }
            : scenario === 'report'
                ? { latitude:22.7333,longitude:120.2855,speed:1,heading:0,accuracy:5 }
                : { latitude:22.732,longitude:120.2855,speed:0,heading:0,accuracy:5 };
        publishPosition();
    };
    panel.querySelector('#test-fail-audio').onclick = () => { nextAudioFailure = true; };
    panel.querySelector('#test-toggle-db').onclick = async () => {
        const response = await fetch('/test/database', {method:'POST'});
        const result = await response.json();
        panel.querySelector('#test-db-state').textContent = result.unavailable ? '資料庫模擬故障' : '資料庫正常';
    };
});
let savedGpsCallback;
const fixtureWatchPosition = navigator.geolocation.watchPosition;
navigator.geolocation.watchPosition = (success, failure) => {
    savedGpsCallback = success;
    return fixtureWatchPosition(success, failure);
};
