# 手機地圖、定位入口與搜尋／路線修正

起點：v0.1.0／fb75310。分支：`codex/mobile-map-search-routing`。本輪先交付預覽；正式 main／Vercel 仍保留 v0.1.0。

## 改動

- 群聚從 56／64／72 px 改為手機 34／38／42、桌面 40／44／48 px，淺底深色數字。個別 A1 橘色、A2 藍色、通報紅色保留；A1 比 A2 大。跨手機斷點同步刷新尺寸與錨點。
- 定位常駐卡改為右下圓形按鈕上的狀態點；有效且誤差不超過 50 m 的近期位置為綠點，等待／過期／失敗為非綠色。點擊才開啟設定；手機用底部彈窗，支援重試與回到位置。
- 搜尋改用 Photon，按送出才請求，不逐字請求。台灣限定、固定高雄偏好、繁體中文、城市／行政區地址分詞、重複結果排除、30 筆記憶體快取與 12 秒逾時。改查詢後舊回應不再覆蓋；地標名稱使用 textContent，只保留一個選定圖釘。
- 路線可使用目前位置或在地圖點道路選起點；無 GPS 不再一律失敗。處理 HTTP／NoRoute／NoSegment／幾何資料錯誤及 15 秒逾時；取消、換目的地或登出後的遲到回應不能重畫。重試失敗保留上一條路線並明示，換目的地清除舊路線。
- 規劃可用 30 秒內、誤差不超過 50 m 的位置快照，**只供規劃**；即時語音預警仍維持 3 秒規則。搜尋或拖動後不再被位置跟隨拉回。

## 導航界線

站內 OSRM 使用汽車 profile，不能宣稱是機車合法通行、逐步導航或安全替代路線。本輪實測公共端點拒絕 exclude motorway，沒有假裝排除高速公路。畫面明示「汽車參考路線」，另提供 Google Maps 機車路線連結（two-wheeler／avoid highways；支援與結果依 Google Maps 實際環境而定）。

Photon／OSRM 是免費公共服務，沒有可用性保證。Photon 只接收搜尋詞及固定高雄偏好；使用者選起點規劃時才將起訖點送到 OSRM，點外連才開啟 Google Maps。私人帳號、照片及資料庫金鑰不傳給搜尋或路線服務；地標／門牌仍可能缺漏。

參考：[Photon API](https://github.com/komoot/photon/blob/master/docs/api-v1.md)、[公共服務限制](https://github.com/komoot/photon#demo-server)、[OSRM API](https://project-osrm.org/docs/v5.24.0/api/)、[Google Maps directions URL](https://developers.google.com/maps/documentation/urls/get-started#directions)。

## 驗證

- 前端 58 個測試通過：手機斷點、綠點與位置過期／誤差、地址分詞、搜尋過濾／快取、起點新鮮度、座標順序、路線錯誤、取消遲到回應、搜尋競態。
- Worker 11 個測試、TypeScript 與建置通過；後端與 DB schema 未修改。
- 隔離本機瀏覽器：註冊與 session 繼續開圖；390×844、320×568、橫向 844×390 定位彈窗沒有橫向溢出；全部歷史圖層縮小後的群聚為淺色，大小隨斷點變化。
- 真實服務：高雄大學、國立高雄大學、左營車站及連寫道路地址。瀏覽器確認中文地標／德民路結果、無 GPS 提示、手選起點，實際畫出高雄大學周邊 1.3 km／約 4 分鐘參考路線。
- 金鑰掃描与快照稽核通過：5,238 筆、SHA-256／版本不變。測試帳號只存在本機記憶體；無正式通報寫入、照片或憑證搬移。
- 功能提交 `857f716` 的 [push CI](https://github.com/Apoke0524/accident-api/actions/runs/37724898985) 與 [PR CI](https://github.com/Apoke0524/accident-api/actions/runs/37724967688) 通過（Java 15、前端 58、Worker 11，共 84 個測試）。
- [PR #2](https://github.com/Apoke0524/accident-api/pull/2) 已建立為待驗收草稿。Cloudflare [公開預覽](https://accident-api-pilot.xuanweilin805.workers.dev/) 已部署 `857f716`，部署 ID `6f174e2a-b571-4247-95ba-da39f189d72d`。公開 CSS／搜尋／導航／標記資源雜湊與驗證版本相符；正式通報 API 仍有 6 筆、readiness／登入設定正常。
- 公開 Chrome：既有 Google 真正返回、按繼續開圖後未出現語音啟用失敗提示；手機全部圖層群聚與關閉的定位彈窗驗證通過。未授予 GPS，未修改真人帳號偏好或通報。瀏覽器尺寸不代替實機騎乘／Google Maps 機車導航／背景 GPS 驗收。
- Vercel 新分支建置成功；未擴大 OAuth／允許來源到新預覽網址，登入驗收使用上方 Cloudflare 既有受信任網址。正式 Vercel／main 仍為 v0.1.0。

## 回復與待驗收

預覽可重新部署 v0.1.0；不改資料庫／照片，不需倒回資料庫。正式合併與發布另行確認。待使用者確認手機外觀及具體搜尋／導航錯誤範例。Email 驗證／密碼重設、AI 評分、風險替代路線、日夜模式仍保留。
