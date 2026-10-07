# v0.1.0：尚未加入 AI 的基礎版本

2026-10-07 已發布：[Vercel 正式站](https://accident-api.vercel.app/)。依使用者授權將 `fix/urgent-runtime-errors` 以標準 Git 非快轉合併到 `main`，合併提交 `33147c601fb0269743aebb5cc649a1704234f461`；GitHub 確認 [PR #1](https://github.com/Apoke0524/accident-api/pull/1) 已 merged，沒有 force push。發布紀錄隨後以文件提交補入 main，功能程式不變。

[main 的 Vercel 正式部署](https://vercel.com/apoke0524s-projects/accident-api/BTYVwPJi9GgyhVKRQPV9yYb2JfCh) 已顯示 Production／Ready，正式網址指向新版。Cloudflare 後端功能版本為 `4a60d94`，部署 `92eec65e-ecbf-472b-955c-a1d5bfc29394`；API rewrite 指向該 Worker，沒有部署另一套後端。

## 本版範圍

- 高雄試行地圖、版本化歷史事故靜態資料、A1／A2 分類與圓形群聚。
- GPS 狀態與語音提醒、位置失效時暫停預警。
- Email／Google 登入、登出、私人暱稱／通勤時間／機車設定。
- 登入後通報、照片壓縮與 KV 儲存、重試去重、本人解除。
- Cloudflare Worker＋專案帳號 Neon＋KV；新版不依賴 Render。

本版沒有 AI 運算、騎乘評分或替代路線推薦。Email 驗證信／寄信重設密碼尚未實作；忘記密碼保留說明。GPS／語音的實機騎乘、背景與鎖屏行為尚未驗收，事故資料日期／事件 ID 的缺失及警示門檻限制見既有資料規則。

## 發布驗收

[main 合併提交 CI](https://github.com/Apoke0524/accident-api/actions/runs/37643043968) 已成功：前端 50、Worker 11、Java 15（共 76）測試、型別／build、歷史品質稽核與憑證掃描。正式站另外完成下列驗收：

| 範圍 | 正式站結果 |
|---|---|
| Email 與 Session | 註冊／登入成功，錯誤密碼 401；Cookie HttpOnly／Secure／SameSite=Lax；登出撤銷，舊 Session 不能新增通報 |
| 私人設定 | 本人儲存／重讀一致；其他帳號不取得偏好，匿名 401 |
| 通報與照片 | 合成 JPEG 上傳、下載雜湊一致、重試同 ID；未登入寫入 401、他人解除 403、惡意 Origin 403 |
| Google 與語音入口 | 以既有 XW Google 帳號真正返回正式站，確認 Server Session，按繼續開啟地圖；無語音播放失敗提示 |
| 手機與地圖 | 390×844、320×568 無橫向溢出；私人設定、圖層彈窗與通報表單可操作；基本→新版底圖返回通過 |
| 歷史資料 | 正式站靜態 JSON SHA-256 與 manifest 相符，5,238 筆；缺日期／事件 ID 的限制保留 |
| 停用 Render 後 | 正式站四張既有照片逐張雜湊／尺寸一致，Worker readiness 與 Neon reachable；沒有透過 Render 讀取 |

本輪僅新增並解除自有合成通報，原有 6 筆通報 ID 保留；保留 2 個合成 Email 測試帳號及 1 份合成私人設定。Google 測試不更改真人偏好，未授予定位權限。瀏覽器尺寸與播放入口驗證不代表實機聽音、GPS、背景或鎖屏驗收。

週期唯讀稽核已隨合併進入預設 main，排程為週二 10:17（Asia/Taipei）；首次排程仍待自然執行。歷史 manifest 保留原 Render source 作擷取出處，運作時只讀 Vercel 靜態 JSON。金鑰值、資料庫備份及私人照片未提交 Git；測試腳本與截圖亦留在 Git 外。

原 Render `srv-d7oj2vv7f7vs739dsv7g` 已 Suspend，控制台顯示 Suspended／Resume Web Service；新 Render `srv-db32hf3ncjis73e878hg` 先前已 Suspend。服務設定、原 Neon 資料庫、照片與私密加密備份保留，沒有刪除服務或原庫。

## 目前平台帳號

| 平台 | 管理情況 |
|---|---|
| Neon | 已搬至專案專用 Gmail `accidentapi.notify@gmail.com` 的 Accident 免費專案，新版 Worker 使用該庫 |
| Cloudflare | 仍由 XW 原帳號管理 accident-api-pilot／KV，未宣稱管理權已搬移 |
| Google OAuth | XW 帳號的 accident-api-auth；正式站回呼已授權，僅 openid／email／profile |
| Vercel | 原 apoke0524s-projects／accident-api，正式部署來源 main |
| GitHub | 私人儲存庫持有人仍是 Apoke0524 |
| Render | 原 XW 與新專案帳號各一套服務均停用，保留設定供回復 |

## 回復

保留合併前正式提交 `b0f6cb0` 及原 Render 的已成功部署 `852ae30` 設定。需要回復時先確認新帳號／通報／KV 圖片相容性，不能直接將正式站退回不讀新表的舊版並宣稱資料完整；不把新庫切回舊庫、不整庫還原覆蓋新寫入。原 Render 可恢復，但只支援原 Java 的舊表契約，且仍需處理原公開寫入的權限。
