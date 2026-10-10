# 帳號登入部署與相容性

登入實作使用 Better Auth、Drizzle 與既有 Neon；Google 登入專案由使用者的 XW 個人帳號管理。2026-10-10 V2 分支新增 [Email 驗證與密碼重設](auth-mail-deployment.md)，寄件專用 Gmail 使用獨立 OAuth 設定；功能啟用狀態以公開 config 與寄信驗收紀錄為準。以下較早的部署紀錄保留當時狀態。

## 部署順序

1. 在 `Accident / production / neondb` 執行增量移轉 `workers/api/migrations/002-auth.sql`，再執行 `003-owned-reports.sql`；私人設定另套用 `004-rider-profile.sql`。先檢查原通報及照片備份數量，移轉後再次核對；不要刪表、重新匯入或替舊通報指定使用者。
2. 在 `accident-api-pilot` 的加密 Secret 設定 `AUTH_SECRET`（隨機產生至少 32 字元），保留已授權的 `DATABASE_URL`。值不得進 Git、前端、公開 vars、聊天或輸出日誌。
3. 在自己的 Google Cloud `accident-api-auth` 設定 OAuth 品牌與 Web 用戶端；僅使用 `openid email profile`。Google 的使用者資料政策由帳號持有人確認。將 Client ID／Secret 分別存為 Worker 的 `GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET` 加密 Secret。
4. 已授權回呼 URI 必須精確包含 `https://accident-api-pilot.xuanweilin805.workers.dev/api/auth/callback/google`。若發布 Vercel，另外加入該站精確的 `/api/auth/callback/google` URI，並同步 `ALLOWED_ORIGINS`；不使用萬用字元。Google 尚未設定時按鈕停用，不假装登入成功。
5. 本機驗證後 `npm run build`，部署同一功能提交至 Worker；再以自有合成帳號測試公開部署，保留既有資料，僅清理本輪自有測試。測試 Google 真正返回、Email 註冊／登入／登出、圖片與本人解除，核對版本再 push 原分支。

## 登入與通報契約

- `GET /api/auth/config` 只回功能開關；`get-session`、`sign-up/email`、`sign-in/email`、`sign-in/social`、`sign-out`、`callback/google` 由 Better Auth 處理。未開放的重設密碼、變更密碼、帳號連結等端點回 501。
- 密碼先由 SHA-256 轉成固定長度輸入，再由 PostgreSQL pgcrypto 做 bcrypt cost 12；避免長密碼／Unicode 遭 bcrypt 的 72-byte 截斷。密碼規則 12–128 字元；沒有明文密碼儲存。
- 正式 HTTPS Session Cookie 為 HttpOnly、Secure、SameSite=Lax，期限 7 天；關閉 Cookie 快取，寫入前由資料庫驗證 Session。登出撤銷舊 Session。登入嘗試使用資料庫原子計數限流，不把原始 IP 當成可讀取的 rate-limit key。
- Google 自動帳號連結停用，避免尚未驗證的 Email 帳號自動取得 Google 身份。這個試行版尚未寄送 Email 驗證信；Google 與密碼帳號同 Email 時須使用原本登入方式。
- 列表、歷史資料與照片仍可公開讀取；新增／解除須登入，解除只允許通報本人。列表只提供 `canResolve`，不公開使用者 ID、Email 或 Session。
- 新通報存 `auth_reports`，舊通報保留在 `user_reports`；列表及圖片合併讀取。兩表共用既有 ID sequence，避免整数 ID 重疊。旧 Java API 的固定 `user_reports` CRUD 无法删除新表的登入者通報。這不是關閉舊 API，也不代表舊通報已完成治理。
- POST／DELETE 必須有允許的 Origin；CORS 本身不當成身份驗證。相同照片請求去重包含登入者身份，別人不能重放成自己的通報。
- 前端使用同源 `/api`。Vercel 設定 API rewrite 到 Worker，保持 Cookie 為第一方；2026-10-07 已發布正式站並實測 Google 回呼、Email 登入及 Session 撤銷。正式回呼為 `https://accident-api.vercel.app/api/auth/callback/google`，Worker 的 ALLOWED_ORIGINS 含該站精確 HTTPS Origin。

## 語音與驗證

按登入、註冊、Google 登入或已登入帳號的繼續按鈕時，立即初始化共用播放器，再等待網路驗證。Google 使用同分頁重新導向，前端僅接受 accounts.google.com 的授權網址；返回後查 Server Session，網址上的返回標記不構成登入。Google 返回新文件時，需按「繼續開啟地圖・啟用語音」提供新的使用者手勢，避免彈窗及自動播放限制。瀏覽器仍阻擋播放時顯示「啟用語音」備援入口，不能保證跨瀏覽器自動播放。

登入不自动授予 GPS；定位仍由使用者另外啟用。登出會停止定位及語音、清除位置標記與通報草稿。實機騎乘、背景／鎖屏語音與定位仍待驗收。

隔離 UI 服務：先 `npm run build`，再 `npx tsx tools/auth-review-server.ts`。其帳號、照片及通報只在記憶體 PostgreSQL，不讀正式連線；停止服務後全部清除。

## 回復

前端、Worker 及 API 來源必須一起回復，不能只換登入頁。保持新增的帳號與 `auth_reports` 資料，不刪表、Session、舊照片或備份；回到前版 Worker 不會讀到新表通報，不能宣稱新通報完整相容。先備份並安排相容性讀取／重新部署，再決定全面回復；不用 force push 或整庫還原。

## 私人騎乘設定

`GET/POST /api/profile` 僅以有效 Session 讀写本人資料；POST 要求允許 Origin 並限制 4 KiB。暱稱最長 30 字，機車品牌／車型 60 字，通勤時間為空白或 HH:mm，未知欄位（含 user_id）拒絕。`rider_profile` 與 auth_user.name 在同一 SQL 更新，回應 no-store；公開通報不輸出偏好。UI 晚到請求不覆蓋已切換帳號，失敗不假成功。此版沒有 Email／密碼變更或驗證信。

## 資料庫帳號搬移

新版只有 Cloudflare Worker 作為後端，不需要建立 Render。2026-10-07 正式站切換與驗證完成，新舊 Render 均已 Suspend；設定保留、未刪服務。以下 Render 步驟是先前過渡 API 的搬移紀錄與回復參考，不是現行部署必要步驟。

完整 PostgreSQL 備份／還原會保留登入表、密碼雜湊、Session、設定、通報、索引／外鍵與流水號；只匯出 CSV 不足以維持這些契約。切換前核對每張表完整內容、欄位／預設值與流水號狀態，保留原庫及私密加密備份，不能把資料或帳密放入 Git。

`DATABASE_MAINTENANCE=1` 暫停所有 API 寫入、登入回呼／Session 讀取與私人設定，回 503 和 Retry-After 60；Session 讀取可能續期，亦須暫停。公開通報／照片／健康檢查保留。切換完成設回 0 或移除。此開關只控制 Worker，不會暫停原 Java／其他資料庫寫入者，完整停寫須一併安排。

在指定 Cloudflare 帳號加密 Secret 更新 DATABASE_URL；Render 的 DB_URL／DB_USER／DB_PASS 只存指定服務環境。Render 秘密欄位先展開再編輯，保存後重載私下核對，避免只改到尚未載入原值的輸入欄。不要把顯示密鑰時的畫面／值寫進日誌或截圖。Restart service 沿用部署時環境，不能當成連線切換證據；必須確認使用新環境的部署成功，再以自有合成通報核對兩個 API 同時可見，清理測試資料。

搬移後不修改 AUTH_SECRET 或 Google OAuth 密鑰，既有密碼雜湊與登入帳號保留。測試新庫真實註冊、登入、Google 回呼、本人設定、照片與通報；所有寫入者確認使用新庫後才算完成。已有新增寫入時，不能只把連線切回原庫；須停寫、備份並核對增量。詳情見 [搬移版本紀錄](releases/2026-10-07-neon-account-migration/README.md)。
