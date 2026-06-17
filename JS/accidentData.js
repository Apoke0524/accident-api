let markers = null; 
window.accidentPoints = []; 
window.userReportedData = []; 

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
    className: '', 
    iconSize: [56, 56],    
    iconAnchor: [28, 28]
});

async function loadAccidentData() {
    if (!markers) {
        markers = L.markerClusterGroup({
            iconCreateFunction: function(cluster) {
                const childCount = cluster.getChildCount();
                // 💡 完美的通知標籤設計：白底紅字圓圈放在右上角
                return L.divIcon({
                    html: `
                        <div style="position: relative; width: 44px; height: 44px; overflow: visible;">
                            <img src="../alert.png" style="position: absolute; width: 100%; height: 100%; top: 0; left: 0; opacity: 0.9;" alt="cluster">
                            <div style="position: absolute; top: -4px; right: -4px; z-index: 2; background-color: #ffffff; color: #dc3545; border-radius: 50%; min-width: 20px; height: 20px; padding: 0 4px; display: flex; justify-content: center; align-items: center; font-weight: bold; font-size: 12px; box-shadow: 0 2px 5px rgba(0,0,0,0.4); box-sizing: border-box;">
                                ${childCount}
                            </div>
                        </div>
                    `,
                    className: '', 
                    iconSize: [44, 44],
                    iconAnchor: [22, 44] 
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
        // 1. 讀取靜態資料
        // ==========================================
        const response = await fetch('https://accident-api-6js1.onrender.com/api/accidents');
        const accidents = await response.json();
        
        const markerArray = []; 
        window.accidentPoints = []; 
        
        accidents.forEach(acc => {
            const lat = parseFloat(acc.lat || acc.latitude || acc.y);
            const lng = parseFloat(acc.lng || acc.longitude || acc.x);
            
            if (!isNaN(lat) && !isNaN(lng)) {
                const loc = acc.site || acc.address || "none"; 
                const type = acc.type || acc.accident_type || "A2";
                
                const color = (type.includes('A1') || type.includes('死亡')) ? '#ff0000' : '#0000ff';

                window.accidentPoints.push({ lat: lat, lng: lng, type: type });
                
                const marker = L.marker([lat, lng], {
                    icon: L.divIcon({
                        html: `<div style="width: 16px; height: 16px; background-color: ${color}; border: 2px solid #fff; border-radius: 50%; opacity: 0.9; box-shadow: 0 1px 4px rgba(0,0,0,0.4);"></div>`,
                        className: '', 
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
        // 2. 讀取民眾通報資料
        // ==========================================
        try {
            const resR = await fetch('https://accident-api-6js1.onrender.com/api/reports');
            const reportsData = await resR.json();
            const reports = Array.isArray(reportsData) ? reportsData : (reportsData.data || []);
            
            window.userReportedData = []; 

            reports.forEach(report => {
                const rLat = parseFloat(report.lat || report.latitude || report.y);
                const rLng = parseFloat(report.lng || report.longitude || report.x);

                if (!isNaN(rLat) && !isNaN(rLng)) {
                    const rType = report.type || report.accident_type || "民眾通報";
                    const rDesc = report.description || "無詳細說明";
                    const reportId = report.id; 

                    window.userReportedData.push({
                        lat: rLat,
                        lng: rLng,
                        type: rType,
                        description: rDesc
                    });

                    const reportMarker = L.marker([rLat, rLng], {
                        icon: L.divIcon({
                            html: `<div style="background-color: #dc3545; color: white; border-radius: 50%; width: 26px; height: 26px; display: flex; justify-content: center; align-items: center; font-weight: bold; border: 2px solid white; box-shadow: 0 2px 6px rgba(0,0,0,0.4);">!</div>`,
                            className: '',
                            iconSize: [26, 26],
                            iconAnchor: [13, 13]
                        })
                    });

                    const popupHTML = `
                        <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; min-width: 250px; margin: -14px -20px -14px -20px; border-radius: 12px; overflow: hidden; background: #fff; box-shadow: 0 4px 15px rgba(0,0,0,0.05);">
                            
                            <div id="img-box-${reportId}" style="cursor: pointer; background: #f0f2f5; height: 140px; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; transition: background 0.3s; border-bottom: 1px solid #eaeaea;">
                                <div style="font-size: 28px; margin-bottom: 5px;">📸</div>
                                <div style="font-size: 14px; color: #0d6efd; font-weight: bold;">點擊調閱現場照片</div>
                                <div style="font-size: 11px; color: #888; margin-top: 4px;">(智能省流量模式)</div>
                            </div>
                            
                            <div style="padding: 16px;">
                                <div style="font-size: 16px; font-weight: bold; color: #dc3545; margin-bottom: 10px; display: flex; align-items: center; gap: 6px;">
                                    <span style="font-size: 18px;">🚨</span> 狀態：${rType}
                                </div>
                                
                                <div style="font-size: 14px; color: #444; line-height: 1.5; margin-bottom: 16px;">
                                    <b style="color:#222;">📝 描述：</b>${rDesc}
                                </div>
                                
                                <button id="delete-btn-${reportId}" style="width: 100%; padding: 10px; background: #fff; color: #dc3545; border: 1px solid #dc3545; border-radius: 8px; font-weight: bold; cursor: pointer; transition: 0.2s; font-size: 14px; display: flex; justify-content: center; align-items: center; gap: 6px;">
                                    <span style="font-size: 16px;">🗑️</span> 解除此通報
                                </button>
                            </div>
                        </div>
                    `;

                    reportMarker.bindPopup(popupHTML, { maxWidth: 320, minWidth: 250 });
                    reportMarker.addTo(map);

                    reportMarker.on('popupopen', function() {
                        const imgBox = document.getElementById(`img-box-${reportId}`);
                        const deleteBtn = document.getElementById(`delete-btn-${reportId}`);
                        
                        if (imgBox && !imgBox.dataset.loaded) {
                            imgBox.onclick = async function(e) {
                                e.stopPropagation(); 
                                
                                imgBox.innerHTML = '<div style="color: #666; font-size: 13px;">⏳ 正在調閱照片...</div>';
                                imgBox.style.cursor = 'default';
                                
                                try {
                                    const res = await fetch(`https://accident-api-6js1.onrender.com/api/reports?id=${reportId}`);
                                    const data = await res.json();
                                    
                                    if (data.imageUrl && data.imageUrl.length > 20) {
                                        imgBox.innerHTML = `<img src="${data.imageUrl}" style="width: 100%; max-height: 250px; object-fit: cover; display: block;">`;
                                        imgBox.style.height = "auto";
                                        imgBox.style.background = "transparent";
                                        
                                        const imgElement = imgBox.querySelector('img');
                                        if (imgElement) {
                                            imgElement.onload = () => reportMarker.getPopup().update();
                                        }
                                    } else {
                                        imgBox.innerHTML = '<div style="color: #888; font-size: 13px;">❌ 通報者未附上照片</div>';
                                    }
                                    imgBox.dataset.loaded = "true";
                                    imgBox.onclick = null; 
                                } catch (err) {
                                    console.error("照片載入失敗:", err);
                                    imgBox.innerHTML = '<div style="color: #dc3545; font-size: 13px;">⚠️ 照片載入失敗，請檢查網路</div>';
                                    imgBox.onclick = null;
                                }
                            };
                        }

                        if (deleteBtn) {
                            deleteBtn.onclick = async function(e) {
                                e.stopPropagation(); 
                                
                                if (confirm("確定要解除並刪除這個通報點嗎？")) {
                                    deleteBtn.innerHTML = "⏳ 刪除中...";
                                    deleteBtn.disabled = true;
                                    
                                    try {
                                        const delRes = await fetch(`https://accident-api-6js1.onrender.com/api/reports/${reportId}`, {
                                            method: 'DELETE'
                                        });
                                        
                                        if (delRes.ok) {
                                            map.removeLayer(reportMarker); 
                                            window.userReportedData = window.userReportedData.filter(r => r.lat !== rLat && r.lng !== rLng);
                                            alert("✅ 通報已成功解除！");
                                        } else {
                                            alert("❌ 刪除失敗，伺服器無回應。");
                                            deleteBtn.innerHTML = '<span style="font-size: 16px;">🗑️</span> 解除此通報';
                                            deleteBtn.disabled = false;
                                        }
                                    } catch (err) {
                                        alert("❌ 網路連線錯誤！");
                                        deleteBtn.innerHTML = '<span style="font-size: 16px;">🗑️</span> 解除此通報';
                                        deleteBtn.disabled = false;
                                    }
                                }
                            };
                        }
                    });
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