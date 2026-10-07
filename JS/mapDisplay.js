
window.createBeautifulPopup = function(id, type, description, imageUrl, marker,canResolve=false) {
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
        (canResolve?'<button type="button" class="resolve-btn">狀況已排除・解除通報</button><button type="button" class="resolve-cancel-btn" hidden>取消解除</button><p class="resolve-note" role="status" hidden></p>':'<small class="report-owner-note">此通報由通報者本人管理；舊通報暫不開放解除。</small>');

    // 綁定刪除事件
    const resolveBtn = popupContent.querySelector('.resolve-btn');
    const cancelBtn=popupContent.querySelector('.resolve-cancel-btn'),resolveNote=popupContent.querySelector('.resolve-note');
    let confirming=false;
    cancelBtn?.addEventListener('click',()=>{confirming=false;cancelBtn.hidden=true;resolveNote.hidden=true;resolveBtn.innerText='狀況已排除・解除通報';});
    resolveBtn?.addEventListener('click', async () => {
        if (!id) {
            alert("⚠️ 這筆是剛新增的通報！請先「重新整理網頁」同步資料庫後，才能進行刪除。");
            return; 
        }

        if(!confirming){
            confirming=true;resolveBtn.innerText='確認解除這筆通報';cancelBtn.hidden=false;
            resolveNote.textContent='確認現場狀況已排除後，再按一次解除。';resolveNote.hidden=false;return;
        }
        {
            
            resolveBtn.disabled = true;
            cancelBtn.disabled=true;
            resolveBtn.innerText = "處理中...";

            try {
                const response = await fetch(`${API_BASE_URL}/api/reports/${id}`, {
                    method: "DELETE"
                });
                
                if(!response.ok)throw new Error(response.status===401?'登入已過期，請重新登入。':response.status===403?'這筆通報只能由通報者本人解除。':'解除失敗，請稍後重試。');

                map.closePopup();
                window.userReportedData = window.userReportedData.filter(report => report.id !== id);
                setDataState('reportState',`通報 ${window.userReportedData.length} 筆`,'ready');
                if (window.userReportLayer) window.userReportLayer.removeLayer(marker);
                marker.remove(); 
                alert("✅ 狀況已排除！資料庫已同步清除。");
                
            } catch (error) {
                console.error("刪除錯誤:", error);
                resolveNote.hidden=false;resolveNote.textContent=error.message||'解除失敗，請稍後重試。';
                resolveBtn.disabled = false;
                cancelBtn.disabled=false;resolveBtn.innerText='重試解除';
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
