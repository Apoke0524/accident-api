# 機車道路風險即時語音警示系統

Java 課程期末專題的後續改版，以高雄市、尤其高雄大學附近為試行範圍，利用歷史紀錄、民眾通報與 GPS 提供地圖與語音提醒。

本輪發布 **2026-10-10 V2 更新**：三種路線偏好、私人騎乘紀錄與報告、油耗／CO₂e 估算、沿線風險提醒，以及 Email 驗證與密碼重設試行。使用者已授權將 `codex/v2-feasibility` 合併 `main` 並發布 [Vercel 正式站](https://accident-api.vercel.app/)，[發布與驗收紀錄](docs/releases/2026-10-10-v2-main-vercel/README.md)記錄來源、CI、正式部署與保留限制。後端為 Cloudflare、資料存 Neon、照片存 KV、歷史資料以靜態版本供應；Render 保持停用。

## 看版本與進度

2026-10-11 實測修正：已開放試驗版急煞／過彎動作次數、兩項子分數與參考總分，標示有效觀測覆蓋率；品質缺口區間不判定，資料不足不填零。實車校準仍待後續驗證。舊版未評分行程在原始資料保存期內重新分析；PDF 新增行程概略軌跡。正常語音取消不再關閉轉向提醒，事故警示在道路速度提前約 100 公尺。[版本紀錄](docs/releases/2026-10-11-field-ride-fixes/README.md)。

2026-10-11 報告／導航更新：私人騎乘報告可下載中文 PDF，或確認後寄到本人已驗證 Email；摘要、平順度分數條、Gemini 已保存建議與事件明細簡潔呈現。路口導航新增中文轉向／路名／距離、完整步驟及與危險提醒共用的語音佇列，手機提示文字加大。缺少可靠資料不評分、不補造數值；下載與寄送不額外呼叫 AI。[本輪版本紀錄](docs/releases/2026-10-11-report-export-turn-navigation/README.md)、[功能契約及實測限制](docs/v2/report-export-turn-navigation.md)。

2026-10-11 手機通報更新：統一亮暗配色，欄位獨立捲動，取消／送出按鈕跟隨可見視窗；個人檔案關閉鈕與車圖增加間距。[本輪檢查與發布](docs/releases/2026-10-11-mobile-report-ui/README.md)。

2026-10-11 更新：Email 新註冊改為當場輸入 6 位驗證碼後才建立帳號，密碼改為 8–128 字元；手機選路縮成底部卡片，保留 A1／A2／通報數量與詳情，桌面選路版型沿用原設計。個人檔案移除 Google 驗證提示，密碼帳號的 Email 狀態與重設按鈕改為左右排列，地圖來源標示維持在彈窗之下。詳見 [本輪發布與驗證](docs/releases/2026-10-11-signup-code-mobile-routes/README.md)。

V2 [Cloudflare 試行站](https://accident-api-pilot.xuanweilin805.workers.dev/)與 [Vercel 正式入口](https://accident-api.vercel.app/)共用後端；[PRD 與分階段進度](docs/v2/progress.md)列出待驗收項目。騎乘紀錄與基本報告可試用，完整評分／AI 行為建議仍需真機校準，不能把合成測試當成正式驗收。Vercel 只發布建置後公開資產，後端程式、設定、研究與本機測試工具不作為網站靜態檔案發布。

本輪補齊報告子分數／事件地圖、117 筆官方油耗型式與個人油耗覆蓋、路線 CO₂e 估算，以及 A2／密集風險合併提醒；[實作與驗收限制](docs/v2/report-fuel-voice-completion.md)。完整分數與 AI 建議仍保持真機校準門檻，彎道速度過快和機車合法路網尚未驗收。

### V2 Gemini 免費 API 試用與後續方案

依 2026-10-10 的決定，騎乘後「一鍵生成報告」先採 **Gemini API Free Tier 試用**，API 專案由 XW 帳號管理。已建立不連結帳單的專案、保存加密 Secret，並以合成匿名摘要驗證 `gemini-3.1-flash-lite` 真實呼叫。Google AI Pro／學生訂閱的網頁使用額度不等於本 App 的 API 額度；不因額度耗盡自動啟用付費或切換付費模型。[Google AI 訂閱與 API 的區別](https://ai.google.dev/gemini-api/docs/google-ai-plans)、[API 免費方案與計費](https://ai.google.dev/gemini-api/docs/billing)。目前真實行程未完成校準，完整分數與 AI 建議仍關閉。

**免費額度可能不足以支撐正式多人使用，後續必須重新評估更適合的運行方案。** 限制依模型、專案與當時官方規則而異，不在 README 承諾固定免費次數；實際可用量以 AI Studio 的 Rate Limit 頁為準。額度不足或供應商失敗時，基本騎乘紀錄與固定演算法報告應仍可使用，AI 建議顯示稍後重試。

[免費試用容量與實測用量](docs/v2/gemini-trial-capacity.md)：Google 專案當日顯示 500 次／日，App 額外設全專案 2,000 次／月嘗試上限；這不是成功報告保證。模型可能產生錯誤建議，分數由程式计算，回應經格式與不存在事件檢查，介面明示僅供騎乘後參考。

後續評估包含較省用量的模型、同趟報告快取與防重複呼叫，以及有明確預算上限的付費 API 或其他供應商；依實際試用品質、用量、成本與資料處理條件比較，再決定正式方案。Gemini 只將已分析的事件摘要轉成建議，騎乘分數仍由固定演算法計算；資料不足不生成完整分數或 AI 建議。

金鑰只存 Cloudflare 後端 Secret，不放前端、原始碼、GitHub、README 或日誌。免費方案的輸入／輸出可能用於改善 Google 產品，正式串接前須清楚告知使用者並取得同意；規劃只傳必要的去識別化行為摘要，不傳完整 GPS、姓名或 Email。[Gemini API 資料使用條件](https://ai.google.dev/gemini-api/terms)。

已發布：[手機浮動視窗、亮暗配色及光陽／三陽年款](docs/releases/2026-10-09-mobile-dialogs-year-photos/README.md)。經使用者確認，PR #6 已合併 main 並發布 Vercel；捲軸隱藏但仍可滑動。三品牌排氣量資料已記錄，沒有加入 AI 或碳排計算。

| 入口 | 狀態 |
|---|---|
| [Cloudflare 公開預覽](https://accident-api-pilot.xuanweilin805.workers.dev/) | Neon、KV 圖片、靜態歷史資料已接通並實測 |
| [Vercel 分支預覽](https://accident-api-git-fix-urgent-runtime-errors-apoke0524s-projects.vercel.app/) | 部署成功；需 Vercel 登入 |
| [Vercel 正式站](https://accident-api.vercel.app/) | V2 發布入口；來源、正式部署與驗收結果見本輪版本紀錄 |
| [PR #1](https://github.com/Apoke0524/accident-api/pull/1) | 已合併，保留改版與驗證歷史 |
| [PR #2](https://github.com/Apoke0524/accident-api/pull/2) | 已合併 main；手機地圖、搜尋／路線、登入文字、通報治理與重點規則已正式發布 |
| [PR #3](https://github.com/Apoke0524/accident-api/pull/3) | 已合併 main；頭貼／機車偏好、藍色定位箭頭、速度縮放與手機底部遮擋修正已正式發布 |
| [分步方案與進度表](docs/分步改版方案與進度表.md) | 原步驟編號、提交、驗證、部署、限制與下一步 |

## 版本 README

本輪追加：[騎乘位置與速度縮放](docs/releases/2026-10-08-riding-location/README.md)：登入進入地圖自動請求定位、定位鈕直接回到目前位置、藍色箭頭／圓點、停車保留方向與穩定速度縮放。已隨 PR #3 合併並發布到 Vercel；手機定位鈕上移 34px，地圖隨可視高度更新。實機試騎尚待驗收。

同版已發布：[帳號頭貼、機車選單與車齡](docs/releases/2026-10-08-account-avatar-motorcycles/README.md)，分支 `codex/account-avatar-motorcycles`。圓形可更換頭貼、三品牌連動選單、車齡、向左斜側面官方車圖與未選車型的虛線輪廓；圖片走靜態檔案，選擇存 DB 並在裝置分帳號快取。已隨 PR #3 合併 main 並正式發布。

最新交付：[2026-10-10 V2 main／Vercel 發布與驗收](docs/releases/2026-10-10-v2-main-vercel/README.md)。前版 [2026-10-08 發布紀錄](docs/releases/2026-10-08-main-vercel/README.md)保留當時狀態；最新內容與限制以本輪紀錄為準。

最新視覺修正：[精簡群聚提示與移除標記黑圈](docs/releases/2026-10-08-compact-cluster-tooltip/README.md)。取消深色雙圈與描邊陰影；提示縮為 `A1：5 · A2：6`，有通報／未分類才追加。已發布 Cloudflare `94bf480`，1024px／390px 瀏覽器驗證通過，原門檻與配色保留。

已正式發布的改版：[手機地圖、定位入口與搜尋／路線](docs/releases/2026-10-08-mobile-map-navigation/README.md)，分支 `codex/mobile-map-search-routing`；已隨 PR #2 正式發布。手機群聚縮小、定位改為狀態點，並改善中文搜尋、手選起點與路線錯誤處理。站內為汽車參考路線，機車可另開 Google Maps。

最新追加：[登入文字、三帳號解除與重點區域](docs/releases/2026-10-08-report-resolution-priority/README.md)。刪除登入小標，歡迎姓名放大加粗；同一通報達 3 個不同登入帳號確認後下架保留，另保留本人解除與授權管理恢復。重點改為 50 m 內至少 1 筆 A1 或 3 筆 A2，現行高雄快照為 1,168 區域；未分類不計入門檻。政府管理帳號尚未指定，沒有自動授權。正式前端已隨 PR #2 合併發布；**正式與預覽共用 Worker，因此新版保留紀錄規則亦適用正式 API**。

前版基準：[v0.1.0 正式發布與驗收](docs/releases/v0.1.0/README.md)；前輪：[Cloudflare 主線確認](docs/releases/2026-10-07-cloudflare-primary/README.md)、[Neon 帳號搬移](docs/releases/2026-10-07-neon-account-migration/README.md)、[私人設定與地圖彈窗](docs/releases/2026-10-07-profile-map-controls/README.md)、[Email／Google 登入](docs/releases/2026-10-07-account-login/README.md)、[單色圓形群聚](docs/releases/2026-10-07-simple-map-clusters/README.md)、[事故分類與定位卡](docs/releases/2026-10-07-accident-severity-ui/README.md)、[底圖來回切換與定位修正](docs/releases/2026-10-07-basemap-location/README.md)、[通報介面與底圖修正](docs/releases/2026-10-07-report-ui-refinement/README.md)、[歷史資料品質與標記修正](docs/releases/2026-10-07-history-quality-map/README.md)、[Cloudflare／Neon 串接](docs/releases/2026-10-06-cloudflare-neon/README.md)。各日期 README 保留當時狀態，現況以本頁與最新版本紀錄為準。

每個交付階段保留 README，未共同驗收項目明確列出：

- [階段 0：基準量測](docs/releases/stage-0/README.md)
- [階段 1：照片壓縮、歷史靜態供應與 API](docs/releases/stage-1/README.md)
- [階段 2：圖片儲存、上傳與可回復移轉](docs/releases/stage-2/README.md)
- [階段 3：地圖與警示原型，待驗收](docs/releases/stage-3/README.md)

## 已實作

- 瀏覽器將 JPEG／PNG／WebP 縮至最長邊 1600 px，目標不超過 512 KiB；新選圖目前不接受 HEIC。
- 5,238 筆歷史紀錄以靜態版本供應，核對 SHA-256 與筆數；通報故障不會阻止歷史載入。資料沒有事故日期／事件 ID，不能宣稱是特定年度、獨立事故數或事故機率。
- [資料品質與更新規則](docs/history-data-policy.md) 已補：現行快照稽核、缺失與重複摘要、官方 2025 年第一當事者候選管線。候選有 18 筆座標隔離與一組識別碰撞，尚未替換現行資料。
- Cloudflare Worker／TypeScript 直接連 Neon；新圖存 KV，DB 存參照；相同請求重試不重複新增。
- 四張舊圖含 HEIC 已壓縮／轉 JPEG 搬移，原 Base64 與備份保留。
- MapLibre GL＋OpenFreeMap 經橋接保留 Leaflet，有基本底圖備援。數字標記、群聚與圖層狀態已有原型。
- 通報改為圓形訊息標記，入口回到左上角；不再浮出正常載入的總筆數，保留載入／失敗提示。表單分成位置、現場狀況、補充資訊，類型與通行情況須明確選擇。
- 彩色 Liberty 底圖區分綠地、水域與道路，優先中文地名；基本／新版可來回切換與載入失敗重試。歷史／通報共享群聚避免跨類型互蓋；群聚固定深藍灰色圓圈，只顯示歷史紀錄＋通報的資料項目合計，分類明細保留於提示／可及性描述，點擊可展開。篩選／重載其中一類不清掉另一類，維持不慢移與近點新增詳情。
- 登入或 Google 返回後按繼續進入地圖即自動請求定位；定位入口一按直接回到位置並恢復跟隨；拒絕、無訊號、逾時與環境限制有說明及重試。位置亦用於 Open-Meteo 天氣；尚未完成實機 GPS 驗收。
- GPS 過期、精度不足或移動方向缺失時暫停相關預警，不再推算斷訊位置；加入歷史區域停留抑制與鄰區冷卻。

依 2026-10-08 使用者確認，以 50 m 錨點彙整、至少 1 筆 A1 或 3 筆 A2 列重點，正式與預覽目前 1,168 重點；124 筆試行外框外座標不顯示，完整快照保留。規則套用全份高雄資料，但不是官方行政邊界篩選，也不能辨識平行道路／車道；筆數未去重，並非事故機率。正式前端已使用相同新重點門檻。

- 個別歷史區域：含 A1 為橘色、A2 為藍色，數字仍含全部紀錄；詳情分列死亡事故 A1 與受傷等事故 A2，說明 A2 也包含超過 24 小時死亡。定位卡改為白色簡潔樣式，原有權限與過期判斷保留。
已部署：[Email／Google 登入版本紀錄](docs/releases/2026-10-07-account-login/README.md)。Email 註冊／登入／登出、Google 真正回呼、照片與本人解除已公開驗證；V2 新增 [Email 驗證與密碼重設](docs/auth-mail-deployment.md)。2026-10-11 已發布服務介紹、隱私／條款並驗證正式站擁有權，專用寄信 OAuth 已切換 Production、新授權與 Gmail 自寄 API 測試通過，憑證只存 Cloudflare 加密 Secret，移除七天試行截止設定；Google 敏感權限審查尚未通過，不等同已驗證應用程式。App 改為台灣時間每月累積 1,500 次寄信嘗試，取消每日 50 次限制；驗證碼、重送與密碼重設共用額度，失敗仍計次，個別信箱／IP 防濫用限制保留。不啟用付費。Google 返回後按繼續開啟地圖啟用語音。

- 本輪新增右上角首字頭像與私人騎乘設定；圖層資訊改響應式彈窗。群聚 56–72px、A1 46px、A2 34px，A1 只顯示「A1」。[設定與驗收紀錄](docs/releases/2026-10-07-profile-map-controls/README.md)。

## 技術與 API

前端使用 HTML／CSS／原生 JavaScript、Leaflet、MapLibre GL、OpenFreeMap、Leaflet Routing Machine。
目前通報服務在 [workers/api](workers/api)，使用 TypeScript、Cloudflare Workers／KV 與 Neon PostgreSQL。
Java 17／JDK HttpServer／JDBC／Maven 保留作課程原始實作與相容性參考。新舊 Render 均已 Suspend，服務設定保留供回復；正式 Vercel 的 `/api` rewrite 直接指向 Cloudflare Worker。

歷史供應使用 [data/manifest.json](data/manifest.json) 與具版本 JSON；不是透過 Worker 的 /api/accidents 提供。

| 方法／端點 | Worker 契約 |
|---|---|
| GET /health、GET /health/ready | 設定狀態／實際 DB 連通性 |
| GET /api/capabilities | 圖片上傳方式 |
| GET /api/profile | 須登入，僅自己的暱稱、Email 與私人騎乘偏好，no-store |
| POST /api/profile | 須登入與允許 Origin；暱稱、通勤時間及機車品牌／車型，拒絕 user_id |
| GET /api/reports、GET /api/get-reports | 列表，不含整張照片 |
| GET /api/reports?id=ID | 照片參照，保留舊格式讀取 |
| POST /api/reports | 須登入與允許 Origin；multipart：JSON report、UUID requestKey、選填 JPEG photo；也接受舊 JSON／Base64 |
| GET /api/images/KEY | 讀取仍有通報參照的圖；同步中回 503／Retry-After |
| DELETE /api/reports/ID | 須登入與允許 Origin；本人下架新通報、保留紀錄及照片；他人 403，不存在 404，重試冪等 |
| POST /api/reports/ID/resolution-votes | 須登入與允許 Origin；每帳號每輪一票，3 票下架保留；含舊通報 |
| GET /api/moderation/access、GET /api/moderation/reports | 前者回本人管理資格；後者只允許明確授權管理員讀取顯示／已下架通報 |
| POST /api/moderation/reports/ID/resolve 或 restore | 須登入、管理資格、允許 Origin 與原因；保留操作紀錄，恢復重開投票輪次 |

## 驗證與安全

最新本機 Worker 11 項、型別與 build 通過；前端／Java 本輪未修改，CI 一併執行原前端 50＋Java 15（共 76），結果見 [PR 檢查](https://github.com/Apoke0524/accident-api/pull/1/checks)。搬移前十張資料表內容與流水號一致；搬移後公開 Email／Google 登入、本人權限、照片雜湊及新 Render 與 Worker 交叉讀寫已驗證，合成通報清除，既有 6 筆通報保留。完整證據及實機限制見版本 README。

本機／隔離測試見 [本機驗證說明](docs/local-verification.md)；Worker 在 workers/api 執行 npm ci、npm run check、npm test、npm run build。DB 憑證只存指定 Cloudflare Secret／Render 私密環境變數，不放 Git、前端、README 或日誌；資料庫備份在 Git 外，以 Windows CurrentUser DPAPI 加密，私人照片備份不提交。

新版 Worker 公開讀取、登入後寫入、3 個不同登入帳號確認後下架保留，本人仍可解除自己的新通報。舊 Java 的公開寫入程式仍保留，但 Render 已停用；若恢復舊服務，必須重新處理身份與資料相容性。舊通報也可多人確認；治理防濫用與爭議規則仍待 PRD；CORS 不是身分認證。Neon 仍可能冷啟動；單次請求時間不是受控閒置對照或延遲保證。

舊 Java 尚不能直接讀新 KV 圖，全面退回舊 API 前須補相容讀圖。Android／iPhone、實車、背景／鎖屏 GPS 尚未驗收。

## 下一步與推送紀錄

本輪 PR #2 已合併 main，提交 `b637553` 的 CI 93 項通過，並發布 Vercel 正式站；正式 Google 返回、手機 UI、通報入口與四張既有照片已驗證。詳見 [本輪正式紀錄](docs/releases/2026-10-08-main-vercel/README.md)。前版平台帳號見 [v0.1.0 README](docs/releases/v0.1.0/README.md)。Email 驗證／密碼重設、防濫用與政府管理帳號、Cloudflare／Google OAuth 管理權移轉、官方事故資料及 Android／iPhone 實機騎乘仍待完成。

每次 push 同步進度表與對應版本 README，對話列「改了什麼／驗證結果／目前步驟與下一步／部署在哪裡」。未來 PRD 再共同討論替代路線、通報治理、出發前路線暴露風險與騎乘後行為／AI 評分；日間／夜間模式延後。
