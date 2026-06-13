// 現在會遇到讀取資料分為三層:第一層(第0秒):民眾通報、第二層(第3秒):大部分靜態資料、第三層(第5秒):全部靜態資料。
// 解決辦法:現在正在寫另一種讀取方式，讓他先全部放在一個陣列裡面，之後再一次放上去，但速度沒比較快。
// 所以還在想辦法 --- QQ 

let latestPosition = null;
        let isFollowMode = true; 
        let userMarker = null;
        let routingControl = null;
        let updateCount = 0;

        /* motoIcon、markers : 設定縮小、放大會如何作動 */
        const motoIcon = L.icon({ 
            iconUrl: 'https://cdn-icons-png.flaticon.com/512/3721/3721619.png', 
            iconSize: [45, 45], 
            iconAnchor: [22, 45],
            popupAnchor: [0, -40],
            className: 'smooth-moto-marker'
        });

        const markers = L.markerClusterGroup({
            iconCreateFunction: (cluster) => L.divIcon({ html: `<div class="cone-cluster"><span class="cone-count">${cluster.getChildCount()}</span></div>`, className: 'custom-cluster-icon', iconSize: L.point(40, 40) })
        });

        // 資料庫抓資料 : A1、A2、座標等等
        async function loadAccidentData() {
            try {
                const response = await fetch('https://accident-api-6js1.onrender.com/api/accidents');
                const accidents = await response.json();
                
                // 建立一個空陣列，用來暫存所有的標記
                const markerArray = []; 
                
                accidents.forEach(acc => {
                    const lat = parseFloat(acc.lat || acc.latitude);
                    const lng = parseFloat(acc.lng || acc.longitude);
                    
                    if (!isNaN(lat) && !isNaN(lng)) {
                        const loc = acc.site || "none"; 
                        const time = acc.date || acc.occurrence_date || "none"; 
                        const type = acc.type || "A2";

                        const color = (type === 'A1') ? '#ff0000' : '#0000ff';
                        const marker = L.circleMarker([lat, lng], { 
                            radius: 8, 
                            fillColor: color, 
                            color: "#fff", 
                            weight: 2, 
                            fillOpacity: 0.8 
                        });
                        
                        marker.bindPopup(`
                            <div style="font-size:14px; line-height:1.5;">
                                <b style="color:${color};">${type === 'A1' ? '⚠️ A1 死亡事故' : 'ℹ️ A2 受傷事故'}</b><br>
                                <b>地點：</b>${loc}<br>
                            </div>
                        `);
                        
                        markerArray.push(marker); 
                    }
                });
                
                markers.addLayers(markerArray); 
                map.addLayer(markers);
                
            } catch (err) { 
                console.error(err);
                document.getElementById('status').innerHTML = "API 連線失敗"; 
            }
        }