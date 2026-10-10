# 本機驗證

需要 Java 17+、Maven 3.8+、Node.js 22。目前正式 API 主線為 Cloudflare Worker／Neon；Java 保留相容程式與回歸測試。Worker 測試使用獨立 PGlite，Java 測試使用 H2 記憶體資料庫，均不讀取正式 DB credentials。

## Worker 主線與前端

```sh
node --test tests/*.test.cjs
node tools/check-secrets.cjs
node tools/audit-history.cjs
cd workers/api
npm ci --no-fund --no-audit
npm run check
npm test
npm run build
```

Worker 本機測試與正式部署設定分開；不要為了跑測試使用正式 Secrets。Google OAuth、真機定位及背景感測不能由記憶體測試完全驗收。

## Java 相容回歸

```sh
mvn clean verify
node --test tests/*.test.cjs
```

前者編譯全部 Java 原始碼、執行 API 整合測試，產生可執行 JAR；後者測試語音排隊、播放失敗恢復、冷卻、過期警示、首次定位前縮放與表單重設。

## Java 相容瀏覽器操作驗證伺服器

先建置測試類別並輸出測試依賴：

```sh
mvn test-compile dependency:copy-dependencies -DincludeScope=test -DoutputDirectory=target/test-libs
```

Windows：

```powershell
java -cp 'target/classes;target/test-classes;target/test-libs/*' LocalTestServer
```

macOS / Linux：

```sh
java -cp 'target/classes:target/test-classes:target/test-libs/*' LocalTestServer
```

開啟 http://127.0.0.1:8765/ 。此伺服器只綁定 loopback，提供真正的 Java API 與 H2 測試資料庫；按 Ctrl+C 結束後資料消失。只有測試伺服器會注入 `tests/browser-fixture.js`，正式 index.html 不載入它。

測試工具提供模擬 GPS、資料庫故障切換與下一次音訊載入失敗。音訊使用專案的真實 MP3，記錄 playing／ended／error。原生 alert／confirm 在測試版轉為頁面紀錄，confirm 自動接受測試資料刪除，以避免自動化工具被原生對話框阻塞；正式瀏覽器對話框不變。

建議操作案例：

- 選國語、台語、英文，啟動地圖，確認歡迎語音結束後才允許警示。
- 切換「前方事故＋超速」，確認兩種音訊都播放；移離事故後不播放過期警示。
- GPS、拖曳、地址三種方式送通報；帶照片、引號、換行與 HTML 文字；重新整理後查驗內容。
- 新增後直接解除；解除後確認地圖及警示資料同步移除。
- 切換測試資料庫故障，新增失敗保留表單，刪除失敗保留標記；恢復後可重試。
- 手動地址與其他類型通報後，再送一般 GPS 通報，避免隱藏欄位殘留必填。
- 搜尋目的地、開始規劃路線、回到定位中心、缩放與拖曳地圖。
- 手機尺寸檢查與 GPS 中斷恢復。

定位是模擬資料；測試不證明實際道路風險、GPS 精度、鎖屏／背景可靠性或機車通行限制。地址、地圖、天氣、路線使用外部服務，需要另外考慮可用性。

## Java 相容服務建置與設定

參考 `.env.example`，在 shell 或託管平台設定 DB_URL、DB_USER、DB_PASS、PORT。TDX_CLIENT_ID／TDX_CLIENT_SECRET 只在使用匯入工具時需要；Java 不自動讀取 .env 檔案。

```sh
mvn clean package
java -jar target/accident-api-1.0-jar-with-dependencies.jar
```

不要將測試伺服器部署到公開環境。前端預設使用 `location.origin`；Vercel 的 `/api/*` 轉送 Cloudflare Worker。Render 已退出正式主線；Java 本機測試透過 fixture 在啟動前設定 `window.API_BASE_URL`。

## V2 隔離可行性工具

參考 [V2 進度](v2/progress.md) 與 [重現方式／真機矩陣](v2/feasibility.md)。路由網路探測只使用公開地標；感測工具不連正式 API。桌面／模擬測試不能替代 iOS、Android 與實際手機架驗證。
