(function(root) {
    const el=id=>document.getElementById(id),services=root.NavigationServices;
    let searchRequest=null,searchRevision=0,lastSearch=0,searchMarker=null;
    let destination=null,origin=null,routeRequest=null,routeRevision=0,routeLine=null,originMarker=null,picking=false;
    const message=text=>el('routeMessage').textContent=text;
    function cancelRequest(){routeRevision++;routeRequest?.abort();routeRequest=null;picking=false;map.getContainer().classList.remove('pick-route-origin');}
    function directions(){el('googleDirections').href=services.googleDirections(destination,origin);}
    root.stopNavigation=function(){
        cancelRequest();routeLine?.remove();routeLine=null;originMarker?.remove();originMarker=null;
        destination=null;origin=null;el('routePanel').hidden=true;
    };
    async function plan(point) {
        cancelRequest();origin=point;directions();
        const revision=routeRevision,controller=new AbortController();routeRequest=controller;
        const timeout=setTimeout(()=>controller.abort(),15000);message('正在規劃參考路線…');
        try {
            const result=await services.route(origin,destination,controller.signal);
            if(revision!==routeRevision)return;
            // Replace an existing line only after a valid new route arrives.
            routeLine?.remove();originMarker?.remove();
            routeLine=L.polyline(result.points,{color:'#176cc2',weight:5,opacity:.85}).addTo(map);
            originMarker=L.circleMarker([point.lat,point.lng],{radius:6,color:'#fff',weight:2,fillColor:'#176cc2',fillOpacity:1}).addTo(map).bindTooltip('規劃起點');
            map.fitBounds(routeLine.getBounds(),{paddingTopLeft:[24,110],paddingBottomRight:[70,220],maxZoom:16});
            message((result.distance/1000).toFixed(1)+' 公里 · 約 '+Math.max(1,Math.round(result.duration/60))+' 分鐘');
        } catch(error) {
            if(revision!==routeRevision)return;
            message((error.name==='AbortError'?'路線等候逾時，請重試或開啟 Google Maps。':error.message||'無法連線到路線服務，請重試。')+(routeLine?' 保留上一條參考路線。':''));
        } finally {clearTimeout(timeout);if(revision===routeRevision)routeRequest=null;}
    }
    root.startNavigation=function(lat,lng,name='選定目的地') {
        const target={lat,lng};if(!services.pointValid(target))return;
        root.stopNavigation();destination=target;origin=null;directions();map.closePopup();
        root.isFollowMode=false;el('routeDestination').textContent=name;el('routePanel').hidden=false;
        message('使用目前位置，或在地圖上選擇起點。');el('routeGpsBtn').focus();
    };
    function selectPlace(place) {
        searchRequest?.abort();searchRevision++;el('searchResults').hidden=true;
        root.isFollowMode=false;map.setView([place.lat,place.lng],16);
        searchMarker?.remove();
        const card=document.createElement('div'),name=document.createElement('strong'),button=document.createElement('button');
        name.textContent=place.name;button.type='button';button.className='place-route-btn';button.textContent='規劃路線';
        button.addEventListener('click',()=>root.startNavigation(place.lat,place.lng,place.name));card.append(name,button);
        searchMarker=L.marker([place.lat,place.lng]).addTo(map).bindPopup(card).openPopup();
    }
    function searchNotice(text){el('searchResults').replaceChildren();const note=document.createElement('p');note.textContent=text;el('searchResults').append(note);el('searchResults').hidden=false;}
    el('placeSearch').addEventListener('submit',async event=>{
        event.preventDefault();const query=el('placeQuery').value.trim();
        searchRequest?.abort();const revision=++searchRevision;
        if(!query){searchNotice('請輸入地標、店名或完整地址。');return;}
        if(Date.now()-lastSearch<1000){searchNotice('請稍候一秒，再搜尋。');return;}lastSearch=Date.now();
        const controller=new AbortController();searchRequest=controller;
        const timeout=setTimeout(()=>controller.abort(),12000);searchNotice('正在搜尋…');
        try {
            const places=await services.search(query,controller.signal);if(revision!==searchRevision)return;
            if(!places.length){searchNotice('沒有符合的地點；試試完整店名、路名或加上行政區。');return;}
            el('searchResults').replaceChildren();
            for(const place of places) {
                const button=document.createElement('button'),title=document.createElement('strong'),address=document.createElement('small');
                button.type='button';title.textContent=place.name;address.textContent=place.address;button.append(title,address);
                button.addEventListener('click',()=>selectPlace(place));el('searchResults').append(button);
            }
            const credit=document.createElement('p');credit.className='search-credit';credit.textContent='搜尋：Photon / OpenStreetMap';el('searchResults').append(credit);
        }catch(error){if(revision===searchRevision)searchNotice(error.name==='AbortError'?'搜尋等候逾時，請重新搜尋。':error.message||'搜尋無法連線，請重試。');}
        finally{clearTimeout(timeout);if(revision===searchRevision)searchRequest=null;}
    });
    el('placeQuery').addEventListener('input',()=>{searchRevision++;searchRequest?.abort();el('searchResults').hidden=true;});
    el('placeQuery').addEventListener('keydown',event=>{if(event.key==='Escape'){searchRevision++;searchRequest?.abort();el('searchResults').hidden=true;}});
    el('routeGpsBtn').addEventListener('click',()=>{
        const point=services.routeOrigin(typeof latestPosition==='undefined'?null:latestPosition,typeof lastGpsTime==='undefined'?0:lastGpsTime);
        if(!point){message('尚無可用定位。請啟用定位，或點「地圖選起點」。');return;}
        plan(point);
    });
    el('routePickBtn').addEventListener('click',()=>{cancelRequest();picking=true;root.isFollowMode=false;map.getContainer().classList.add('pick-route-origin');message('點一下地圖的空白道路位置，設為起點。');});
    el('routeCloseBtn').addEventListener('click',root.stopNavigation);
    map.on('click',event=>{el('searchResults').hidden=true;if(picking&&destination)plan(event.latlng);});
    map.on('dragstart',()=>root.isFollowMode=false);

    L.Control.Locate=L.Control.extend({onAdd() {
        const container=L.DomUtil.create('div','leaflet-control location-control'),button=L.DomUtil.create('button','',container);
        button.type='button';button.id='locationControl';button.dataset.locationState='idle';button.setAttribute('aria-label','定位未啟用，開啟定位設定');button.setAttribute('aria-haspopup','dialog');
        button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg><span class="location-dot" aria-hidden="true"></span>';
        L.DomEvent.disableClickPropagation(container);L.DomEvent.on(button,'click',()=>el('status').showModal());return container;
    }});
    new L.Control.Locate({position:'bottomright'}).addTo(map);L.control.zoom({position:'bottomright'}).addTo(map);
    el('followLocationBtn').addEventListener('click',()=>{
        const point=services.routeOrigin(typeof latestPosition==='undefined'?null:latestPosition,typeof lastGpsTime==='undefined'?0:lastGpsTime);
        if(!point){root.startTracking?.();return;}
        root.isFollowMode=true;map.setView([point.lat,point.lng],17);el('status').close();
    });
    root.closeNavigationUI=()=>{root.stopNavigation();searchRevision++;searchRequest?.abort();searchMarker?.remove();searchMarker=null;el('searchResults').hidden=true;el('status').close();};
})(window);
