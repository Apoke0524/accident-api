document.addEventListener("DOMContentLoaded", () => {
    const reportBtn = document.getElementById("reportBtn");
    const reportModal = document.getElementById("reportModal");
    const closeModalBtn = document.getElementById("closeModalBtn");
    const reportForm = document.getElementById("reportForm");
    const submitReportBtn = document.getElementById("submitReportBtn");
    const accidentTypeSelect = document.getElementById("accidentType");
    const otherAccidentTypeInput = document.getElementById("otherAccidentType");
    
    const radioLocModes = document.getElementsByName("locMode");
    const addressInputContainer = document.getElementById("addressInputContainer");
    const manualAddressInput = document.getElementById("manualAddress");

    let pickerMap = null;
    let selectedDragLat = 0; 
    let selectedDragLng = 0; 

    const mapPickerModal = document.getElementById('mapPickerModal');
    const confirmLocationBtn = document.getElementById('confirmLocationBtn');
    const cancelLocationBtn = document.getElementById('cancelLocationBtn');
    const pickerCoords = document.getElementById('pickerCoords');
    const dragFeedback = document.getElementById('dragFeedback');

    // Mobile keyboards can shrink/pan only the visual viewport. Keep the entire
    // report dialog, including its action row, inside that visible rectangle.
    function fitReportViewport() {
        const viewport = window.visualViewport;
        if (reportModal.style.display === 'none' || !viewport || !Number.isFinite(viewport.height) || viewport.height <= 0) return;
        reportModal.style.setProperty('--report-viewport-height', viewport.height + 'px');
        reportModal.style.setProperty('--report-viewport-top', Math.max(0, viewport.offsetTop || 0) + 'px');
    }
    window.visualViewport?.addEventListener('resize', fitReportViewport);
    window.visualViewport?.addEventListener('scroll', fitReportViewport);

    const feedback=document.getElementById('reportFeedback'),descInput=document.getElementById('accidentDesc');
    function showFeedback(text){if(feedback){feedback.textContent=text;feedback.hidden=false;}}
    function updateCount(){const counter=document.getElementById('reportCharCount');if(counter)counter.textContent=(descInput.value||'').length+' / 900 字';}
    function updateSituations(type){
        const select=document.getElementById('situationStatus');if(!window.ReportPresentation)return;
        select.replaceChildren();const prompt=document.createElement('option');prompt.value='';prompt.textContent='請選擇通行情況';prompt.disabled=true;prompt.selected=true;select.append(prompt);
        for(const value of window.ReportPresentation.situations(type)){const option=document.createElement('option');option.value=value;option.textContent=value.replace('/', ' / ');select.append(option);}
    }
    descInput.addEventListener('input',updateCount);
    // reset() does not fire select/radio change events. Reset dependent validation too.
    reportForm.addEventListener('reset', () => {
        window.ReportTransport.reset();
        if(feedback)feedback.hidden=true;
        updateSituations('');const counter=document.getElementById('reportCharCount');if(counter)counter.textContent='0 / 900 字';
        manualAddressInput.required = false;
        otherAccidentTypeInput.required = false;
        otherAccidentTypeInput.style.display = 'none';
        addressInputContainer.style.display = 'none';
        mapPickerModal.style.display = 'none';
        if (dragFeedback) dragFeedback.style.display = 'none';
        selectedDragLat = 0;
        selectedDragLng = 0;
    });

    accidentTypeSelect.addEventListener("change", (e) => {
        updateSituations(e.target.value);
        if (e.target.value === "其他") {
            otherAccidentTypeInput.style.display = "block";
            otherAccidentTypeInput.required = true; 
        } else {
            otherAccidentTypeInput.style.display = "none";
            otherAccidentTypeInput.required = false; 
            otherAccidentTypeInput.value = ""; 
        }
    });

    radioLocModes.forEach(radio => {
        radio.addEventListener("change", (e) => {
            if(dragFeedback) dragFeedback.style.display = "none";

            if (e.target.value === "address") {
                addressInputContainer.style.display = "block";
                manualAddressInput.required = true; 
            } else {
                addressInputContainer.style.display = "none";
                manualAddressInput.required = false;
            }

            if (e.target.value === "drag") {
                mapPickerModal.style.display = "flex"; 
                setTimeout(() => {
                    if (!pickerMap) {
                        pickerMap = L.map('pickerMap', { zoomControl: false }).setView([22.73, 120.27], 16);
                        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(pickerMap);

                        pickerMap.on('move', () => {
                            const center = pickerMap.getCenter();
                            pickerCoords.innerText = `座標：${center.lat.toFixed(5)}, ${center.lng.toFixed(5)}`;
                        });
                    }
                    pickerMap.invalidateSize(); 
                    if (typeof currentLat !== 'undefined' && currentLat !== 0) {
                        pickerMap.setView([currentLat, currentLng], 17);
                    }
                    const initialCenter = pickerMap.getCenter();
                    pickerCoords.innerText = `座標：${initialCenter.lat.toFixed(5)}, ${initialCenter.lng.toFixed(5)}`;
                }, 300);
            }
        });
    });

    if(confirmLocationBtn) {
        confirmLocationBtn.addEventListener("click", () => {
            const center = pickerMap.getCenter();
            selectedDragLat = center.lat;
            selectedDragLng = center.lng;
            mapPickerModal.style.display = "none"; 
            if(dragFeedback) {
                dragFeedback.style.display = "inline-block";
                dragFeedback.innerText = `已確認位置`;
            }
        });
    }

    if(cancelLocationBtn) {
        cancelLocationBtn.addEventListener("click", () => {
            mapPickerModal.style.display = "none";
            document.querySelector('input[name="locMode"][value="gps"]').checked = true;
            addressInputContainer.style.display = "none";
            manualAddressInput.required = false;
        });
    }

    reportBtn.addEventListener("click", () => {
        updateSituations(accidentTypeSelect.value);
        reportModal.style.display = "flex";
        reportBtn.style.display = "none";
        fitReportViewport();
        reportForm.querySelector('.report-scroll')?.scrollTo(0, 0);
    });

    closeModalBtn.addEventListener("click", () => {
        reportModal.style.display = "none";
        reportBtn.style.display = "flex";
        reportForm.reset();
        addressInputContainer.style.display = "none"; 
        if(dragFeedback) dragFeedback.style.display = "none";
        selectedDragLat = 0;
        selectedDragLng = 0;
    });

    const closeTopRightBtn = document.getElementById("closeTopRightBtn");
    if (closeTopRightBtn) {
        closeTopRightBtn.addEventListener("click", () => {
            reportModal.style.display = "none";
            reportBtn.style.display = "flex";
            reportForm.reset();
            addressInputContainer.style.display = "none"; 
            if(dragFeedback) dragFeedback.style.display = "none";
            selectedDragLat = 0;
            selectedDragLng = 0;
        });
    }

    reportModal.addEventListener("click", (e) => {
        if (e.target === reportModal) {
            reportModal.style.display = "none";
            reportBtn.style.display = "flex";
            
            reportForm.reset();
            addressInputContainer.style.display = "none"; 
            if(dragFeedback) dragFeedback.style.display = "none";
            selectedDragLat = 0;
            selectedDragLng = 0;
        }
    });

    reportForm.addEventListener("submit", async (e) => {
        e.preventDefault(); 
        submitReportBtn.disabled = true;
        submitReportBtn.innerText = "處理中...";

        let type = document.getElementById("accidentType").value;
        const desc=window.ReportPresentation.description(type,otherAccidentTypeInput.value,descInput.value);
        if(feedback)feedback.hidden=true;
        const locMode = document.querySelector('input[name="locMode"]:checked').value;

        let finalLat = 0;
        let finalLng = 0;

        try {
            if(desc.length>1000)throw Error("說明過長，請縮短其他道路狀況或詳細說明。");
            if (locMode === "gps") {
                if (typeof currentLat === 'undefined' || typeof currentLng === 'undefined' || (currentLat === 0 && currentLng === 0) || !latestPosition || Date.now()-lastGpsTime>3000 || latestPosition.coords.accuracy>50) {
                    throw new Error("請確認 GPS 定位。");
                }
                finalLat = currentLat;
                finalLng = currentLng;
            } 
            else if (locMode === "address") {
                const address = manualAddressInput.value.trim();
                if (!address) throw new Error("請輸入地址！");
                const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}`);
                const data = await response.json();
                if (data && data.length > 0) {
                    finalLat = parseFloat(data[0].lat);
                    finalLng = parseFloat(data[0].lon);
                } else {
                    throw new Error("找不到該地址。");
                }
            }
            else if (locMode === "drag") {
                if (selectedDragLat === 0 && selectedDragLng === 0) throw new Error("您尚未完成地圖選點！");
                finalLat = selectedDragLat;
                finalLng = selectedDragLng;
            }
            
            const fileInput = document.getElementById('accidentImage');
            let imageBase64 = ""; 
            let prepared = null;
            if (fileInput && fileInput.files.length > 0) {
                const file = fileInput.files[0];
                submitReportBtn.innerText = '正在縮小照片...';
                prepared = await window.PhotoProcessing.prepare(file);
                imageBase64 = prepared.dataUrl;
                submitReportBtn.innerText = '正在送出通報...';
            }

            const payload = {
                type: type,
                location: document.getElementById('locationName').value.trim(),
                situation: document.getElementById('situationStatus').value,
                description: desc,
                latitude: finalLat,
                longitude: finalLng,
                imageUrl: imageBase64,
                timestamp: Date.now()
            };

            const apiResponse = await window.ReportTransport.send(API_BASE_URL, payload, prepared);

            if (!apiResponse.ok) {
                const failure=await apiResponse.json().catch(()=>({}));
                if(failure.error==='report_rate_limited')throw Error('通報次數較多，請等候一分鐘再送出；表單已保留。');
                if(failure.error==='report_duplicate'){window.ReportTransport.reset();throw Error('你剛剛已通報相同位置與類型，請勿重複送出。');}
                if(failure.error==='invalid_report_type')throw Error('請選擇有效的道路通報類型。');
                if(failure.error==='report_already_resolved'){
                    window.ReportTransport.reset();throw new Error('先前送出的通報已下架，沒有重新顯示；若是新的狀況，請確認表單後重新送出。');
                }
                throw new Error(apiResponse.status === 401 ? '登入已過期，請重新登入；目前表單已保留。' : apiResponse.status === 413 ? '照片過大，請使用較小的照片。' : '無法確認儲存結果，請稍後重試或重新整理確認。');
            }
            const savedReport = await apiResponse.json();
            if (!Number.isInteger(savedReport.id) || savedReport.id <= 0) throw new Error('伺服器未回傳通報 ID，請重新整理確認結果。');

            const pending=savedReport.status==='pending';
            window.notifyUser?.(pending?'通報已送出，審核後才會顯示在地圖。':'通報成功，感謝你分享道路狀況。');
            // Read the authoritative public inventory. Pending reports must never
            // be injected into the routing or warning datasets optimistically.
            void (window.invalidatePublicReports?window.invalidatePublicReports():loadUserReports()).then(()=>{
                if(pending)return;
                const marker=window.userReportLayer?.getLayers?.().find(item=>item.reportId===savedReport.id);
                if(!marker)return;
                map.setView([finalLat,finalLng],17,{animate:false});
                const parent=window.userReportLayer.getVisibleParent?.(marker);
                if(parent&&parent!==marker)parent.spiderfy?.();window.ReportDialog.open(marker);
            });

            reportModal.style.display = "none";
            
            reportBtn.style.display = "flex";
            
            reportForm.reset();
            addressInputContainer.style.display = "none";
            if(dragFeedback) dragFeedback.style.display = "none";
            selectedDragLat = 0;
            selectedDragLng = 0;

        } catch (error) {
            console.warn('通報未送出');
            showFeedback(error.message||"通報未送出，請稍後重試；表單已保留。");
        } finally {
            submitReportBtn.disabled = false;
            submitReportBtn.innerText = "送出通報";
        }
    });
});
