# Cloudflare 主線與多餘 Render 停用

工作分支 `fix/urgent-runtime-errors`。Cloudflare 功能版本仍為 `4a60d94`；本輪只改文件及外部服務狀態，沒有改前端／後端程式、資料庫 schema 或金鑰。

## 正式採用的新版架構

- 前端：Cloudflare 公開預覽；Vercel 分支使用同源 `/api` rewrite 到 Worker。
- 動態 API／登入／私人設定：Cloudflare Worker。
- 資料庫：專案專用帳號的 Neon Accident。
- 圖片：Cloudflare KV；DB 只存圖片參照。
- 歷史資料：版本化靜態 JSON 與 manifest。

新版沒有 Render 依賴。Java 原始程式保留作課程實作及相容性參考；匯出工具與基準紀錄中的原 Render 網址屬歷史來源，沒有改寫來源證據。

## 本輪操作與驗證

新建的 `accident-api-project`（`srv-db32hf3ncjis73e878hg`）不是新版需要的服務，已在專案帳號控制台停用。控制台顯示 Suspended／Resume Web Service，設定保留且可恢復，沒有刪除服務或資料。Auto-Deploy 維持 Off。

停用後以唯讀請求確認：

- Worker `/health/ready`：200。
- Worker `/api/reports`：200，既有 6 筆。
- Cloudflare `/data/manifest.json`：200。
- 原 Render `/api/reports`：200，既有 6 筆。

這輪不新增或刪除測試資料。文件同步桌面進度表，推送原分支；原 CI 繼續執行前端 50、Worker 11、Java 15 項及憑證／歷史稽核，結果見 [PR 檢查](https://github.com/Apoke0524/accident-api/pull/1/checks)。

## 舊正式站的過渡

`https://accident-api.vercel.app/` 尚未發布新版，仍呼叫原 Render `accident-api-6js1`。此服務已連新 Neon，現在保留以避免中斷舊正式站；它不是新版部署的一環。

後續正式發布需核對 Vercel 的 Google callback URI、Worker ALLOWED_ORIGINS、第一方 Session Cookie、登入／登出、通報／圖片及靜態資料。正式前端確認使用 Worker 並驗證後，再停用原 Render。本輪沒有合併 main、發布正式前端或變更 OAuth 設定。

各平台帳號與 Neon 搬移證據見 [前輪版本紀錄](../2026-10-07-neon-account-migration/README.md)。停用 Render 不等於已完成 Cloudflare／OAuth／Vercel 管理權移轉。
