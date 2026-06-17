let markers = null; 
window.accidentPoints = []; 
window.userReportedData = []; // 💡 新增：專門給雷達讀取的民眾通報陣列

// 摩托車與地圖圖示設定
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
                // 💡 加入 inline style 防呆，避免 CSS 沒吃到導致群集圈圈隱形
                return L.divIcon({
                    html: `<div class="cone-cluster" style="border-radius: 50%; width: 40px; height: 40px; display: flex; justify-content: center; align-items: center; color: white; font-weight: bold;"><span class="cone-count">${childCount}</span></div>`,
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

        // ==========================================
        // 1. 讀取靜態資料 (保留你的原味寫法)
        // ==========================================
        const response = await fetch('https://accident-api-6js1.onrender.com/api/accidents');
        const accidents = await response.json();
        
        const markerArray = []; 
        window.accidentPoints = []; 
        
        accidents.forEach(acc => {
            // 包容不同的欄位名稱
            const lat = parseFloat(acc.lat || acc.latitude || acc.y);
            const lng = parseFloat(acc.lng || acc.longitude || acc.x);
            
            if (!isNaN(lat) && !isNaN(lng)) {
                const loc = acc.site || acc.address || "none"; 
                const type = acc.type || acc.accident_type || "A2";
                const color = (type.includes('A1') || type.includes('死亡')) ? '#ff0000' : '#0000ff';

                window.accidentPoints.push({
                    lat: lat,
                    lng: lng,
                    type: type
                });
                
                // 💡 改用 L.marker + HTML畫圓，保證群集套件 100% 認得它！
                const marker = L.marker([lat, lng], {
                    icon: L.divIcon({
                        className: 'custom-circle',
                        html: `<div style="width: 16px; height: 16px; background-color: ${color}; border: 2px solid #fff; border-radius: 50%; opacity: 0.8;"></div>`,
                        iconSize: [16, 16],
                        iconAnchor: [8, 8]
                    })
                });
                
                marker.bindPopup(`
                    <div style="font-size:14px; line-height:1.5;">
                        <b style="color:${color};">${type.includes('A1') ? '⚠️ A1 死亡事故' : 'ℹ️ A2 受傷事故'}</b><br>
                        <b>地點：</b>${loc}<br>
                    </div>
                `);
                
                markerArray.push(marker); 
            }
        });
        
        markers.addLayers(markerArray); 

        // ==========================================
        // 2. 讀取民眾通報資料 (新增：餵給雷達與地圖)
        // ==========================================
        try {
            const resR = await fetch('https://accident-api-6js1.onrender.com/api/reports');
            const reports = await resR.json();
            window.userReportedData = []; // 清空重置

            reports.forEach(report => {
                const rLat = parseFloat(report.lat || report.latitude || report.y);
                const rLng = parseFloat(report.lng || report.longitude || report.x);

                if (!isNaN(rLat) && !isNaN(rLng)) {
                    const rType = report.type || report.accident_type || "民眾通報";
                    const rDesc = report.description || "無詳細說明";
                    const rLocName = report.site || report.location_name || "未知地點";

                    // 存入陣列，讓雷達抓得到！
                    window.userReportedData.push({
                        lat: rLat,
                        lng: rLng,
                        type: rType,
                        description: rDesc
                    });

                    // 畫出驚嘆號標記
                    const reportMarker = L.marker([rLat, rLng], {
                        icon: L.divIcon({
                            className: 'custom-warning-marker',
                            html: `<div style="background-color: #dc3545; color: white; border-radius: 50%; width: 25px; height: 25px; display: flex; justify-content: center; align-items: center; font-weight: bold; border: 2px solid white; box-shadow: 0 0 5px rgba(0,0,0,0.5);">!</div>`,
                            iconSize: [25, 25]
                        })
                    });

                    reportMarker.bindPopup(`
                        <div style="font-size:14px; line-height:1.5;">
                            <b>🚨 狀態：${rType}</b><br>
                            <b>地點：</b>${rLocName}<br>
                            <b>描述：</b>${rDesc}
                        </div>
                    `);
                    
                    reportMarker.addTo(map); // 直接加到地圖上，保持最醒目
                }
            });
        } catch (reportErr) {
            console.warn("⚠️ 民眾通報載入失敗:", reportErr);
        }

        if(statusDiv) statusDiv.innerHTML = "圖資載入完成！";
        
        setTimeout(() => {
            if(statusDiv && typeof currentSpeed !== 'undefined' && currentSpeed === 0) {
                statusDiv.innerHTML = `[#${typeof updateCount !== 'undefined' ? updateCount : 0}] 系統就緒`;
            }
        }, 2000);

    } catch (err) { 
        console.error(err);
        const statusDiv = document.getElementById('status');
        if(statusDiv) statusDiv.innerHTML = "API 連線失敗"; 
    }
}