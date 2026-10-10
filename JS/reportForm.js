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

    // reset() does not fire select/radio change events. Reset dependent validation too.
    reportForm.addEventListener('reset', () => {
        window.ReportTransport.reset();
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
        if (type === "其他") type = document.getElementById("otherAccidentType").value.trim();
        const desc = document.getElementById("accidentDesc").value;
        const locMode = document.querySelector('input[name="locMode"]:checked').value;

        let finalLat = 0;
        let finalLng = 0;

        try {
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
                if(failure.error==='report_already_resolved'){
                    window.ReportTransport.reset();throw new Error('先前送出的通報已下架，沒有重新顯示；若是新的狀況，請確認表單後重新送出。');
                }
                throw new Error(apiResponse.status === 401 ? '登入已過期，請重新登入；目前表單已保留。' : apiResponse.status === 413 ? '照片過大，請使用較小的照片。' : '無法確認儲存結果，請稍後重試或重新整理確認。');
            }
            const savedReport = await apiResponse.json();
            if (!Number.isInteger(savedReport.id) || savedReport.id <= 0) throw new Error('伺服器未回傳通報 ID，請重新整理確認結果。');

            alert("🎉 通報成功！感謝您守護騎士安全。");
            
            // 💡 關鍵修復點：立刻將剛送出的資料，手動塞進雷達的監控陣列中！
            if (typeof window.userReportedData === 'undefined') {
                window.userReportedData = [];
            }
            window.userReportedData.push({
                id: savedReport.id,
                latitude: finalLat,
                longitude: finalLng,
                type: payload.type,
                description: payload.description
            });
            setDataState('reportState',`通報 ${window.userReportedData.length} 筆`,'ready');
            console.log(`📡 [系統同步] 已將新通報點(${finalLat}, ${finalLng})注入雷達監控陣列。目前共 ${window.userReportedData.length} 筆資料。`);
            
            const customWarningIcon = window.reportMarkerIcon();

            const newMarker = L.marker([finalLat, finalLng], { icon: customWarningIcon, title:'民眾通報：'+payload.type });
            newMarker.reportId = savedReport.id;
            if (!window.userReportLayer) window.userReportLayer = window.createReportLayer().addTo(map);
            newMarker.addTo(window.userReportLayer);
            
            const newPopupDom = window.createBeautifulPopup(savedReport.id, payload.type, payload.description, payload.imageUrl, newMarker,true);
            newMarker.bindPopup(newPopupDom, { maxWidth: 260 });
             
            map.setView([finalLat, finalLng], 17, {animate:false});
            // Clusters are deliberately non-animated. Reveal the visible cluster synchronously;
            // zoomToShowLayer can wait for a move event even when the map is already centered.
            const visibleReport=window.userReportLayer.getVisibleParent(newMarker);
            if(visibleReport && visibleReport!==newMarker) visibleReport.spiderfy();
            newMarker.openPopup();

            reportModal.style.display = "none";
            
            reportBtn.style.display = "flex";
            
            reportForm.reset();
            addressInputContainer.style.display = "none";
            if(dragFeedback) dragFeedback.style.display = "none";
            selectedDragLat = 0;
            selectedDragLng = 0;

        } catch (error) {
            console.error("通報錯誤:", error);
            alert(`❌ 通報失敗：\n${error.message}`);
        } finally {
            submitReportBtn.disabled = false;
            submitReportBtn.innerText = "送出通報";
        }
    });
});
