(function(root) {
    let group = null;
    const isHistory = marker => Number.isInteger(marker.options.historyCount);
    root.historySeverity = function({a1=0,a2=0,unknown=0}) {
        if(a1>0)return {className:'has-a1',tag:'含 A1',label:'含 A1 死亡事故紀錄'};
        if(unknown>0)return {className:'unclassified',tag:a2>0?'混合':'未分類',label:'含未分類紀錄'};
        return {className:'a2-only',tag:'A2',label:'A2 受傷等事故紀錄'};
    };
    root.historyMarkerIcon = function(area) {
        const severity=root.historySeverity(area);
        return L.divIcon({className:`history-pin ${severity.className} ${area.eligible?'priority':'ordinary'}`,
            html:`<span class="marker-number">${area.count}</span><span class="marker-type">${severity.tag}</span>`,
            iconSize:[44,44],iconAnchor:[22,22]});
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
            maxClusterRadius:64, spiderfyDistanceMultiplier:1.5,
            iconCreateFunction(cluster) {
                const children = cluster.getAllChildMarkers();
                const history = children.filter(isHistory).reduce((n,m)=>n+m.options.historyCount,0);
                const historical=children.filter(isHistory);
                const severity=root.historySeverity({
                    a1:historical.reduce((n,m)=>n+(m.options.historyA1||0),0),
                    a2:historical.reduce((n,m)=>n+(m.options.historyA2||0),0),
                    unknown:historical.reduce((n,m)=>n+(m.options.historyUnknown||0),0)
                });
                const reports = children.filter(m=>!isHistory(m)).length;
                const mixed = history > 0 && reports > 0;
                const badge = (count,unit,color,tag='') => `<span class="cluster-badge ${color}"><span class="marker-number">${count}</span><span class="marker-unit">${unit}</span>${tag?`<span class="cluster-type">${tag}</span>`:''}</span>`;
                return L.divIcon({
                    className:mixed?'mixed-cluster':history?`area-cluster ${severity.className}`:'report-cluster',
                    html:mixed?badge(history,'筆紀錄',`history-badge ${severity.className}`,severity.tag)+badge(reports,'筆通報','report-badge'):
                        `<span class="marker-number">${history||reports}</span><span class="marker-unit">${history?'筆紀錄':'筆通報'}</span>${history?`<span class="cluster-type">${severity.tag}</span>`:''}`,
                    iconSize:mixed?[96,48]:[48,48], iconAnchor:mixed?[48,24]:[24,24]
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
    root.reportMarkerIcon = () => L.divIcon({
        className:'report-pin',
        html:'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 5h14v11H10l-5 4V5Z"/><path d="M9 9h6M9 12h4"/></svg>',
        iconSize:[36,36], iconAnchor:[18,18]
    });
})(window);
