(function(root) {
    let group = null;
    const mobile=root.matchMedia?.('(max-width:768px)');
    const compact=()=>Boolean(mobile?.matches);
    const isHistory = marker => Number.isInteger(marker.options.historyCount);
    root.historySeverity = function({a1=0,a2=0,unknown=0}) {
        if(a1>0)return {className:'has-a1',tag:'A1',label:'含 A1 死亡事故紀錄'};
        if(unknown>0)return {className:'unclassified',tag:a2>0?'混合':'未分類',label:'含未分類紀錄'};
        return {className:'a2-only',tag:'A2',label:'A2 受傷等事故紀錄'};
    };
    root.historyMarkerIcon = function(area) {
        const severity=root.historySeverity(area);
        const size=area.a1>0?(compact()?30:36):(compact()?24:28);
        return L.divIcon({className:`history-pin ${severity.className} ${area.eligible?'priority':'ordinary'}`,
            html:`<span class="marker-number">${area.count}</span><span class="marker-type">${severity.tag}</span>`,
            iconSize:[size,size],iconAnchor:[size/2,size/2]});
    };
    root.keepHistoryPopupVisible = function(marker) {
        marker.on('popupopen',({popup})=>{
            const article=popup.getElement()?.querySelector('.area-card');
            if(!article)return;
            const collapseLegend=()=>{
                if(root.matchMedia?.('(max-width:768px)').matches) {
                    const legend=document.getElementById('map-legend');
                    if(legend)legend.open=false;
                }
            };
            collapseLegend();
            // Keep the DOM node so update() does not reset an expanded <details>.
            popup.setContent(article);
            const details=article.querySelector('.area-explanation');
            if(details)details.ontoggle=()=>{collapseLegend();popup.update();};
        });
    };
    root.createReportLayer = function() {
        if (group) return group;
        group = L.markerClusterGroup({
            animate:false, animateAddingMarkers:false, showCoverageOnHover:false,
            disableClusteringAtZoom:18,
            maxClusterRadius:64, spiderfyDistanceMultiplier:1.5,
            iconCreateFunction(cluster) {
                const children = cluster.getAllChildMarkers();
                const historical=children.filter(isHistory);
                const history=historical.reduce((n,m)=>n+m.options.historyCount,0);
                const a1=historical.reduce((n,m)=>n+(m.options.historyA1||0),0);
                const a2=historical.reduce((n,m)=>n+(m.options.historyA2||0),0);
                const unknown=historical.reduce((n,m)=>n+(m.options.historyUnknown||0),0);
                const reports = children.filter(m=>!isHistory(m)).length;
                const pastReports=children.filter(m=>!isHistory(m)&&root.ReportPresentation?.historical(m.options.reportData)).length;
                const priorities=historical.filter(m=>m.options.historyArea?.eligible).length;
                const total=history+reports;
                const size=(compact()?34:40)+(total<10?0:total<100?4:8);
                // A display total, not deduplicated accidents. Hover stays brief; the accessible label keeps the full meaning.
                // the standard cluster click still zooms or expands individual coloured markers.
                const label=`${total} 項資料；歷史紀錄 ${history} 筆（死亡事故 A1 ${a1}、受傷等事故 A2 ${a2}${unknown?`、未分類 ${unknown}`:''}）；民眾通報 ${reports} 筆。${priorities?`其中 ${priorities} 個重點區域。`:''}點擊展開，合計不是獨立事故數。`;
                const breakdown=[];
                if(history)breakdown.push(`A1：${a1}`,`A2：${a2}`);
                if(unknown)breakdown.push(`未分類：${unknown}`);
                if(reports)breakdown.push(`通報：${reports}${pastReports?`（歷史：${pastReports}）`:''}`);
                cluster.bindTooltip(breakdown.join(' · '),{className:'data-cluster-tooltip',direction:'top',offset:[0,-22]});
                return L.divIcon({
                    className:'data-cluster'+(priorities?' has-priority':''),
                    html:`<span class="marker-number" aria-label="${label}">${total}</span>`,
                    iconSize:[size,size],iconAnchor:[size/2,size/2]
                });
            }
        });
        return group;
    };
    // Both categories share visual clustering, but replacing one must retain the other.
    root.replaceMapMarkers = function(kind, markers) {
        const layer = root.createReportLayer();
        const history = kind === 'history';
        layer.removeLayers(layer.getLayers().filter(m=>isHistory(m)===history));
        layer.addLayers(markers);
        return layer;
    };
    root.reportMarkerIcon = (report) => L.divIcon({
        className:'report-pin'+(root.ReportPresentation?.historical(report)?' report-pin-historical':''),
        html:'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5h14v11H10l-5 4V5Z"/><path d="M9 9h6M9 12h4"/></svg>',
        iconSize:compact()?[28,28]:[30,30], iconAnchor:compact()?[14,14]:[15,15]
    });
    mobile?.addEventListener?.('change',()=>{
        if(!group)return;
        for(const marker of group.getLayers()) {
            const area=marker.options.historyArea;
            marker.setIcon?.(isHistory(marker)?root.historyMarkerIcon(area||{count:marker.options.historyCount,a1:marker.options.historyA1,a2:marker.options.historyA2,unknown:marker.options.historyUnknown}):root.reportMarkerIcon(marker.options.reportData));
        }
        group.refreshClusters?.();
    });
})(window);
