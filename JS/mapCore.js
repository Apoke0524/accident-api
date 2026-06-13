const statusDiv = document.getElementById('status');
        // Define initial location 
        const map = L.map('map', { zoomControl: false, attributionControl: false }).setView([22.7333, 120.2855], 15);
        // The picture of Yellow Motor --- HAHA
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);

