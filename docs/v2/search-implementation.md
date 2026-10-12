# TomTom 搜尋與地圖選起點

更新：2026-10-10；分支 `codex/v2-feasibility`。Cloudflare 試行站已部署，Vercel／main 尚未更新 V2。下方較早本機驗證保留為歷程；公開站另完成銀行搜尋與手選起點驗證。

## 專案串接

Leaflet 繼續顯示地圖；搜尋改由伺服器端 TomTom Places Discover v3 提供。前端先讀 `/api/places/config`，再向同站 `/api/places/search` 提交使用者主動送出的關鍵字。正式設定 `PLACES_PROVIDER=tomtom` 已放入 Worker 設定檔，`TOMTOM_API_KEY` 已存入既有 `accident-api-pilot` 的 Cloudflare 加密 Secret；Secret 名稱清單亦確認成功。沒有啟用付費方案。

2026-10-12 地址搜尋更新：維持同一搜尋欄，由後端辨識含門牌或結尾路／街／段／巷／弄的輸入，地址使用 [Orbis Geocoding v2](https://docs.tomtom.com/geocoding-api/documentation/tomtom-orbis-maps/v2/geocode)，店名／銀行分行繼續 Discover v3。全形字元先以 NFKC 整理；明示臺灣縣市的地址不帶地圖城市偏好，省略縣市才使用公開城市中心，沒有半徑硬限制，也不傳 GPS。查詢仍限臺灣，包含離島；歷史風險資料與內建路由的支援城市並未因此擴增。含門牌結果優先；只找到路段時標示「路段位置・未定位到門牌」，不保證每個地址都有門牌資料。每次提交只選一種搜尋端點，不自動連續重查，Geocoding／Discover 共用既有 4,900 次月上限與每分鐘限制；沿用既有 Secret，不擷取或保存金鑰。

金鑰沒有寫入前端、來源檔案、憑證檔、命令參數或聊天；轉交時只經本機記憶體與子程序 stdin，Wrangler 檔案日誌停用，輸出只保留是否成功，剪貼簿與設定輸入欄已清空。TomTom 與 Cloudflare 自身仍會保留正常服務／操作紀錄，不能宣稱供應商端完全無紀錄。

搜尋限定台灣，使用固定公開高雄市中心作偏好，不把使用者 GPS 傳给搜尋供應商。高雄结果優先；關鍵字明示其他縣市時優先對應縣市。重複同名同座標去除，不合併不同分行。顯示 TomTom Copyright API 產生的來源註記與官方資料來源連結。TomTom 結果不保留跨次搜尋快取、不寫入 DB；舊 Photon 快取只保留在相容模式。TomTom 失敗不靜默改用另一供應商。

## 額度與失敗處理

- 本機記憶體試用最多 100 次，這是本機保護，並非 TomTom 帳號限制。
- 按使用者要求，正式 App 共用每月 **4,900 次** Discover 搜尋上限，UTC 月份切換，預留 100 次餘量。利用既有 `auth_rate_limit` 原子計數，失敗嘗試也計入。未新增 DB schema；不儲存關鍵字或使用者座標。
- 登入／允許来源／大小限制／每人每分鐘 10 次限制先檢查，額度不足不呼叫 TomTom。資料庫失敗回 503，也不呼叫供應商。
- 免費額度是 TomTom 專案共享，不是每位使用者各有 5,000 次；本機試用或其他工具的呼叫不在正式 App 計數內，也會消耗供應商額度。供應商先到上限時同樣停止並顯示提示。
- Discover 回應最多 1 MiB，Copyright 回應最多 2 KiB；兩者逾時、格式與範圍檢查，供應商細節／密鑰不回傳客戶端。

## 手選起點修正

原先地圖點選缺乏清楚的選點狀態，固定 UI 樣本也不能驗證任意起終點。現在點「地圖選起點」會顯示藍色中心圖釘；拖動地圖或點道路，按「確認這個起點」才送出規劃。可以取消或按 Escape，相同起終點會阻止送出。選點時收起比較卡片，避免遮住地圖。

`tools/v2/serve-route-live.ts` 是 loopback 本機驗證工具，接實際搜尋及 Valhalla 公開機車路由；帳號與 GPS 為隔離合成資料，沒有真實帳號／定位寫入。公開示範路由不能直接視為正式供應商，正式 `ROUTING_URL` 仍未設定。

後續試行：經使用者確認並通知 Valhalla 維護者後，已設定試行路由及每日共用 100 次保護。公开驗收發現原生 Worker 不接受 `redirect:'error'`，改為 `manual` 並拒絕所有非成功回應；不存在將金鑰跟著轉址送出的流程。新增原生 workerd 成功／轉址回歸通過。部署後實際搜出玉山銀行 20 筆結果，包括 16 筆高雄；北高雄分行可接手選公開道路起點、實際算出 0.72 公里／2.9 分的同路徑三偏好比較。失敗診斷只記狀態碼及白名單服務代碼，不記搜尋字串、座標、回應內容或憑證。

## 親自操作與測試

- 實際 API 搜尋：玉山銀行 20 筆（16 筆高雄）、大社國小 9 筆（5 筆高雄）、全家／星巴克／國立高雄大學各 20 筆高雄結果。只代表這次關鍵字樣本，不代表全台完整覆蓋或 Google Maps 品質保證。
- 抽查玉山北高雄分行明誠二路 118、楠梓分行軍校路 980，與銀行官方資料吻合。
- 瀏覽器搜尋大社國小後，高雄市大社區三民路 336 的學校排第一；選取、規劃、使用目前位置、取消地圖選點及確認地圖起點均完成。沿線三策略結果為最快約 30.5 分／13.51 公里、安全優先約 34.8 分／15.12 公里、平衡約 30.5 分／13.50 公里。即時提供者結果可能變動。
- 另以高雄車站附近公開道路的手選起點完成三策略計算，驗證任意起點不依賴固定樣本。
- 本轮實際瀏覽器寬度先為 581、後為 823 像素；亮暗版搜尋／路線無橫向溢出，新功能 console error 為空。指定 390×844 的 viewport override 未反映在內建瀏覽器，因此不把本輪當成 390 像素或真機騎乘驗收。暗版地址對比已調整。
- 前端完整 135 項、Worker 23 項通過；TypeScript、Worker／公開資產建置通過。並行額度測試以已用 4,898 次起跑，三個並行請求只放行兩個，其餘 429。資料庫失敗不耗供應商請求。
- 圖片留在忽略的 `work/v2/tomtom-route-light.png` 與 `work/v2/tomtom-search-dark.png`，不包入公開資產。

來源：[定價](https://docs.tomtom.com/pricing)、[Discover](https://docs.tomtom.com/places-search-api/documentation/places-search/discover)、[Copyright API](https://docs.tomtom.com/map-display-api/documentation/tomtom-orbis-maps/v2/copyrights/copyrights)、[商用 FAQ](https://docs.tomtom.com/platform/documentation/status-and-support/faqs)、[條款](https://docs.tomtom.com/legal/terms-and-conditions)、[玉山分行資料](https://www.esunbank.com/en/about/locations/bilingual-branch)。正式導航用途與供應商授權條款須在選定正式路由方案時再核實；本輪沒有接受新協議。
