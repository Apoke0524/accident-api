# 帳號登入：工作紀錄（尚未上線）

起點：36c4056；程式提交：087badd。此版本只有本機提交，未 push、未部署；公開預覽仍 ec6850f。Google 專案由 XW 個人帳號管理，沒有在學校帳號建立設定。

- Email／密碼登入、註冊、登出與 Google OAuth 程式已實作，入口取代原開始導航頁。忘記密碼只保留說明，不寄信、不假回成功；登入不自動授予 GPS。
- 登入／註冊等操作先初始化共用語音播放器，再等待後端驗證；Google 使用彈出視窗、來源／視窗檢查及 Server Session 驗證。播放阻擋時顯示啟用語音；實機／跨瀏覽器仍待验收。
- 密碼使用 SHA-256 前處理＋pgcrypto bcrypt cost 12，Cookie HttpOnly／Secure／SameSite=Lax；Session 寫入前查 DB、登出撤銷、登入原子限流。未驗證 Email 不自動連結 Google 帳號；Email 驗證信與密碼重設未製作。
- 新登入者通報設計使用獨立 auth_reports，舊表維持公開讀取；共用原 ID sequence，舊 Java 的固定 user_reports CRUD 無法刪除新表通報。新版解除僅本人；舊通報不自動歸戶。解除改為頁面內二次確認並可取消，失效登入／非本人有明確提示。
- 前端 48＋Worker 9＋Java 15 項（共 72）通過；型別、build、歷史稽核通過，npm audit 為 0。涵蓋真實 PostgreSQL 密碼／Session、Unicode 長密碼、登出／過期、Origin、他人／舊通報、舊 API 隔離、Google state／惡意回呼及併發限流。
- 隔離瀏覽器已驗證註冊、錯誤密碼、登入、登出、重新整理後繼續使用、忘記密碼提示與新增通報；390×844 頁寬 390。解除流程的舊原生確認框使測試瀏覽器暫停回應，改為頁面內確認後仍需重測；舊入場動畫會遮住部分按鈕，已移除、也待重測。沒有授權 GPS 或變更真實通報。
- Neon Accident／production／neondb 已執行 002-auth.sql，核對仍有 6 筆舊通報、4 張原圖、4 份備份，帳號 0；AUTH_SECRET 已直接存 Worker 加密 Secret。003-owned-reports.sql 尚未執行，沒有搬動／刪除通報。
- Google Cloud 專案 accident-api-auth 已建立在 XW 個人帳號；持有人已同意支援信箱及 OAuth 憑證保存範圍。Google 使用者資料政策需本人確認，品牌／用戶端建立、Google Secrets 與實際 Google 登入仍未完成。學校帳號未建立設定。
- 公開 Cloudflare 仍為 ec6850f、部署 b5bb237a-0ebc-4528-a906-8a8def23a001；本輪未部署／push，CI 尚未執行新版，Vercel 亦未更新。等政策確認、解除重測、003 移轉、Google 設定及公開回歸後，才推原分支。

版本工作紀錄：[登入系統 README](https://github.com/Apoke0524/accident-api/blob/fix/urgent-runtime-errors/docs/releases/2026-10-07-account-login/README.md)（目前僅本機文件，推送後連結才存在）；[部署與回復說明](https://github.com/Apoke0524/accident-api/blob/fix/urgent-runtime-errors/docs/auth-deployment.md)。前端／Worker 必須一併回復；保留新帳號及通報表，舊版不會顯示新表通報，不能刪表或整庫回復。


下一步：持有人確認 Google 政策、關閉卡住的隔離測試視窗；重啟純記憶體 PostgreSQL 測試服務，重新驗證頁面内解除與入口點擊；執行 003 移轉、建立 Google Web 用戶端／存加密 Secrets；公開端以自有合成帳號完成 Email、Google、照片與權限回歸後，再 push 原分支並等待 CI。

忘記密碼與 Email 驗證信、實機／背景語音、Google 公開發布與正式 Vercel OAuth、官方事故候選及共同 PRD 不因此標為完成。
