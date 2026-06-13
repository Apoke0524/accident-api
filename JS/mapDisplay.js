const API_BASE_URL = `http://${window.location.hostname}:5051`;

window.createBeautifulPopup = function(id, type, description, imageUrl, marker) {
    const popupContent = document.createElement('div');
    popupContent.style.display = "flex";
    popupContent.style.flexDirection = "column";
    popupContent.style.gap = "10px";
    popupContent.style.minWidth = "200px";

    let imageHtml = "";
    // 🛡️ 防護網 1：確保 imageUrl 真的是字串，且不是空的，才渲染圖片
    if (typeof imageUrl === 'string' && imageUrl.trim() !== "") {
        imageHtml = `<img src="${imageUrl}" style="width: 100%; height: 180px; object-fit: cover; object-position: top center; border-radius: 6px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">`;
    }

    const textAndBtnHtml = `
        <div style="font-family: sans-serif;">
            <h4 style="margin: 0 0 5px 0; color: #dc3545; font-size: 16px; font-weight: bold;">🚨 ${type}</h4>
            <p style="margin: 0 0 12px 0; color: #555; font-size: 14px; line-height: 1.4;">
                ${typeof description === 'string' && description.trim() !== "" ? description : "無詳細說明"}
            </p>
            <button class="resolve-btn" style="width: 100%; background: #28a745; color: white; border: none; padding: 10px; border-radius: 6px; cursor: pointer; font-weight: bold; box-shadow: 0 2px 4px rgba(40,167,69,0.3);">
                ✅ 狀況已排除
            </button>
        </div>
    `;

    popupContent.innerHTML = imageHtml + textAndBtnHtml;

    // 綁定刪除事件
    const resolveBtn = popupContent.querySelector('.resolve-btn');
    resolveBtn.addEventListener('click', async () => {
        if (confirm(`確定要解除這筆「${type}」的狀況並刪除通報嗎？`)) {
            
            resolveBtn.disabled = true;
            resolveBtn.innerText = "處理中...";

            try {
                // 📡 呼叫 Java 後端 DELETE API (套用自動導航網址)
                if (id) {
                    const response = await fetch(`${API_BASE_URL}/api/reports/${id}`, {
                        method: "DELETE"
                    });
                    
                    if (!response.ok) {
                        throw new Error("後端刪除失敗");
                    }
                }

                // 成功後關閉氣球並拔除標記
                map.closePopup();
                marker.remove(); 
                alert("✅ 狀況已排除！資料庫已同步清除。");
                
            } catch (error) {
                console.error("刪除錯誤:", error);
                alert("❌ 刪除失敗，請確認 Java 後端伺服器狀態。");
                resolveBtn.disabled = false;
                resolveBtn.innerText = "✅ 狀況已排除";
            }
        }
    });

    return popupContent;
};

document.addEventListener("DOMContentLoaded", () => {
    
    // 🌟 建立一個「即時通報專用」的獨立收納盒 (完全不會干擾你的 accidentData)
    const reportClusterGroup = L.markerClusterGroup({
        chunkedLoading: true,
        maxClusterRadius: 50 // 收納半徑
    });
    map.addLayer(reportClusterGroup);

    async function loadExistingReports() {
        try {
            const response = await fetch(`${API_BASE_URL}/api/get-reports?t=${new Date().getTime()}`);
            if (!response.ok) throw new Error("無法連接到後端伺服器");

            const reports = await response.json();
            
            const customWarningIcon = L.divIcon({
                className: 'custom-warning-marker',
                html: `<div style="background-color: #dc3545; color: white; border-radius: 50%; width: 25px; height: 25px; display: flex; justify-content: center; align-items: center; font-weight: bold; border: 2px solid white; box-shadow: 0 0 5px rgba(0,0,0,0.5);">!</div>`,
                iconSize: [25, 25]
            });

            reports.forEach(report => {
                // 🚨 把原本的 .addTo(map) 拿掉
                const marker = L.marker([report.latitude, report.longitude], { icon: customWarningIcon });
                
                const popupDom = window.createBeautifulPopup(
                    report.id, 
                    report.type, 
                    report.description, 
                    report.imageUrl, 
                    marker
                );
                marker.bindPopup(popupDom, { maxWidth: 260 });

                // 🌟 把它丟進專屬的收納盒裡
                reportClusterGroup.addLayer(marker);
            });

        } catch (error) {
            console.error("載入失敗:", error);
        }
    }

    loadExistingReports();
});

map.on('zoomstart', () => {
    if (userMarker && userMarker.getElement()) {
        // 瞬間關閉平滑特效 (transition 設為 none)
        userMarker.getElement().style.transition = 'none';
    }
});

// 2. 當地圖「結束縮放」時
map.on('zoomend', () => {
    if (userMarker && userMarker.getElement()) {
        // 延遲 100 毫秒，等 Leaflet 把新座標徹底計算完畢後，再把平滑特效加回來
        setTimeout(() => {
            if (userMarker.getElement()) {
                userMarker.getElement().style.transition = 'transform 0.5s linear';
            }
        }, 100); 
    }
});