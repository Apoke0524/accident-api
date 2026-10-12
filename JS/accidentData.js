let markers = null;
let historicalAreas = [];
window.accidentPoints = [];
window.voiceHistoryPoints = [];
window.userReportedData = [];
window.routingHistory = null;
window.routingReportsReady = false;
window.routingReports = null;
window.userReportLayer = null; // Shared visual group; report data stays separate.

const riderIcons = {
    arrow: L.divIcon({className:'rider-position',iconSize:[32,32],iconAnchor:[16,16],html:'<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3L28 27L16 22L4 27Z" fill="#176cc2" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></svg>'}),
    dot: L.divIcon({className:'rider-position',iconSize:[32,32],iconAnchor:[16,16],html:'<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="8" fill="#176cc2" stroke="#fff" stroke-width="3"/></svg>'})
};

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
            if(window.routingReports)window.routingReports=window.routingReports.filter(r=>r.id!==reportId);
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

const historyLoads=new Map();let historyRevision=0,historyCity=null,historyMoveTimer,historyPending=null,requestedHistoryCity=null;
window.ensureHistoryForPoint = function(point) {
    const city=window.historyCityForPoint(point);
    if(city===historyCity&&Array.isArray(window.routingHistory))return Promise.resolve();
    if(city===requestedHistoryCity&&historyPending)return historyPending;
    requestedHistoryCity=city;
    const pending=loadHistoryForPoint(point).finally(()=>{if(historyPending===pending)historyPending=null;});
    historyPending=pending;return pending;
};
async function loadHistoryForPoint(point) {
    const city=window.historyCityForPoint(point);
    if(city===historyCity&&Array.isArray(window.routingHistory))return;
    const revision=++historyRevision;
    window.routingHistory=null;window.accidentPoints=[];window.voiceHistoryPoints=[];
    historicalAreas=[];if(markers)window.replaceMapMarkers('history',[]);
    const loadingSummary=document.getElementById('areaSummary');if(loadingSummary)loadingSummary.textContent='正在載入所選地區資料…';
    const loadingFocus=document.getElementById('focusPriorityBtn');if(loadingFocus)loadingFocus.disabled=true;
    setDataState('historyState',city==='TPE'?'臺北歷史資料載入中':'歷史資料載入中','loading');
    try {
        if(!historyLoads.has(city))historyLoads.set(city,window.loadHistoricalRecords(city).catch(error=>{historyLoads.delete(city);throw error;}));
        const {records:accidents,metadata}=await historyLoads.get(city);
        if(revision!==historyRevision)throw Error('地圖地區已切換，請重新規劃。');
        historyCity=city;
        window.routingHistory = accidents;
        window.historyMetadata = metadata;
        const citySelector=document.getElementById('historyCity');if(citySelector)citySelector.value=city;
        const qualityNote=document.getElementById('historyQualityNote');
        const limitsNote=document.getElementById('historyLimitsNote');
        if(limitsNote)limitsNote.textContent=metadata.officialEventId?'台北資料已核對官方事故主檔識別與日期；歷史累計不代表目前事故機率。座標缺少或異常的紀錄不繪製，也不納入沿線比較。':'高雄原始資料缺少事故日期與事件識別，紀錄數不代表獨立事故數或事故機率。座標超出來源檢查範圍的紀錄不繪製。';
        if(qualityNote && metadata.quality) {
            const q=metadata.quality;
            const period=metadata.period?`${metadata.period.start.slice(0,10)}–${metadata.period.end.slice(0,10)}`:'未知';
            qualityNote.textContent=metadata.officialEventId?`臺北市 · 事故期間 ${period} · 官方事故主檔 ${metadata.sourceCount.toLocaleString()} 筆；${metadata.excludedCoordinates.toLocaleString()} 筆座標缺少或異常，暫不繪製。`:`高雄市 · 擷取 ${metadata.capturedAt?.slice(0,10)||'未提供'} · 事故期間${period}；${q.exactDuplicateRows} 筆重複內容列保留，尚未確認獨立事故數。`;
        }

        historicalAreas = window.HistoryAreas.group(accidents);
        window.historyExcludedCount=(metadata.excludedCoordinates||0)+accidents.length-historicalAreas.reduce((n,a)=>n+a.count,0);
        window.accidentPoints = historicalAreas.filter(area=>area.eligible);
        window.voiceHistoryPoints = historicalAreas.filter(area=>area.a1>0||area.a2>0);
        renderHistoricalAreas();

        setDataState('historyState', `歷史紀錄 ${accidents.length.toLocaleString()} 筆`, 'ready');
    } catch (err) {
        if(revision!==historyRevision)throw err;
        window.routingHistory = null;historyCity=null;
        console.error(err);
        const statusDiv = document.getElementById('status');
        setDataState('historyState', '歷史資料載入失敗', 'error');
        throw Error('歷史資料尚未取得，請稍後重新規劃。');
    }
}
async function loadAccidentData() {
    void loadUserReports();
    markers=window.createReportLayer().addTo(map);
    map.on('moveend',()=>{clearTimeout(historyMoveTimer);historyMoveTimer=setTimeout(()=>{
        const point=map.getCenter();if(window.historyCityForPoint(point)!==historyCity)void window.ensureHistoryForPoint(point).catch(()=>{});else renderHistoricalAreas();
    },300);});
    await window.ensureHistoryForPoint(map.getCenter()).catch(()=>{});
}

function renderHistoricalAreas() {
    if(!markers)return;
    const showAll=document.getElementById('historyView')?.value==='all';
    const bounds=map.getBounds?.().pad(.25);
    const visible=historicalAreas.filter(area=>(showAll||area.eligible)&&(!bounds||bounds.contains([area.lat,area.lng])));
    window.replaceMapMarkers('history',visible.map(area=>{
        const severity=window.historySeverity(area);
        const marker=L.marker([area.lat,area.lng],{pane:'historyMarkers',historyArea:area,historyCount:area.count,historyA1:area.a1,historyA2:area.a2,historyUnknown:area.unknown,title:`${area.eligible?'重點區域 · ':''}歷史紀錄 ${area.count} 筆 · ${severity.label}`,icon:window.historyMarkerIcon(area)});
        marker.bindPopup(`<article class="area-card ${severity.className}"><div class="area-eyebrow"><span class="severity-chip">${severity.label}</span><small>${area.eligible?'重點區域':'一般區域'}</small></div><h3>${area.count}<span> 筆原始紀錄</span></h3><p class="area-site">${escapeMapText(area.site)}</p><div class="area-breakdown"><div class="a1-stat"><span>死亡事故 <small>A1</small></span><strong>${area.a1}<small> 筆</small></strong></div><div class="a2-stat"><span>受傷等事故 <small>A2</small></span><strong>${area.a2}<small> 筆</small></strong></div>${area.unknown?`<div><span>未分類</span><strong>${area.unknown} 筆</strong></div>`:''}</div><details class="area-explanation"><summary>分類與資料說明</summary><p>A1：當場或 24 小時內死亡；A2：受傷或超過 24 小時死亡。筆數為原始紀錄，並非死傷人數或已去重事故數。</p><p>橘色個別標記表示有 A1 紀錄；群聚使用淺色圓圈，數字包含其中所有類別。錨點周圍 50 公尺彙整，至少 1 筆 A1 或 3 筆 A2 列為重點；${window.historyMetadata?.officialEventId?"台北資料已核對官方事故主檔識別與日期；歷史累計不代表目前事故機率。":"缺少日期與事件 ID，無法計算事故機率。"}</p></details></article>`,{maxWidth:300,autoPanPaddingTopLeft:[12,145],autoPanPaddingBottomRight:[12,140]});
        window.keepHistoryPopupVisible(marker);
        return marker;
    }));
    const summary=document.getElementById('areaSummary');
    if(summary)summary.textContent=`目前畫面顯示 ${visible.length} 個區域 · 全區 ${window.accidentPoints.length} 個重點區域；${(window.historyExcludedCount||0).toLocaleString()} 筆座標缺少或超出來源檢查範圍，暫不顯示。`;
    const focus=document.getElementById('focusPriorityBtn');
    if(focus){focus.disabled=!window.accidentPoints.length;focus.textContent=`查看 ${window.accidentPoints.length} 個重點區域範圍`;}
}
document.getElementById('historyView')?.addEventListener('change',renderHistoricalAreas);
document.getElementById('historyCity')?.addEventListener('change',event=>{
    map.setView(event.target.value==='TPE'?[25.0330,121.5654]:[22.7333,120.2855],14);
    void window.ensureHistoryForPoint(map.getCenter()).catch(()=>{});
});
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
    window.routingReportsReady = false;
    window.routingReports = null;
    setDataState('reportState', '通報載入中', 'loading');
    try {
        const resR = await fetch(`${API_BASE_URL}/api/reports`, { signal: AbortSignal.timeout(35000) });
        if (!resR.ok) throw new Error(`通報讀取失敗 (${resR.status})`);
        const reportsData = await resR.json();
        const reports = Array.isArray(reportsData) ? reportsData : reportsData?.data;
        if(!Array.isArray(reports))throw Error('通報格式不完整');
        const routingReports=reports.map(report=>({id:report?.id,status:report?.status||'active',latitude:report?.latitude??report?.lat??report?.y,longitude:report?.longitude??report?.lng??report?.x}));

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
                    status: 'active',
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
        window.routingReports = routingReports;
        window.routingReportsReady = true;
        setDataState('reportState', `通報 ${reports.length} 筆`, 'ready');
    } catch (reportErr) {
        window.routingReportsReady = false;
        setDataState('reportState', '通報暫時無法取得', 'error');
        console.warn("⚠️ 民眾通報載入失敗:", reportErr);
    }


}
