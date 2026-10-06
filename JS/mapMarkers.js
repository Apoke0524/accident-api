(function(root) {
    let group = null;
    const isHistory = marker => Number.isInteger(marker.options.historyCount);
    root.createReportLayer = function() {
        if (group) return group;
        group = L.markerClusterGroup({
            animate:false, animateAddingMarkers:false, showCoverageOnHover:false,
            maxClusterRadius:64, spiderfyDistanceMultiplier:1.5,
            iconCreateFunction(cluster) {
                const children = cluster.getAllChildMarkers();
                const history = children.filter(isHistory).reduce((n,m)=>n+m.options.historyCount,0);
                const reports = children.filter(m=>!isHistory(m)).length;
                const mixed = history > 0 && reports > 0;
                const badge = (count,unit,color) => `<span class="cluster-badge ${color}"><span class="marker-number">${count}</span><span class="marker-unit">${unit}</span></span>`;
                return L.divIcon({
                    className:mixed?'mixed-cluster':history?'area-cluster':'report-cluster',
                    html:mixed?badge(history,'筆紀錄','history-badge')+badge(reports,'筆通報','report-badge'):
                        `<span class="marker-number">${history||reports}</span><span class="marker-unit">${history?'筆紀錄':'筆通報'}</span>`,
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
