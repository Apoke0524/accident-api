// JS/accidentData.js

// ==========================================
// 1. 全域變數宣告區
// ==========================================
let markers = null; 
window.accidentPoints = []; 
window.userReportedData = []; 

// ==========================================
// 2. 摩托車圖示設定 (SVG)
// ==========================================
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

window.motoIcon = L.divIcon({ 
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

// ==========================================
// 3. 核心資料下載與渲染函式
// ==========================================
window.loadAccidentData = async function() {
    if (!markers) {
        markers = L.markerClusterGroup({
            iconCreateFunction: function(cluster) {
                const childCount = cluster.getChildCount();
                return L.divIcon({
                    html: `<div style="background-color: rgba(255, 152, 0, 0.9); border: 3px solid #fff; border-radius: 50%; width: 40px; height: 40px; display: flex; justify-content: center; align-items: center; color: white; font-weight: bold; font-size: 15px; box-shadow: 0 2px 5px rgba(0,0,0,0.5);">
                        <span>${childCount}</span>
                    </div>`,
                    className: 'custom-cluster-icon-inline',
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

        const markerArray = []; 
        window.accidentPoints = []; 
        window.userReportedData = []; 

        // --------------------------------------------------
        // A. 抓取「靜態事故熱點」資料
        // --------------------------------------------------
        const accidentsResponse = await fetch('https://accident-api-6js1.onrender.com/api/accidents');
        if (accidentsResponse.ok) {
            const accidents = await accidentsResponse.json();
            accidents.forEach(acc => {
                // 💡 終極解法：不管叫 lat 還是 latitude，只要有值就抓！
                const lat = parseFloat(acc.lat || acc.latitude);
                const lng = parseFloat(acc.lng || acc.longitude);
                
                if (!isNaN(lat) && !isNaN(lng)) {
                    // 💡 同樣包容處理 site 或是 address
                    const loc = acc.site || acc.address || "未提供地址"; 
                    const type = acc.type || acc.accident_type || "A2";
                    const color = (type.includes('A1') || type.includes('死亡')) ? '#ff0000' : '#0000ff';
                    
                    window.accidentPoints.push({ lat: lat, lng: lng, type: type });

                    const circleIcon = L.divIcon({
                        className: 'custom-circle-icon',
                        html: `<div style="
                            width: 16px; height: 16px; 
                            background-color: ${color}; 
                            border: 2px solid #fff; 
                            border-radius: 50%; 
                            opacity: 0.8;
                            box-shadow: 0 1px 3px rgba(0,0,0,0.4);
                        "></div>`,
                        iconSize: [16, 16],
                        iconAnchor: [8, 8]
                    });

                    const marker = L.marker([lat, lng], { icon: circleIcon });
                    marker.bindPopup(`
                        <div style="font-size:14px; line-height:1.5;">
                            <b style="color:${color};">${type.includes('A1') ? '⚠️ A1 死亡事故' : 'ℹ️ A2 受傷事故'}</b><br>
                            <b>地點：</b>${loc}<br>
                        </div>
                    `);
                    markerArray.push(marker); 
                }
            });
        }

        // --------------------------------------------------
        // B. 抓取「民眾即時通報」資料
        // --------------------------------------------------
        try {
            const reportsResponse = await fetch('https://accident-api-6js1.onrender.com/api/reports');
            if (reportsResponse.ok) {
                const reports = await reportsResponse.json();
                reports.forEach(report => {
                    // 💡 終極解法：雙重包容！
                    const lat = parseFloat(report.lat || report.latitude);
                    const lng = parseFloat(report.lng || report.longitude);

                    if (!isNaN(lat) && !isNaN(lng)) {
                        const rType = report.type || report.accident_type || "民眾通報";
                        const rDesc = report.description || "無詳細說明";
                        const rLocName = report.site || report.location_name || "未知地點";
                        const rSit = report.situation || "未知狀況";

                        window.userReportedData.push({
                            lat: lat,
                            lng: lng,
                            type: rType,
                            description: rDesc
                        });

                        const customWarningIcon = L.divIcon({
                            className: 'custom-warning-marker',
                            html: `<div style="background-color: #dc3545; color: white; border-radius: 50%; width: 25px; height: 25px; display: flex; justify-content: center; align-items: center; font-weight: bold; border: 2px solid white; box-shadow: 0 0 5px rgba(0,0,0,0.5);">!</div>`,
                            iconSize: [25, 25]
                        });

                        const marker = L.marker([lat, lng], { icon: customWarningIcon });
                        
                        if (typeof window.createBeautifulPopup === 'function') {
                            const popupDom = window.createBeautifulPopup(null, rType, rDesc, report.imageUrl || report.image_url, marker);
                            marker.bindPopup(popupDom, { maxWidth: 260 });
                        } else {
                            marker.bindPopup(`
                                <div style="font-size:14px; line-height:1.5;">
                                    <b>🚨 狀態：${rType}</b><br>
                                    <b>地點：</b>${rLocName}<br>
                                    <b>描述：</b>${rDesc}
                                </div>
                            `);
                        }
                        marker.addTo(map);
                    }
                });
            }
        } catch (reportErr) {
            console.warn("⚠️ 無法載入民眾通報資料:", reportErr);
        }

        markers.addLayers(markerArray); 
        if(statusDiv) statusDiv.innerHTML = "✅ 圖資載入完成！";
        
    } catch (err) { 
        console.error("❌ 核心 API 連線失敗:", err);
    }
};