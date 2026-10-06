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
            vector=L.maplibreGL({style:'https://tiles.openfreemap.org/styles/positron',attribution:'<a href="https://openfreemap.org">OpenFreeMap</a> · <a href="https://www.openmaptiles.org">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
            const gl=vector.getMaplibreMap();
            gl.on('load',()=>{
                clearTimeout(timeout);
                if(switched)return;
                // Prefer local names over duplicate Latin/local labels. Route refs stay intact.
                for(const layer of gl.getStyle().layers) {
                    const text=layer.layout?.['text-field'];
                    if(layer.type==='symbol' && JSON.stringify(text||'').includes('name')) {
                        gl.setLayoutProperty(layer.id,'text-field',['coalesce',['get','name:zh'],['get','name:nonlatin'],['get','name'],['get','name:latin'],['get','name_en']]);
                    }
                }
                if(state)state.textContent='簡潔向量底圖';
            });
            gl.on('error',()=>{if(!gl.isStyleLoaded())fallback();});
            timeout=setTimeout(fallback,15000);
            if(state)state.textContent='底圖載入中';
        } catch {fallback();}
    };
})(window);
