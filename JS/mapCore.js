const API_BASE_URL = window.API_BASE_URL || location.origin;
function escapeMapText(value) {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value ?? '').replace(/[&<>"']/g, character => entities[character]);
}
const statusDiv = document.getElementById('status');
        // Define initial location 
        const map = L.map('map', { rotate:true,dragRotate:false,touchRotate:false,shiftKeyRotate:false,rotateControl:false,zoomControl: false, attributionControl: true, minZoom:3, maxZoom:19, zoomAnimation:false, markerZoomAnimation:false, fadeAnimation:false }).setView([22.7333, 120.2855], 15);
        map.createPane('historyMarkers');
        map.getPane('historyMarkers').style.zIndex='590';
        // Mobile browser toolbars can resize the map without a navigation event.
        if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>map.invalidateSize({pan:false})).observe(map.getContainer());
        window.installBasemap(map);

