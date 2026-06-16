// JS/accidentData.js

// 👇 已經幫你把多餘、會衝突的變數全部刪除了！
let markers = null; 
window.accidentPoints = []; 

// 摩托車圖示設定
const svgIconString = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="56" height="56">
    <ellipse cx="32" cy="34" rx="14" ry="26" fill="rgba(0,0,0,0.3)" filter="blur(2px)"/>
    <path d="M 22 14 Q 32 4 42 14 L 44 26 L 20 26 Z" fill="#222"/>
    <path d="M 26 26 L 38 26 L 40 52 L 36 60 L 28 60 L 24 52 Z" fill="#FFD700"/>
    <path d="M 30 58 L 34 58 L 32 61 Z" fill="#dc3545"/>
    <rect x="12" y="18" width="40" height="4" rx="2" fill="#111"/>
    <ellipse cx="14" cy="12" rx="3" ry="2" fill="#333" transform="rotate(-30 14 12)"/>
    <ellipse cx="50" cy="12" rx="3" ry="2" fill="#333" transform="rotate(30 50 12)"/>
    <path d="M 14 38 Q 32 20 50 38 L 44 48 Q 32 50 20 48 Z" fill="#2c3e50"/>
    <path d="M 18 38 Q 32 26 46 38" stroke="#444" stroke-width="2" fill="none"/>
    <circle cx="32" cy="32" r="9" fill="#FFD700" stroke="#ddd" stroke-width="1"/>
    <path d="M 26 28 Q 32 24 38 28" stroke="#111" stroke-width="3" fill="none"/>
</svg>`;

const encodedSvg = encodeURIComponent(svgIconString);
const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodedSvg}`;

const motoIcon = L.divIcon({ 
    html: `<div style="
        width: 56px; height: 56px; 
        background-image: url('${svgDataUrl}'); 
        background-size: contain; background-repeat: no-repeat;
        background-position: center; isolation: isolate; 
    "></div>`,
    className: 'smooth-moto-marker', 
    iconSize: [56, 56],    
    iconAnchor: [28, 28]
});

async function loadAccidentData() {
    if (!markers) {
        markers = L.markerClusterGroup({
            iconCreateFunction: function(cluster) {
                const childCount = cluster.getChildCount();
                return L.divIcon({
                    html: `<div class="cone-cluster"><span class="cone-count">${childCount}</span></div>`,
                    className: 'custom-cluster-icon',
                    iconSize: [40, 40]
                });
            }
        });
        map.addLayer(markers);
    } else {
        markers.clearLayers(); 
    }

    try {
        const statusDiv = document.getElementById('status');
        if(statusDiv) statusDiv.innerHTML = "📥 正在載入事故圖資...";

        const response = await fetch('https://accident-api-6js1.onrender.com/api/accidents');
        const accidents = await response.json();
        
        const markerArray = []; 
        window.accidentPoints = []; 
        
        accidents.forEach(acc => {
            const lat = parseFloat(acc.lat || acc.latitude);
            const lng = parseFloat(acc.lng || acc.longitude);
            
            if (!isNaN(lat) && !isNaN(lng)) {
                const loc = acc.site || "none"; 
                const type = acc.type || "A2";
                const color = (type === 'A1') ? '#ff0000' : '#0000ff';
                
                window.accidentPoints.push({
                    lat: lat,
                    lng: lng,
                    type: type
                });

                const marker = L.circleMarker([lat, lng], { 
                    radius: 8, 
                    fillColor: color, 
                    color: "#fff", 
                    weight: 2, 
                    fillOpacity: 0.8 
                });
                
                marker.bindPopup(`
                    <div style="font-size:14px; line-height:1.5;">
                        <b style="color:${color};">${type === 'A1' ? '⚠️ A1 死亡事故' : 'ℹ️ A2 受傷事故'}</b><br>
                        <b>地點：</b>${loc}<br>
                    </div>
                `);
                
                markerArray.push(marker); 
            }
        });
        
        markers.addLayers(markerArray); 
        if(statusDiv) statusDiv.innerHTML = "圖資載入完成！";
        
        // 👇 加上防呆保護，避免 geolocation 還沒準備好時報錯
        setTimeout(() => {
            let speed = typeof currentSpeed !== 'undefined' ? currentSpeed : 0;
            let count = typeof updateCount !== 'undefined' ? updateCount : 0;
            if(statusDiv && speed === 0) statusDiv.innerHTML = `[#${count}] 系統就緒`;
        }, 2000);

    } catch (err) { 
        console.error(err);
        const statusDiv = document.getElementById('status');
        if(statusDiv) statusDiv.innerHTML = "API 連線失敗"; 
    }
}