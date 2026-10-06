let markers = null;
window.accidentPoints = [];
window.userReportedData = [];
window.userReportLayer = null; // 💡 民眾通報專屬的「獨立圖層」，防止幽靈標記堆疊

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

window.fetchReportImage = async function(element, reportId, event) {
    if (event) event.stopPropagation();
    if (element.dataset.loaded === "true") return;

    element.innerHTML = '<div style="color: #666; font-size: 13px; padding: 20px 0;">⏳ 正在連線調閱照片...</div>';

    try {
        const res = await fetch(`${API_BASE_URL}/api/reports?id=${reportId}`, {signal:AbortSignal.timeout(25000)});
        if (!res.ok) throw new Error(`照片讀取失敗 (${res.status})`);
        const data = await res.json();

        if (data.imageUrl && data.imageUrl.length > 20) {
            let imgSrc = data.imageUrl;
            let objectUrl = null;
            if (/^\/api\/images\/[0-9a-f-]{36}-[0-9a-f]{64}\.jpg$/.test(imgSrc)) {
                const imageResponse = await fetch(`${API_BASE_URL}${imgSrc}`, {signal:AbortSignal.timeout(25000)});
                if (!imageResponse.ok) throw new Error(imageResponse.status === 503 ? '照片仍在同步，請稍後重試' : '照片讀取失敗');
                if (!imageResponse.headers.get('Content-Type')?.startsWith('image/jpeg')) throw new Error('不支援的照片格式');
                objectUrl = URL.createObjectURL(await imageResponse.blob());
                imgSrc = objectUrl;
            } else if (!imgSrc.startsWith("data:image")) {
                imgSrc = "data:image/jpeg;base64," + imgSrc;
            }
            if (!objectUrl && !/^data:image\/(?:png|jpe?g|gif|webp);base64,[a-zA-Z0-9+/=\r\n]+$/.test(imgSrc)) throw new Error('不支援的照片格式');

            const image = document.createElement('img');
            image.alt = '民眾通報現場照片';
            image.style.cssText = 'width:100%;max-height:250px;object-fit:cover;display:block;border-radius:12px 12px 0 0';
            image.onload = ()=>{element.dataset.loaded='true';if(objectUrl)URL.revokeObjectURL(objectUrl);};
            image.onerror = ()=>{if(objectUrl)URL.revokeObjectURL(objectUrl);element.dataset.loaded='false';element.textContent='照片無法顯示，請點擊重試';};
            element.onclick = ()=>{if(element.dataset.loaded!=='true')window.fetchReportImage(element,reportId);};
            image.src = imgSrc;
            element.replaceChildren(image);
            element.style.height = "auto";
            element.style.background = "transparent";
        } else {
            element.innerHTML = '<div style="color: #888; font-size: 13px; padding: 20px 0;">❌ 通報者未附上照片</div>';
            element.dataset.loaded = "true";
        }
    } catch (err) {
        console.error("照片載入失敗:", err);
        element.innerHTML = `<div style="color: #dc3545; font-size: 13px; padding: 20px 0; font-weight:bold; cursor:pointer;" onclick="window.fetchReportImage(this.parentElement, ${reportId}, event)">⚠️ 網路連線不穩<br><span style="font-size:11px; text-decoration:underline;">點擊此處重試</span></div>`;
        element.dataset.loaded = "false";
    }
};

window.deleteUserReport = async function(element, reportId, event) {
    if (event) event.stopPropagation();
    if (!confirm("確定要解除並刪除這個通報點嗎？")) return;

    element.innerHTML = "⏳ 刪除中...";
    element.disabled = true;

    try {
        const delRes = await fetch(`${API_BASE_URL}/api/reports/${reportId}`, { method: 'DELETE' });

        if (delRes.ok) {
            window.userReportedData = window.userReportedData.filter(r => r.id !== reportId);

            // 直接叫專屬圖層把這個點位化為灰燼！
            if (window.userReportLayer) {
                window.userReportLayer.eachLayer(function (layer) {
                    if (layer.reportId === reportId) {
                        window.userReportLayer.removeLayer(layer);
                    }
                });
            }

            if (typeof map !== 'undefined') map.closePopup();
            alert("✅ 通報已成功解除！");
        } else {
            alert("❌ 刪除失敗，伺服器無回應。");
            element.innerHTML = '<span style="font-size: 16px;">🗑️</span> 解除此通報';
            element.disabled = false;
        }
    } catch (err) {
        alert("❌ 網路連線錯誤！");
        element.innerHTML = '<span style="font-size: 16px;">🗑️</span> 解除此通報';
        element.disabled = false;
    }
};

async function loadAccidentData() {
    void loadUserReports();
    setDataState('historyState', '歷史資料載入中', 'loading');
    if (!markers) {
        markers = L.markerClusterGroup({
            iconCreateFunction: function(cluster) {
                const childCount = cluster.getChildCount();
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

        // 1. 讀取靜態資料 (A1 紅色 / A2 藍色 實心小圓點)
        const { records: accidents, metadata } = await window.loadHistoricalRecords();
        window.historyMetadata = metadata;

        const markerArray = [];
        window.accidentPoints = [];

        accidents.forEach(acc => {
            const lat = parseFloat(acc.lat || acc.latitude || acc.y);
            const lng = parseFloat(acc.lng || acc.longitude || acc.x);

            if (!isNaN(lat) && !isNaN(lng)) {
                const loc = acc.site || acc.address || "none";
                const type = acc.type || acc.accident_type || "A2";
                const color = (type.includes('A1') || type.includes('死亡')) ? '#ff0000' : '#0066ff';

                window.accidentPoints.push({ lat: lat, lng: lng, type: type });

                const marker = L.marker([lat, lng], {
                    icon: L.divIcon({
                        html: `<div style="width: 14px; height: 14px; background-color: ${color}; border: 2px solid #fff; border-radius: 50%; opacity: 0.9; box-shadow: 0 1px 4px rgba(0,0,0,0.4);"></div>`,
                        className: '',
                        iconSize: [14, 14],
                        iconAnchor: [7, 7]
                    })
                });

                marker.bindPopup(`
                    <div style="font-size:14px; line-height:1.5;">
                        <b style="color:${color};">${type.includes('A1') ? '⚠️ A1 死亡事故' : 'ℹ️ A2 受傷事故'}</b><br>
                        <b>地點：</b>${escapeMapText(loc)}<br>
                    </div>
                `);

                markerArray.push(marker);
            }
        });

        markers.addLayers(markerArray);

        setDataState('historyState', `歷史紀錄 ${accidents.length.toLocaleString()} 筆`, 'ready');
    } catch (err) {
        console.error(err);
        const statusDiv = document.getElementById('status');
        setDataState('historyState', '歷史資料載入失敗', 'error');
    }
}

function setDataState(id, text, state) {
    const element = document.getElementById(id);
    if (element) { element.textContent = text; element.dataset.state = state; }
}
async function loadUserReports() {
    setDataState('reportState', '通報載入中', 'loading');
    try {
        const resR = await fetch(`${API_BASE_URL}/api/reports`, { signal: AbortSignal.timeout(35000) });
        if (!resR.ok) throw new Error(`通報讀取失敗 (${resR.status})`);
        const reportsData = await resR.json();
        const reports = Array.isArray(reportsData) ? reportsData : (reportsData.data || []);

        window.userReportedData = [];

        if (!window.userReportLayer) {
            window.userReportLayer = L.layerGroup().addTo(map);
        }
        window.userReportLayer.clearLayers();

        reports.forEach(report => {
            const rLat = parseFloat(report.lat || report.latitude || report.y);
            const rLng = parseFloat(report.lng || report.longitude || report.x);

            if (!isNaN(rLat) && !isNaN(rLng)) {
                const rType = report.type || report.accident_type || "民眾通報";
                const rDesc = report.description || "無詳細說明";
                const reportId = report.id;

                window.userReportedData.push({
                    id: reportId,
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

                reportMarker.reportId = reportId;

                const popupHTML = `
                    <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; min-width: 250px; margin: -14px -20px -14px -20px; border-radius: 12px; overflow: hidden; background: #fff; box-shadow: 0 4px 15px rgba(0,0,0,0.05);">

                        <div id="img-box-${reportId}" style="background: #f0f2f5; height: 140px; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; transition: background 0.3s; border-bottom: 1px solid #eaeaea;">
                            <div style="font-size: 28px; margin-bottom: 5px;">📸</div>
                            <div style="font-size: 14px; color: #0d6efd; font-weight: bold;">準備調閱現場照片...</div>
                        </div>

                        <div style="padding: 16px;">
                            <div style="font-size: 16px; font-weight: bold; color: #dc3545; margin-bottom: 10px; display: flex; align-items: center; gap: 6px;">
                                <span style="font-size: 18px;">🚨</span> 狀態：${escapeMapText(rType)}
                            </div>

                            <div style="font-size: 14px; color: #444; line-height: 1.5; margin-bottom: 16px;">
                                <b style="color:#222;">📝 描述：</b>${escapeMapText(rDesc)}
                            </div>

                            <button onclick="window.deleteUserReport(this, ${reportId}, event)" style="width: 100%; padding: 10px; background: #fff; color: #dc3545; border: 1px solid #dc3545; border-radius: 8px; font-weight: bold; cursor: pointer; transition: 0.2s; font-size: 14px; display: flex; justify-content: center; align-items: center; gap: 6px;">
                                <span style="font-size: 16px;">🗑️</span> 解除此通報
                            </button>
                        </div>
                    </div>
                `;

                reportMarker.bindPopup(popupHTML, { maxWidth: 320, minWidth: 250 });
                reportMarker.addTo(window.userReportLayer);

                reportMarker.on('popupopen', function() {
                    const imgBox = document.getElementById(`img-box-${reportId}`);
                    if (imgBox && imgBox.dataset.loaded !== "true") {
                        window.fetchReportImage(imgBox, reportId, null);
                    }
                });
            }
        });
        setDataState('reportState', `通報 ${reports.length} 筆`, 'ready');
    } catch (reportErr) {
        setDataState('reportState', '通報暫時無法取得', 'error');
        console.warn("⚠️ 民眾通報載入失敗:", reportErr);
    }


}
