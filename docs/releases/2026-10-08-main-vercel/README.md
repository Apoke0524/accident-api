# 手機地圖與通報治理正式發布

2026-10-08，使用者同意將本版合併 main 並發布到 Vercel。功能來源 `1c33ac2`，PR #2 合併提交 `b637553abd323d31a4484803e19576362640d229`。

- [PR #2](https://github.com/Apoke0524/accident-api/pull/2) 已合併，保留原分支與全部分步歷史，未 force push。
- [Vercel 正式站](https://accident-api.vercel.app/) 已發布。部署 `39x3Kc1HauR3T867JZoE2NCRG6mJ` 顯示 Production／Ready，來源 main／b637553，正式網域已指向該部署。發布文件後續提交只更動 Markdown；最新 main checks 可在 GitHub 檢視。
- 包含手機標記縮小、定位狀態點、中文搜尋與起點選擇、登入文字、三帳號解除／授權管理、全份現有高雄快照的新重點規則，以及取消黑圈／簡短群聚提示。登入、資料庫及 API 沿用現有 Cloudflare／Neon，Render 未恢復，金鑰未修改。

## 正式驗證

- 合併來源 push／PR 皆通過；[main 合併 CI](https://github.com/Apoke0524/accident-api/actions/runs/37743538321/job/113199576832) 亦通過：Java 15＋前端 64＋Worker 14＝93，以及密鑰掃描、歷史稽核、TypeScript／build。
- 正式首頁、CSS、群聚／治理／導航程式與 main 內容一致；比較已忽略 Windows 與 Linux 的換行差異。正式同源 API 回傳既有 6 筆通報；4 張舊照片 SHA、尺寸與無 EXIF 檢查通過。
- 正式瀏覽器：XW 的既有 Google 帳號完成授權返回，顯示登入成功，按繼續開圖後未出现語音重試按鈕。未授予 GPS、沒有投票或更改任何原通報。
- 390×844：頁面寬與捲動寬皆 390px；圖層彈窗 x0–390／y291–844，顯示 1,168 重點與新門檻。普通標記沒有深色輪廓；A1 為 30px、群聚為 34px。提示 `A1：1 · A2：0 · 通報：1` 約 162×33.5px，沒有直排長條。
- 原通報卡片已顯示 `已解決確認 0 / 3 人` 與確認入口，語意為下架保留；未對真實資料按下確認。正式驗證截圖留在 Git 外。

## 限制與回復

本輪沒有新增 AI／評分、Email 驗證／重設寄信或政府帳號權限；實機 GPS、鎖屏、騎乘與實際聽音仍需驗收。站內路線是汽車參考，機車可另開 Google Maps。歷史數字為原始紀錄，缺日期／事件 ID，不能稱為去重事故起數或事故機率。

Cloudflare 已在前輪部署本版 API（功能來源 `94bf480`），此次不重新切換資料庫或憑證。可回復前端部署；後端不可退回不認識治理狀態的舊 Worker，以免已下架通報重新出現或被硬刪除。保留投票／操作紀錄與 KV 圖片，不整庫還原。

## 同版追加：帳號設定、騎乘定位與手機底部修正

已完成正式發布：功能 `4b1cf46`，PR #3 合併 main `208686aa2c86befa53210a6f72e4b526bb8df9b4`。Cloudflare 部署 `df13376c-62f1-4b6f-81da-d6d4c120593c`；Vercel Production／Ready `GXuGHhVjhKnmfXwFt1GL4iumAUgk` 來源 main／208686a，正式網域 https://accident-api.vercel.app/。後續 Markdown 提交會自動產生內容相同的部署，不另編版本號。

[main CI](https://github.com/Apoke0524/accident-api/actions/runs/37796251435/job/113376349513) 通過：Java 15＋前端 82＋Worker 15＝112，含歷史稽核、密鑰掃描、型別及 build。Cloudflare／Vercel 公開檔案均與來源一致，正式 API 的 6 筆通報／4 張照片及 5,238 筆歷史快照核對一致；未登入私人端點 401、外部 Origin 上傳 403、設定檔 404。無金鑰變更、無真實通報寫入，Render 維持停用。

正式瀏覽器既有 Google session 按繼續可進地圖並啟動定位；390×660／320×568 定位鈕距可視底端約 75px，可完整點擊且不開彈窗，沒有橫向溢出。帳號頁成功讀取原頭貼與機車設定，品牌／車齡同排、車型滿寬及 A–Z 排序正確，沒有儲存使用者測試選項。內嵌瀏覽器沒有取得實際 GPS，本次驗證不代表已完成實機工具列、GPS 或騎乘舒適度驗收。沿用目前無 AI 版本，不建立 V2；下一次先討論 AI PRD。
