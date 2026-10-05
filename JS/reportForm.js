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

    // reset() does not fire select/radio change events. Reset dependent validation too.
    reportForm.addEventListener('reset', () => {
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
                dragFeedback.innerText = `✅ 已鎖定位置`;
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
    });

    closeModalBtn.addEventListener("click", () => {
        reportModal.style.display = "none";
        reportBtn.style.display = "block"; 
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
            reportBtn.style.display = "block"; 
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
            reportBtn.style.display = "block"; 
            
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
                if (typeof currentLat === 'undefined' || typeof currentLng === 'undefined' || (currentLat === 0 && currentLng === 0)) {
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
            if (fileInput && fileInput.files.length > 0) {
                const file = fileInput.files[0];
                imageBase64 = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.readAsDataURL(file); 
                    reader.onload = () => resolve(reader.result); 
                    reader.onerror = error => reject(error); 
                });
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

            const apiResponse = await fetch(`${API_BASE_URL}/api/reports`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });

            if (!apiResponse.ok) throw new Error(apiResponse.status === 413 ? '照片過大，請使用較小的照片。' : '儲存失敗，通報尚未寫入。');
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
            console.log(`📡 [系統同步] 已將新通報點(${finalLat}, ${finalLng})注入雷達監控陣列。目前共 ${window.userReportedData.length} 筆資料。`);
            
            const customWarningIcon = L.divIcon({
                className: 'custom-warning-marker',
                html: `<div style="background-color: #dc3545; color: white; border-radius: 50%; width: 25px; height: 25px; display: flex; justify-content: center; align-items: center; font-weight: bold; border: 2px solid white; box-shadow: 0 0 5px rgba(0,0,0,0.5);">!</div>`,
                iconSize: [25, 25]
            });

            const newMarker = L.marker([finalLat, finalLng], { icon: customWarningIcon });
            newMarker.reportId = savedReport.id;
            if (!window.userReportLayer) window.userReportLayer = L.layerGroup().addTo(map);
            newMarker.addTo(window.userReportLayer);
            
            const newPopupDom = window.createBeautifulPopup(savedReport.id, payload.type, payload.description, payload.imageUrl, newMarker);
            newMarker.bindPopup(newPopupDom, { maxWidth: 260 }).openPopup();
             
            map.flyTo([finalLat, finalLng], 17);

            reportModal.style.display = "none";
            
            reportBtn.style.display = "block";
            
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
