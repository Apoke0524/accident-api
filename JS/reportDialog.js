// Public report details use the same centered, top-layer dialog as other app views.
// Markers retain their card, so a refresh can update an open report without panning the map.
(function(root){
    const dialog=document.getElementById('mapReportDialog');
    const body=document.getElementById('mapReportContent');
    const closeButton=document.getElementById('mapReportClose');
    let current=null;
    function isOpen(marker){return Boolean(dialog?.open&&current===marker);}
    function close(marker){
        if(marker&&current!==marker)return;
        current=null;
        if(dialog?.open)dialog.close();
    }
    function render(marker){
        const scrollTop=dialog.scrollTop;
        const replacing=current===marker&&dialog.open;
        const hadCardFocus=replacing&&body.contains(document.activeElement);
        current=marker;
        body.replaceChildren(marker.reportCard);
        marker.reportCardOnOpen?.();
        if(!dialog.open){dialog.showModal();dialog.scrollTop=0;}
        else if(replacing){dialog.scrollTop=scrollTop;if(hadCardFocus)closeButton.focus({preventScroll:true});}
        else dialog.scrollTop=0;
    }
    function open(marker){
        if(!dialog||!marker?.reportCard)return;
        map.closePopup();
        marker.closeTooltip?.();
        render(marker);
    }
    function bind(marker,card){
        const wasOpen=isOpen(marker);
        marker.reportCard=card;
        if(!marker.reportDialogClick){
            marker.reportDialogClick=()=>open(marker);
            marker.on('click',marker.reportDialogClick);
            marker.on('keydown',event=>{
                if(!['Enter',' '].includes(event.originalEvent?.key))return;
                event.originalEvent.preventDefault();
                open(marker);
            });
        }
        if(wasOpen)render(marker);
    }
    closeButton?.addEventListener('click',()=>close());
    dialog?.addEventListener('close',()=>{if(!dialog.open)current=null;});
    dialog?.addEventListener('click',event=>{
        if(event.target!==dialog)return;
        const bounds=dialog.getBoundingClientRect();
        if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)close();
    });
    root.ReportDialog={bind,open,close,isOpen};
})(window);
