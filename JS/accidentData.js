let markers = null;
let historicalAreas = [];
window.accidentPoints = [];
window.userReportedData = [];
window.userReportLayer = null; // Shared visual group; report data stays separate.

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
    if (!confirm("確定現場狀況已排除，要下架這個通報嗎？紀錄會保留。")) return;

    element.innerHTML = "下架中…";
    element.disabled = true;

    try {
        const delRes = await fetch(`${API_BASE_URL}/api/reports/${reportId}`, { method: 'DELETE' });

        if (delRes.ok) {
            window.userReportedData = window.userReportedData.filter(r => r.id !== reportId);
            setDataState('reportState',`通報 ${window.userReportedData.length} 筆`,'ready');

            // Remove only its public map marker; the server retains the report.
            if (window.userReportLayer) {
                window.userReportLayer.eachLayer(function (layer) {
                    if (layer.reportId === reportId) {
                        window.userReportLayer.removeLayer(layer);
                    }
                });
            }

            if (typeof map !== 'undefined') map.closePopup();
            alert("通報已下架，紀錄保留。");
        } else {
            alert("下架失敗，請稍後重試。");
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
    markers = window.createReportLayer().addTo(map);

    try {
        // 1. 讀取靜態資料 (A1 紅色 / A2 藍色 實心小圓點)
        const { records: accidents, metadata } = await window.loadHistoricalRecords();
        window.historyMetadata = metadata;
        const qualityNote=document.getElementById('historyQualityNote');
        if(qualityNote && metadata.quality) {
            const q=metadata.quality;
            const period=metadata.period?`${metadata.period.start.slice(0,10)}–${metadata.period.end.slice(0,10)}`:'未知';
            qualityNote.textContent=`擷取 ${metadata.capturedAt?.slice(0,10)||'未提供'} · 事故期間${period}；${q.exactDuplicateRows} 筆重複內容列保留，尚未確認獨立事故數。`;
        }

        historicalAreas = window.HistoryAreas.group(accidents);
        window.historyExcludedCount=accidents.length-historicalAreas.reduce((n,a)=>n+a.count,0);
        window.accidentPoints = historicalAreas.filter(area=>area.eligible);
        renderHistoricalAreas();

        setDataState('historyState', `歷史紀錄 ${accidents.length.toLocaleString()} 筆`, 'ready');
    } catch (err) {
        console.error(err);
        const statusDiv = document.getElementById('status');
        setDataState('historyState', '歷史資料載入失敗', 'error');
    }
}

function renderHistoricalAreas() {
    if(!markers)return;
    const showAll=document.getElementById('historyView')?.value==='all';
    const visible=historicalAreas.filter(area=>showAll||area.eligible);
    window.replaceMapMarkers('history',visible.map(area=>{
        const severity=window.historySeverity(area);
        const marker=L.marker([area.lat,area.lng],{pane:'historyMarkers',historyArea:area,historyCount:area.count,historyA1:area.a1,historyA2:area.a2,historyUnknown:area.unknown,title:`${area.eligible?'重點區域 · ':''}歷史紀錄 ${area.count} 筆 · ${severity.label}`,icon:window.historyMarkerIcon(area)});
        marker.bindPopup(`<article class="area-card ${severity.className}"><div class="area-eyebrow"><span class="severity-chip">${severity.label}</span><small>${area.eligible?'重點區域':'一般區域'}</small></div><h3>${area.count}<span> 筆原始紀錄</span></h3><p class="area-site">${escapeMapText(area.site)}</p><div class="area-breakdown"><div class="a1-stat"><span>死亡事故 <small>A1</small></span><strong>${area.a1}<small> 筆</small></strong></div><div class="a2-stat"><span>受傷等事故 <small>A2</small></span><strong>${area.a2}<small> 筆</small></strong></div>${area.unknown?`<div><span>未分類</span><strong>${area.unknown} 筆</strong></div>`:''}</div><details class="area-explanation"><summary>分類與資料說明</summary><p>A1：當場或 24 小時內死亡；A2：受傷或超過 24 小時死亡。筆數為原始紀錄，並非死傷人數或已去重事故數。</p><p>橘色個別標記表示有 A1 紀錄；群聚使用淺色圓圈，數字包含其中所有類別。錨點周圍 50 公尺彙整，至少 1 筆 A1 或 3 筆 A2 列為重點；缺少日期與事件 ID，無法計算事故機率。</p></details></article>`,{maxWidth:300,autoPanPaddingTopLeft:[12,145],autoPanPaddingBottomRight:[12,140]});
        window.keepHistoryPopupVisible(marker);
        return marker;
    }));
    const summary=document.getElementById('areaSummary');
    if(summary)summary.textContent=`顯示 ${visible.length} 個區域 · 警示 ${window.accidentPoints.length} 個重點區域；${window.historyExcludedCount||0} 筆座標超出試行範圍，暫不顯示。`;
    const focus=document.getElementById('focusPriorityBtn');
    if(focus){focus.disabled=!window.accidentPoints.length;focus.textContent=`查看 ${window.accidentPoints.length} 個重點區域範圍`;}
}
document.getElementById('historyView')?.addEventListener('change',renderHistoricalAreas);
document.getElementById('focusPriorityBtn')?.addEventListener('click',()=>{
    if(!window.accidentPoints.length)return;
    map.fitBounds(window.accidentPoints.map(area=>[area.lat,area.lng]),{padding:[45,90],maxZoom:14});
    document.getElementById('map-legend')?.close();
});

function setDataState(id, text, state) {
    const element = document.getElementById(id);
    if (element) {
        element.textContent = state === 'ready' ? '' : text;
        element.dataset.state = state;
        element.hidden = state === 'ready';
    }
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
            window.userReportLayer = window.createReportLayer().addTo(map);
        }
        window.replaceMapMarkers('reports', []);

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
                    icon: window.reportMarkerIcon(), title:'民眾通報：'+rType
                });

                reportMarker.reportId = reportId;

                const popup = window.createBeautifulPopup(reportId, rType, rDesc, '', reportMarker,report.canResolve===true,report);
                reportMarker.bindPopup(popup, {maxWidth:280});
                reportMarker.addTo(window.userReportLayer);

            }
        });
        setDataState('reportState', `通報 ${reports.length} 筆`, 'ready');
    } catch (reportErr) {
        setDataState('reportState', '通報暫時無法取得', 'error');
        console.warn("⚠️ 民眾通報載入失敗:", reportErr);
    }


}
