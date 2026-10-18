
window.createBeautifulPopup = function(id, type, description, imageUrl, marker,canResolve=false,moderation={}) {
    const popupContent = document.createElement('div');
    popupContent.className = 'report-card';

    let imageHtml = "";
    //確保 imageUrl 真的是字串，且不是空的，才渲染圖片
    if (typeof imageUrl === 'string' && /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-zA-Z0-9+/=\r\n]+$/.test(imageUrl)) {
        imageHtml = `<img src="${imageUrl}" style="width: 100%; height: 180px; object-fit: cover; object-position: top center; border-radius: 6px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">`;
    }

    if (!imageHtml) imageHtml = '<div id="img-box-'+id+'" class="report-photo-placeholder">現場照片載入中…</div>';
    const historyNote=()=>window.ReportPresentation?.historical(moderation)?'較早通報・目前狀況未確認':'民眾通報';
    popupContent.innerHTML = '<small class="report-card-kicker">'+historyNote()+'</small><h3>'+escapeMapText(window.ReportPresentation?.displayType(type)||type)+'</h3><small class="report-age">'+escapeMapText(window.ReportPresentation?.age(moderation.createdAt)||'通報時間待確認')+'</small>'+imageHtml+
        '<p>'+(typeof description==='string' && description.trim() ? escapeMapText(description) : '未補充說明')+'</p>'+
        '<small class="report-resolution-count"></small>'+
        (canResolve||moderation.canVote?'<div class="report-resolution-actions"><button type="button" class="resolve-cancel-btn" hidden>取消</button><button type="button" class="resolve-btn"></button></div>':'<small class="report-owner-note">登入後可確認現場已解決。</small>')+
        '<p class="resolve-note" role="status" hidden></p>';
    if(window.ReportProgress&&moderation.progress){const progress=window.ReportProgress.render(moderation.progress);popupContent.querySelector('.report-resolution-count').before(progress);progress.querySelector('.report-progress-comments')?.addEventListener('toggle',()=>marker.getPopup?.()?.update?.());}

    // The server counts distinct accounts and archives atomically; a failed request
    // must never remove the marker or display a successful resolution.
    const resolveBtn = popupContent.querySelector('.resolve-btn'),actions=popupContent.querySelector('.report-resolution-actions');
    const cancelBtn=popupContent.querySelector('.resolve-cancel-btn'),resolveNote=popupContent.querySelector('.resolve-note');
    let confirming=false,votes=Number(moderation.resolutionVotes)||0,hasVoted=moderation.hasVoted===true;
    const threshold=Number(moderation.resolutionThreshold)||3;
    function resetControls(){
        popupContent.querySelector('.report-resolution-count').textContent=`已解決確認 ${votes} / ${threshold} 人・達標後下架並保留紀錄`;
        if(resolveBtn){resolveBtn.disabled=!canResolve&&hasVoted;resolveBtn.innerText=canResolve?'我已確認・下架自己的通報':hasVoted?'你已回報已解決':'現場已解決・我來確認';}
        if(cancelBtn){cancelBtn.hidden=true;cancelBtn.disabled=false;}if(actions)actions.dataset.confirming='false';confirming=false;
    }
    resetControls();
    cancelBtn?.addEventListener('click',()=>{resetControls();resolveNote.hidden=true;});
    resolveBtn?.addEventListener('click', async () => {
        if (!id) {
            resolveNote.hidden=false;resolveNote.textContent='請重新整理同步通報後再操作。';
            return; 
        }

        if(!confirming){
            confirming=true;if(actions)actions.dataset.confirming='true';resolveBtn.innerText=canResolve?'確認下架・保留紀錄':'確認現場已解決';cancelBtn.hidden=false;
            resolveNote.textContent=canResolve?'現場狀況已排除才下架；資料與照片會保留。':'請親自確認現場狀況已排除。每個帳號只能確認一次。';resolveNote.hidden=false;return;
        }
        {
            
            resolveBtn.disabled = true;
            cancelBtn.disabled=true;
            resolveBtn.innerText = "處理中...";

            try {
                const response = await fetch(`${API_BASE_URL}/api/reports/${id}${canResolve?'':'/resolution-votes'}`, {
                    method:canResolve?'DELETE':'POST',credentials:'same-origin',signal:AbortSignal.timeout(25000)
                });
                
                if(!response.ok)throw new Error(response.status===401?'登入已過期，請重新登入。':response.status===404?'通報狀態已變更，請重新整理。':'確認失敗，請稍後重試。');
                const result=await response.json();
                if(!['active','resolved'].includes(result.status)||!Number.isInteger(result.resolutionVotes)||typeof result.hasVoted!=='boolean')throw new Error('無法確認處理結果，請稍後重試。');
                if(result.status==='active'){
                    votes=result.resolutionVotes;hasVoted=result.hasVoted;resetControls();
                    resolveNote.hidden=false;resolveNote.textContent=hasVoted?'已記錄你的確認，等待其他使用者。':'通報剛恢復顯示，請重新確認現場。';window.invalidatePublicReports?.();return;
                }

                map.closePopup();
                window.userReportedData = window.userReportedData.filter(report => report.id !== id);
                if(window.routingReports)window.routingReports=window.routingReports.filter(report=>report.id!==id);
                if(window.updateReportStatus)window.updateReportStatus();else setDataState('reportState',`通報 ${window.userReportedData.length} 筆`,'ready');
                if (window.userReportLayer) window.userReportLayer.removeLayer(marker);
                marker.remove();
                window.invalidatePublicReports?.();
                window.notifyUser?.('通報已從地圖下架，紀錄與照片保留。');
                
            } catch (error) {
                resolveNote.hidden=false;resolveNote.textContent=error.message||'解除失敗，請稍後重試。';
                resolveBtn.disabled = false;
                cancelBtn.disabled=false;resolveBtn.innerText='重試確認';
            }
        }
    });

    if(marker.reportPopupOpenHandler)marker.off?.('popupopen',marker.reportPopupOpenHandler);
    marker.reportPopupOpenHandler=()=>{
        const kicker=popupContent.querySelector('.report-card-kicker');if(kicker)kicker.textContent=historyNote();
        const age=popupContent.querySelector('.report-age');if(age&&window.ReportPresentation)age.textContent=window.ReportPresentation.age(moderation.createdAt);
        const box=popupContent.querySelector('.report-photo-placeholder');
        if(box && box.dataset.loaded!=='true')window.fetchReportImage(box,id);
    };
    marker.on('popupopen',marker.reportPopupOpenHandler);
    return popupContent;
};

function keepUserMarkerAnchored() {
    if (userMarker && userMarker.getElement()) {
        userMarker.getElement().style.transition = 'none';
    }
}
map.on('zoomstart', keepUserMarkerAnchored);
map.on('zoomend', keepUserMarkerAnchored);
