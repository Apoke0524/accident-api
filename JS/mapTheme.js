(function(root) {
    if(window.matchMedia('(max-width:768px)').matches)document.getElementById('map-legend').open=false;
    root.installBasemap=function(map) {
        let vector=null,basic=null,timeout=null,generation=0,mode='vector';
        const state=document.getElementById('mapState');
        const button=document.getElementById('basicMapBtn');
        const showBasic=(failed=false)=>{
            generation++;mode='basic';clearTimeout(timeout);
            if(vector){map.removeLayer(vector);vector=null;}
            if(!basic)basic=L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{
                attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',maxZoom:19
            });
            basic.addTo(map);
            if(state)state.textContent=failed?'新版底圖載入失敗，已使用基本底圖':'基本底圖';
            if(button)button.textContent=failed?'重試新版底圖':'切換新版底圖';
        };
        const showVector=()=>{
          const current=++generation;mode='vector';clearTimeout(timeout);
          if(basic)map.removeLayer(basic);
          if(vector){map.removeLayer(vector);vector=null;}
          if(state)state.textContent='新版底圖載入中';
          if(button)button.textContent='切換基本底圖';
          try {
            if(typeof maplibregl==='undefined'||typeof root.createNavigationVectorLayer!=='function')throw Error('Vector renderer unavailable');
            // Recreate the GL layer after removal; its previous GL context is disposed.
            vector=root.createNavigationVectorLayer({style:'https://tiles.openfreemap.org/styles/liberty'});vector.addTo(map);
            const gl=vector.getMaplibreMap();
            gl.on('load',()=>{
                if(current!==generation)return;
                clearTimeout(timeout);
                const fills={park:'#d5e8c9',landcover_grass:'#d9ebcf',landcover_wood:'#c8dfbf',landuse_residential:'#efede6',landuse_school:'#f2ead8',landuse_hospital:'#f5e4e4',water:'#b4d8e7',building:'#e5e1d8'};
                // Prefer local names over duplicate Latin/local labels. Route refs stay intact.
                for(const layer of gl.getStyle().layers) {
                    if(fills[layer.id] && layer.type==='fill')gl.setPaintProperty(layer.id,'fill-color',fills[layer.id]);
                    if(layer.type==='background')gl.setPaintProperty(layer.id,'background-color','#f6f4ee');
                    if(layer.type==='line' && /^road_/.test(layer.id) && /motorway|trunk_primary|secondary_tertiary|^road_link/.test(layer.id)) {
                        gl.setPaintProperty(layer.id,'line-color',layer.id.endsWith('_casing')?'#d8c9a9':'#fff1ce');
                    }
                    const text=layer.layout?.['text-field'];
                    if(layer.type==='symbol' && JSON.stringify(text||'').includes('name')) {
                        gl.setLayoutProperty(layer.id,'text-field',['coalesce',['get','name:zh'],['get','name:nonlatin'],['get','name'],['get','name:latin'],['get','name_en']]);
                    }
                }
                if(state)state.textContent='新版彩色底圖';
            });
            gl.on('error',()=>{if(current===generation&&!gl.isStyleLoaded())showBasic(true);});
            timeout=setTimeout(()=>{if(current===generation)showBasic(true);},15000);
          } catch {if(current===generation)showBasic(true);}
        };
        button?.addEventListener('click',()=>mode==='basic'?showVector():showBasic());
        showVector();
    };
})(window);
