const customGeocoder = L.Control.Geocoder.nominatim({
    geocodingQueryParams: {
        'accept-language': 'zh-TW,zh;q=0.9', // 強制回傳繁體中文
        'countrycodes': 'tw'                 // 鎖定只搜尋台灣
    }
});

const geocoder = L.Control.geocoder({ 
    geocoder: customGeocoder,  
    // Nominatim does not support suggestions. Disable the delayed request that
    // can supersede an Enter search in recent geocoder releases.
    suggestMinLength: Infinity,
    collapsed: false,
    defaultMarkGeocode: false, 
    placeholder: "搜尋台灣地點或地址..."
})
.on('markgeocode', function(e) {
    const center = e.geocode.center;
    map.setView(center, 16);
    isFollowMode = false;
    L.marker(center).addTo(map).bindPopup(`<b>${escapeMapText(e.geocode.name)}</b><br><button onclick="startNavigation(${center.lat}, ${center.lng})" style="margin-top:8px; cursor:pointer;">開始導航</button>`).openPopup();
}).addTo(map);

window.startNavigation = function(destLat, destLng) {
    if (typeof routingControl !== 'undefined' && routingControl) {
        map.removeControl(routingControl);
    }
    
    if (typeof latestPosition === 'undefined' || !latestPosition || Date.now()-lastGpsTime>3000 || latestPosition.coords.accuracy>50) {
        alert("⚠️ 無法規劃路線：尚未取得您的真實 GPS 定位，請稍候或確認是否已允許定位權限！");
        return;
    }

    routingControl = L.Routing.control({
        router: L.Routing.osrmv1({ serviceUrl: 'https://router.project-osrm.org/route/v1' }),
        waypoints: [ 
            L.latLng(latestPosition.coords.latitude, latestPosition.coords.longitude), 
            L.latLng(destLat, destLng) 
        ],
        createMarker: (i, wp) => (i === 0 ? null : L.marker(wp.latLng)),
        lineOptions: { styles: [{ color: '#3388ff', opacity: 0.7, weight: 6 }] },
        addWaypoints: false, 
        draggableWaypoints: false, 
        fitSelectedRoutes: true
    }).addTo(map);
};

L.Control.Locate = L.Control.extend({
    onAdd: function(map) {
        const container = L.DomUtil.create('div', 'leaflet-bar leaflet-control');
        const btn = L.DomUtil.create('a', '', container);
        btn.title = '定位到我的位置'; btn.setAttribute('aria-label', '定位到我的位置');
        btn.innerHTML = '🎯'; btn.href = '#'; btn.style.fontSize = '18px'; btn.style.lineHeight = '30px'; btn.style.textAlign = 'center';
        L.DomEvent.on(btn, 'click', function(e) {
            L.DomEvent.stop(e); isFollowMode = true;
            if (latestPosition && Date.now()-lastGpsTime<=3000) map.flyTo([latestPosition.coords.latitude, latestPosition.coords.longitude], 17);
            else window.startTracking?.();
        });
        return container;
    }
});
new L.Control.Locate({ position: 'bottomright' }).addTo(map);
L.control.zoom({ position: 'bottomright' }).addTo(map);

map.on('dragstart', () => isFollowMode = false);
