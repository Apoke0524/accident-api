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
    root.reportMarkerIcon=()=>L.divIcon({className:'report-pin',html:'<span aria-hidden="true">!</span>',iconSize:[30,34],iconAnchor:[15,30]});
})(window);
