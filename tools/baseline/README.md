# 第 0 階段基準量測工具

這些工具不由正式 `index.html` 載入，不會在 CI 自動對雲端發流量，也不修改正式服務。

## HTTP：正式站或測試站的唯讀量測

需要 Windows PowerShell 與支援 `%{json}` 的 `curl.exe`。從專案根目錄執行：

```powershell
./tools/baseline/measure-http.ps1 -Url 'https://accident-api.vercel.app/' -Label frontend -OutputDirectory target/baseline -Samples 3
./tools/baseline/measure-http.ps1 -Url 'https://accident-api-6js1.onrender.com/api/accidents' -Label accidents -OutputDirectory target/baseline -Samples 3
./tools/baseline/measure-http.ps1 -Url 'https://accident-api-6js1.onrender.com/api/reports' -Label reports -OutputDirectory target/baseline -Samples 3
```

預設只保存時間、狀態與下載量，回應內容丟棄。`-SaveBodies` 另存 body 與 headers，只在確實需要時使用，資料放 `target/` 或其他未追蹤的私有目錄；不要提交通報內容、照片、cookies 或 credentials。

DNS、connect、TLS、TTFB 是由請求起點算起的累積時間，不能直接把各欄位相加。`downloadedBytes` 是 curl 實際接收的 response body bytes；這組工具沒有要求壓縮，不能把結果當成瀏覽器協商壓縮後的流量。TTFB 包含網路、平台、API 與 DB 等等待，無法單憑它分出 SQL 耗時。

要測閒置，先完成暖機樣本，關閉會呼叫 API 的測試頁，記錄停止時間。由本測試至少十六分鐘不發 API 請求，再量測第一筆與後續暖機樣本。其他使用者及平台流量不可控，因此只稱「本測試閒置後」，不聲稱已證明 compute 休眠。

不要為取得漂亮數字持續預熱。三個樣本只報中位數及範圍，不將它當成有統計代表性的 P95。

## 照片：隔離 localhost 流程

先依 `docs/local-verification.md` 建置並啟動 `LocalTestServer`，它綁定 `127.0.0.1:8765`，使用 H2 暫存資料庫。

```powershell
node tools/baseline/bench-server.cjs
```

開啟 `http://127.0.0.1:8887/`，選擇自己允許測試的照片，執行三次量測。頁面只向 loopback API 寫入並清理測試通報，沒有照片壓縮；會分開記錄 FileReader Base64、JSON、POST、GET、JSON 解析及圖片解碼時間。量測 JSON 中不含圖片內容。

如果 POST 逾時但已寫入，程式可能無法取得 ID 清理；結束 `LocalTestServer` 會丟棄整個測試資料庫。不要將本測試頁或伺服器部署到公開站，也不要把其 API 改指向正式資料庫。

瀏覽器會依 EXIF 方向呈現圖片，因此檔案的儲存寬高與 `naturalWidth/Height` 可能交換。記錄第一筆與重複解碼結果，後者可能受到圖片快取影響。

## 版本核對與驗證範圍

保存被測的 git SHA、網址、資料版本／筆數、樣本時間與環境。Vercel production URL、branch preview 和 localhost 是不同目標，不能混用結果。前端與 API 也必須分別核對。

第 0 階段只建立基準與記錄問題，不修改載入、儲存或警示的產品行為。雲端測試優先唯讀；POST／DELETE、大照片上傳、斷線與資料庫故障使用本機隔離環境。本機 H2 的速度不代表 Neon 或手機網路。
