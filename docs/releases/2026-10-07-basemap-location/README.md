# 底圖來回切換、彩色地物與定位說明

起點 072e4bd；底圖 aa3058f，定位 43c7260。工作分支 fix/urgent-runtime-errors，尚未合併 main。

## 2026-10-07：底圖切換與定位修正（43c7260）

- aa3058f：基本／新版底圖可反覆切換；每次重新建立向量繪圖環境，忽略已移除底圖的晚到回呼。15 秒載入逾時或初始化失敗轉基本底圖，仍可重試新版。
- 新版採 OpenFreeMap Liberty，綠地／草地綠色、水域藍色、主要道路暖黃色，地名中文優先。恢復此樣式提供的地標；配色與 POI 不代表事故座標精度提升。Leaflet 橋接仍保留。
- 43c7260：瀏覽頁面不自動要求定位；按「啟用定位」或右下定位入口才開始。區分未啟用、未獲允許、位置不可用、逾時、不支援、HTTPS／政策限制，提供說明與重試。重試替換上一組 watch，狀態計時器僅一組，拒收舊回呼。
- 內嵌瀏覽器實際回定位拒絕，沒有同意或改動定位權限，也沒有傳送真實 GPS 供測試。單憑此回應不能斷言是使用者拒絕、系統或內嵌限制；不是測試版關閉定位。成功定位、過期、三類 GPS 錯誤與重試生命週期由隔離測試驗證；實機成功定位仍待驗收。
- 前端 39＋Worker 6 測試、型別檢查、build、歷史品質稽核通過；CI 同時執行 Java 15（共 60）。公開預覽驗證基本→新版返回、縮放、彩色地物、定位入口與拒絕提示；390×844 無橫向溢出，定位說明完整寬度。沒有改通報 API／資料 schema 或警示門檻。
- Cloudflare source 43c7260，部署 ID 118e5ab5-a9ab-4dea-95a1-e3aab9408ad8。本輪 API 驗證前後均 6 筆通報；只建立並清除自有合成測試，CRUD、同請求去重、409、403 通過。先前 8 筆是當時觀察，不改寫成今天仍有 8 筆。本輪未刪既存通報，無法單憑數量判定先前變動原因。
- 單次 readiness 1.068 秒、列表 0.364 秒，只是當次觀察；不是閒置 15 分鐘後的受控測試。
- 使用者已確認「Phonebot API」是「通報 API」：步驟 3 的部署／Neon 串接早已完成，待補受控閒置與 Android／iPhone、實車驗證，不能把它重新列成未部署。
- 秘密值仍只存既有 Worker 加密 Secret，沒有新增服務權限、付費方案或防休眠 ping。main 未合併；Vercel 正式站不隨分支推送更新。

版本詳情：[本輪 README](https://github.com/Apoke0524/accident-api/blob/fix/urgent-runtime-errors/docs/releases/2026-10-07-basemap-location/README.md)。遠端 CI／Vercel 結果見 [PR 檢查](https://github.com/Apoke0524/accident-api/pull/1/checks)。

## 回復

可依序 revert 43c7260、aa3058f，再重新 build／部署；若只退回配色與切換，可獨立 revert aa3058f。Git revert 不改 Neon 或 KV；本輪無資料移轉。回到前版會恢復一開頁面要求定位與單向備援的行為，應保留本版作修正參考。

## 待驗收

綠地／地標樣式与騎乘標記可辨識度、官方資料候選／計數與門檻、真實手機 GPS 及受控閒置。此版沒有新照片流程變更，照片新增／重載證據沿用前輪，不稱本輪重新測過手機拍攝。

定位依據：[MDN Geolocation](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API)、[Permissions-Policy geolocation](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Permissions-Policy/geolocation)。
