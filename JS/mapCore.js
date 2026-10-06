const API_BASE_URL = window.API_BASE_URL || 'https://accident-api-pilot.xuanweilin805.workers.dev';
function escapeMapText(value) {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value ?? '').replace(/[&<>"']/g, character => entities[character]);
}
const statusDiv = document.getElementById('status');
        // Define initial location 
        const map = L.map('map', { zoomControl: false, attributionControl: true, minZoom:3, maxZoom:19, zoomAnimation:false, markerZoomAnimation:false, fadeAnimation:false }).setView([22.7333, 120.2855], 15);
        map.createPane('historyMarkers');
        map.getPane('historyMarkers').style.zIndex='590';
        // The picture of Yellow Motor --- HAHA
        window.installBasemap(map);

