# 機車安全預警

**看清前方，安心出發。**

**目前版本：[V3.0 測試版（v3.0.0-beta.1）](https://github.com/Apoke0524/accident-api/releases/tag/v3.0.0-beta.1)** · [版本說明](docs/releases/v3.0.0-beta.1.md)

目前支援高雄市與臺北市的機車騎乘輔助網頁應用程式，整合歷史事故資料、民眾道路通報、路線比較、語音提醒與 AI 騎乘報告，提供從出發前規劃、騎乘中提醒到行程結束後回顧的一站式體驗。

[產品介紹](https://accident-api.vercel.app/about.html) · [▶ 觀看產品影片](https://youtu.be/jZCrY6H9fHg) · [開啟應用程式](https://accident-api.vercel.app/) · [隱私政策](https://accident-api.vercel.app/privacy.html) · [服務條款](https://accident-api.vercel.app/terms.html)

![產品介紹頁](docs/assets/product-overview.png)

## 產品定位

一般導航協助使用者抵達目的地，本專案進一步將沿線事故資料與現場通報納入選路參考，並串接語音提醒與騎乘後回顧。目標是讓騎乘者更容易掌握道路資訊，而非提供事故預測或安全保證。

產品採響應式設計，可在手機與電腦瀏覽器使用。地圖應用程式支援亮、暗主題；公開產品介紹頁採淺色視覺，提供路線切換、沿線圖層、導航提示與行程報告互動示意，無須登入即可體驗。示意內容使用預先製作的範例，不呼叫定位、AI 或寄信服務。

## 主要功能

| 使用情境 | 功能 | 說明 |
| --- | --- | --- |
| 出發前 | 地點搜尋與起點選擇 | 搜尋地點、商家與地址，使用目前位置或在地圖選擇起點。 |
| 出發前 | 三種路線偏好 | 最快以時間為優先；平衡最多多花 20% 時間，安全優先最多多花 50%，兩者依序比較沿線 A1、有效通報、A2 筆數。呈現時間、距離與資料筆數，相同路徑合併顯示。 |
| 騎乘中 | 導航與語音提醒 | 路口轉向、沿線風險提醒、行進方向朝上及偏航重規劃；接近連續轉向或複雜路口時放大，其他路段維持附近視野。可用性依定位與瀏覽器支援而異。 |
| 道路資訊 | 歷史資料與民眾通報 | 查看歷史資料、提交通報與照片、確認已解除的路況。 |
| 通報協作 | 示範處理進度 | 專用工作台更新受理、處理中及結案進度；民眾可查看公開留言與本人通報歷史。本人下架與政府示範結案分開記錄，不代表真實政府受理。 |
| 騎乘後 | 私人行程紀錄 | 保存、回看或刪除本人行程，查看摘要及可用的概略位置示意。 |
| 騎乘後 | AI 報告與匯出 | 在資料足夠且本人同意後，由 Gemini 生成文字建議；報告可下載中文 PDF，或確認後寄至本人已驗證 Email。 |
| 個人設定 | 機車與油耗 | 選填車型、外觀代別、官方測試油耗或個人實測油耗，支援路線 CO₂e 估算。 |
| 帳號 | 登入與帳號管理 | Google 登入、Email／密碼註冊、註冊驗證碼與密碼重設。 |
| 首次使用 | 六步介面導覽 | 登入進入地圖後依序介紹個人檔案、搜尋、通報、圖層、縮放與定位；可跳過或從個人檔案重新查看，支援手機、桌機與亮暗主題。 |

## 使用流程

1. 登入帳號，選填機車與油耗資料。
2. 搜尋目的地、確認起點，依時間與沿線資料選擇路線。
3. 開始導航，依需求及裝置支援啟用定位與行程記錄。
4. 結束並保存行程，回顧摘要、生成 AI 建議、下載或寄送報告。

**數據僅供參考，報告含 AI 生成內容。** 行程數據由系統彙整，文字建議由 Gemini 生成，可能出現錯誤。AI 建議需可用資料足夠、本人同意及供應商服務可用；基本摘要與 PDF 匯出不因每次下載而再次呼叫 AI。

## 系統架構

```mermaid
flowchart LR
    U[手機與電腦瀏覽器] --> V[Vercel：公開前端]
    V --> W[Cloudflare Workers：API]
    W --> N[(Neon PostgreSQL)]
    W --> K[(Cloudflare KV：通報照片)]
    V --> H[版本化歷史資料]
    W --> P[TomTom：地點搜尋]
    W --> R[Valhalla：路線候選]
    W --> G[Gemini：AI 文字建議]
    W --> M[Gmail API：服務郵件與 PDF]
```

| 層級 | 技術 |
| --- | --- |
| 前端 | HTML、CSS、原生 JavaScript、Leaflet、MapLibre GL、OpenFreeMap |
| API | TypeScript、Cloudflare Workers、Better Auth |
| 儲存 | Neon PostgreSQL、Cloudflare KV、版本化靜態 JSON |
| 外部服務 | TomTom、Valhalla、Open-Meteo、Gemini、Gmail API |
| 建置與驗證 | Node.js、TypeScript、esbuild、GitHub Actions、PGlite |
| 原始相容實作 | Java 17、JDBC、Maven；保留原始課程實作及回歸測試，非目前正式 API 主線。 |

## 專案結構

```text
accident-api/
├── index.html             # 地圖應用程式
├── style.css              # 應用程式樣式與主題
├── JS/                    # 地圖、導航、帳號與行程模組
├── public-info/           # 產品介紹、隱私政策與服務條款
├── assets/                # 車型圖片與報告字型
├── data/                  # 歷史資料快照與版本清單
├── workers/api/           # 正式 Worker API、遷移、建置與測試
├── tests/                 # 前端回歸測試
├── tools/                 # 資料稽核與隔離驗證工具
└── docs/                  # PRD、技術說明與發布紀錄
```

## 本機開發與驗證

主要開發環境為 Node.js 22；Java 相容測試另需 Java 17 與 Maven。前後端測試使用隔離資料，不需要正式環境憑證。

```sh
git clone https://github.com/Apoke0524/accident-api.git
cd accident-api

node --test tests/*.test.cjs
node tools/check-secrets.cjs
node tools/audit-history.cjs

cd workers/api
npm ci --no-fund --no-audit
npm run check
npm test
npm run build
```

建置後的公開前端位於 `workers/api/public-preview/`。產品介紹頁為 `about.html`，地圖入口為 `index.html`。部署建置只複製明確允許的公開資產，不發布測試工具、研究資料或後端設定。

如需本機 API，依 `workers/api/.dev.vars.example` 設定本機資料庫與允許來源，並在 `workers/api` 執行 `npm run dev`。未配置的外部服務不會自動啟用；不要使用正式資料庫或正式 Secret 執行測試。完整方式見 [本機驗證說明](docs/local-verification.md)。

Java 相容回歸：

```sh
mvn clean verify
```

GitHub Actions 執行 Java、前端與 Worker 回歸，以及型別、建置、金鑰掃描與歷史資料稽核。測試結果請以對應提交的 [CI 紀錄](https://github.com/Apoke0524/accident-api/actions/workflows/verify.yml) 為準。

## 資料、安全與服務限制

- **城市資料：** 高雄原始快照 5,238 筆；臺北市 TDX 2016–2022 年 A1／A2 事故主檔 164,487 筆，其中 157,962 筆通過座標檢查並顯示於地圖。地圖按所選地區載入；原始下載檔、憑證與當事人資料不公開。詳見 [臺北資料匯入與品質核對](docs/taipei-history.md)。
- **資料解讀：** A1、A2 與通報顯示沿線資料筆數，不是獨立事故數或事故機率。資料來源、品質及更新方式見 [歷史資料政策](docs/history-data-policy.md)。
- **通報時效：** 未下架通報保留於地圖；時效到期或時間不明時標示為較早通報，不納入即時提醒與路線通報筆數。待審核與已下架通報不公開，詳見 [通報顯示政策](docs/report-visibility.md)。
- **道路與定位：** 路線屬輔助參考，不提供車道級或兩段式左轉指示。實際道路標誌、通行限制與交通規則優先；手機背景、鎖屏與感測支援仍需持續驗證。
- **私人紀錄：** 行程 API 以登入帳號限制存取。原始 GPS 與動作資料依保存政策於十天後清理，摘要與已保存建議繼續保留；到期後不再提供原始軌跡回看。
- **AI 資料範圍：** 僅在本人同意後傳送必要的去識別化摘要，不傳姓名、Email 或完整 GPS 軌跡。供應商資料處理與使用限制見 [隱私政策](https://accident-api.vercel.app/privacy.html)。
- **憑證管理：** 金鑰與 OAuth 憑證只保存在後端加密 Secret，不放前端、程式碼、GitHub、README 或日誌。
- **服務額度：** 搜尋、路由、AI 與寄信均有配額與防濫用限制。Gemini 目前採免費 API 試用，**後續需依使用量、品質、成本與資料處理條件評估更適合的正式運行方案**；不承諾固定免費用量，不自動啟用付費服務。

請在安全停妥後操作或提交通報，勿在行進中使用畫面。部分功能與數據分析仍持續驗證，部署與自動化測試不等同實際道路安全驗收。

## 專案文件

- [V2 產品需求文件](docs/v2/PRD.md)
- [開發進度與驗收紀錄](docs/v2/progress.md)
- [路線規劃實作](docs/v2/routing-implementation.md)
- [騎乘報告匯出與路口導航](docs/v2/report-export-turn-navigation.md)
- [油耗、碳排與沿線提醒](docs/v2/report-fuel-voice-completion.md)
- [Gemini 試用與容量規劃](docs/v2/gemini-trial-capacity.md)
- [發布紀錄](docs/releases/)

## 聯絡

產品與服務聯絡：**accidentapi.notify@gmail.com**。請勿透過郵件或 GitHub Issues 提供密碼、API 金鑰或私人完整行程資料。
