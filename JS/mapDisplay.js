
window.createBeautifulPopup = function(id, type, description, imageUrl, marker) {
    const popupContent = document.createElement('div');
    popupContent.className = 'report-card';

    let imageHtml = "";
    //確保 imageUrl 真的是字串，且不是空的，才渲染圖片
    if (typeof imageUrl === 'string' && /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-zA-Z0-9+/=\r\n]+$/.test(imageUrl)) {
        imageHtml = `<img src="${imageUrl}" style="width: 100%; height: 180px; object-fit: cover; object-position: top center; border-radius: 6px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">`;
    }

    if (!imageHtml) imageHtml = '<div id="img-box-'+id+'" class="report-photo-placeholder">現場照片載入中…</div>';
    popupContent.innerHTML = '<small class="report-card-kicker">民眾通報</small><h3>'+escapeMapText(type)+'</h3>'+imageHtml+
        '<p>'+(typeof description==='string' && description.trim() ? escapeMapText(description) : '未補充說明')+'</p>'+
        '<button type="button" class="resolve-btn">狀況已排除・解除通報</button>';

    // 綁定刪除事件
    const resolveBtn = popupContent.querySelector('.resolve-btn');
    resolveBtn.addEventListener('click', async () => {
        if (!id) {
            alert("⚠️ 這筆是剛新增的通報！請先「重新整理網頁」同步資料庫後，才能進行刪除。");
            return; 
        }

        if (confirm(`確定要解除這筆「${type}」的狀況並刪除通報嗎？`)) {
            
            resolveBtn.disabled = true;
            resolveBtn.innerText = "處理中...";

            try {
                const response = await fetch(`${API_BASE_URL}/api/reports/${id}`, {
                    method: "DELETE"
                });
                
                if (!response.ok) {
                    throw new Error("後端刪除失敗");
                }

                map.closePopup();
                window.userReportedData = window.userReportedData.filter(report => report.id !== id);
                setDataState('reportState',`通報 ${window.userReportedData.length} 筆`,'ready');
                if (window.userReportLayer) window.userReportLayer.removeLayer(marker);
                marker.remove(); 
                alert("✅ 狀況已排除！資料庫已同步清除。");
                
            } catch (error) {
                console.error("刪除錯誤:", error);
                alert("❌ 刪除失敗，請確認網路連線或伺服器狀態。");
                resolveBtn.disabled = false;
                resolveBtn.innerText = "✅ 狀況已排除";
            }
        }
    });

    marker.on('popupopen',()=>{
        const box=popupContent.querySelector('.report-photo-placeholder');
        if(box && box.dataset.loaded!=='true')window.fetchReportImage(box,id);
    });
    return popupContent;
};

function keepUserMarkerAnchored() {
    if (userMarker && userMarker.getElement()) {
        userMarker.getElement().style.transition = 'none';
    }
}
map.on('zoomstart', keepUserMarkerAnchored);
map.on('zoomend', keepUserMarkerAnchored);
