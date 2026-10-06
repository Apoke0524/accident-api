(function(root) {
    if(window.matchMedia('(max-width:768px)').matches)document.getElementById('map-legend').open=false;
    root.installBasemap=function(map) {
        let vector=null,timeout=null,switched=false;
        const state=document.getElementById('mapState');
        const fallback=()=>{
            if(switched)return;
            switched=true;clearTimeout(timeout);
            if(vector)map.removeLayer(vector);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{
                attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',maxZoom:19
            }).addTo(map);
            if(state)state.textContent='基本底圖';
        };
        document.getElementById('basicMapBtn')?.addEventListener('click',fallback);
        try {
            if(typeof maplibregl==='undefined'||typeof L.maplibreGL!=='function')throw Error('Vector renderer unavailable');
            vector=L.maplibreGL({style:'https://tiles.openfreemap.org/styles/liberty',attribution:'<a href="https://openfreemap.org">OpenFreeMap</a> · <a href="https://www.openmaptiles.org">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
            const gl=vector.getMaplibreMap();
            gl.on('load',()=>{clearTimeout(timeout);if(state&&!switched)state.textContent='向量底圖';});
            gl.on('error',()=>{if(!gl.isStyleLoaded())fallback();});
            timeout=setTimeout(fallback,15000);
            if(state)state.textContent='底圖載入中';
        } catch {fallback();}
    };
    root.reportMarkerIcon=()=>L.divIcon({className:'report-pin',html:'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 4h6l4 14H5L9 4Z"/><path d="M8 9h8M6.5 14h11M3 20h18"/></svg>',iconSize:[36,36],iconAnchor:[18,18]});
    root.createReportLayer=()=>L.markerClusterGroup({
        animate:false,animateAddingMarkers:false,showCoverageOnHover:false,maxClusterRadius:52,
        iconCreateFunction:cluster=>L.divIcon({className:'report-cluster',
            html:`<span class="marker-number" title="${cluster.getChildCount()} 筆民眾通報">${cluster.getChildCount()}</span><span class="marker-unit">通報</span>`,iconSize:[44,44],iconAnchor:[22,22]})
    });
})(window);
