# Email 驗證與密碼重設

寄件人為 `accidentapi.notify@gmail.com`，收件人為使用者註冊或忘記密碼時輸入的 Email。僅 Email／密碼帳號使用這個流程；Google 帳號繼續使用 Google 登入。本輪沒有修改帳號 Email 的功能，也沒有自動連結兩種帳號。

## 使用流程

- Email／密碼新註冊先寄出 6 位驗證碼，在原註冊畫面輸入正確才建立帳號與登入。送信時不建立使用者、不保存密碼；寄件故障或寄信未配置時不會繞過驗證。新註冊不需要開啟 Email 連結或進入個人檔案驗證。
- 驗證碼 10 分鐘有效、最多嘗試 5 次、只可使用一次，綁定收件 Email；重送後舊碼失效。重新寄送等待至少 60 秒，每個 Email 每小時最多 5 次、來源 IP 每小時最多 10 次；共用每月寄信限額仍適用。
- 同一瀏覽器分頁重新載入後，恢復未完成的驗證畫面。`sessionStorage` 僅保存 Email、隨機 challenge 與時間，不保存密碼或驗證碼；恢復時須再次設定並確認密碼。伺服器以現有驗證紀錄核對有效期限與重寄等待時間，恢復本身不寄信、不消耗驗證猜測次數、不建立帳號。過期或失效時可明確按「重新寄送」；成功、修改資料或切換登入時清除暫存。關閉分頁、清除瀏覽器資料或禁止暫存時無法保證恢復，閒置超過 24 小時的狀態不再恢復。
- 既有未驗證密碼帳號保留驗證連結：30 分鐘有效，只能確認一次，開啟後須按「確認 Email」，避免郵件掃描程式消耗連結；確認不會自動登入。
- 忘記密碼填寫註冊 Email，或在帳號設定要求重設。對不存在、Google-only 帳號或暫時寄送失敗均回相同條件式說明，避免洩漏帳號是否存在。
- 重設連結 15 分鐘有效，只能使用一次，新密碼與註冊密碼均為 8–128 字元；成功後撤銷所有舊 Session。Google-only 帳號不會收到重設信或因此新增密碼。
- 既有帳號仍可登入，這輪未強制未驗證 Email 使用者重新驗證才能進入地圖。驗證狀態與重新寄送入口可在帳號設定查看。

## 寄信設定

獨立寄信 OAuth 用戶端只申請 `https://www.googleapis.com/auth/gmail.send`，不申請讀取信箱、刪除信件或完整 Gmail 權限。網站 Google 登入的 `GOOGLE_CLIENT_ID`／`GOOGLE_CLIENT_SECRET` 不擴充權限。

Cloudflare `accident-api-pilot` 使用三個加密 Secret：`GMAIL_CLIENT_ID`、`GMAIL_CLIENT_SECRET`、`GMAIL_REFRESH_TOKEN`，並以 `AUTH_MAIL_ENABLED=1` 啟用。只要缺少任一設定，公開 config 回寄信未啟用，寄信端點回 503；不得用前端成功提示取代寄信設定。

2026-10-10：專用 `accident-api-mail` Google Cloud 專案與 Gmail API 已建立，帳號持有人完成 gmail.send 授權，並確認收到寄給專用信箱自己的測試信。三項憑證已由只存記憶體的本機設定工具透過 stdin 保存到指定 Cloudflare Secret，沒有憑證檔案或 Git 提交。設定完成後不需再次填寫 Client ID／Secret。

2026-10-11：服務介紹、隱私政策與服務條款已發布到 Vercel 正式站；專用寄件帳號已透過 Search Console 的 HTML 檔案驗證 `https://accident-api.vercel.app/` 擁有權，Google 已保存公開頁連結及授權網域。Audience 已切換為 **Production（實際運作中）**。這與 Google 的品牌／敏感權限審查通過是不同狀態：控制台仍顯示資料存取未驗證，重新授權仍可能顯示未驗證警告。只有專用寄件帳號授權 Gmail，一般使用者無須授權信箱；100 位 OAuth 授權使用者限制不是收件人數限制。[Google 品牌要求](https://support.google.com/cloud/answer/15549049?hl=en)、[Audience 與授權限制](https://support.google.com/cloud/answer/15549945)。

公開頁為 `/about.html`、`/privacy.html`、`/terms.html`；建置只複製明確的公開檔案清單，不發布內部文件、設定或使用者資料。網站擁有權驗證檔需保留。既有 Client Secret 在 Google 控制台不可再次讀取，新用戶端由帳號持有人親自建立，僅在本機記憶體中交給授權工具，不下載憑證檔案。帳號持有人已親自完成未驗證警告與新的 `gmail.send` 授權；Production refresh token 實際交換成功，Google 接受送到專用寄件信箱的測試信，三項憑證已存入指定 Cloudflare Secret。已在該信箱收件匣打開並確認 2026-10-11 12:10（台灣時間）的自寄測試信；此證據不保證其他收件網域或日後每封郵件都能送達。

原 Testing 試行配置 `AUTH_MAIL_AUTHORIZED_UNTIL=2026-10-17T12:00:00Z`，即台灣時間 **10 月 17 日 20:00**。2026-10-11 已完成 Production 與新的授權、自寄 API 測試，故移除部署中的此試行期限；可選截止保護仍保留於程式與測試，日後若指定過期或無效日期，公開 config 回關閉、端點回 503。沒有安排自動付費或自動重新授權。

不連結 Google Cloud 帳單、不開啟付費試用。Google OAuth 的 Testing 狀態會讓含 Gmail scope 的 refresh token 在 7 天後到期，因此需要核對 Audience 發布狀態；Production 也不代表永不到期，撤回授權、帳號安全事件或 Google 政策可能要求重新授權。[Google OAuth token 到期條件](https://developers.google.com/identity/protocols/oauth2)。若 Google 顯示未驗證應用程式警告，由帳號持有人親自確認授權；不自動繞過警告。

## 保護與限額

寄信固定使用 Google token 與 Gmail API 端點，不跟隨重新導向；不記錄憑證、郵件本文或 provider response。Refresh token 只在後端記憶體與指定 Secret，不放 GitHub、原始碼、前端、README 或日誌。

全專案每個台灣時間（UTC+8）曆月最多 **1,500 次寄信嘗試**，取消原每日 50 次限制。驗證碼、重送、既有 Email 驗證、密碼重設與私人報告 PDF 共用額度；失敗仍消耗額度，下月 1 日 00:00 重設，不結轉。這是 App 自設上限，不保證 Gmail 收件或平台可用性。寄送／重設請求另受來源 IP 與收件目標限制，DB 只存雜湊 bucket。新增註冊仍有既有註冊限流。

月份長短不影響 1,500 次上限。每月使用不同 bucket，以 PostgreSQL 原子計數避免併發超額；固定 32 天的計數視窗確保當月不會提早重設。個人 Gmail 官方說明超過每日 500 封可能觸發封鎖，取消 App 每日限制不會取消 Google 自身的限制，也不保證新帳號或所有收件端的送達率；沒有啟用付費。[Gmail 寄信限制](https://support.google.com/mail/answer/22839?hl=en)。

註冊驗證碼存 HMAC-SHA256，使用伺服器 Secret 與隨機 challenge，DB 不存原碼、原 challenge 或待驗證的密碼。通過驗證後原子刪除 challenge 才呼叫 Better Auth 建立已驗證帳號；併發重複提交僅一次成功，客戶端不能以 `emailVerified` 偽造驗證。沿用既有驗證／限流資料表，不新增資料表遷移。

驗證與重設 token 的 DB 識別碼只存 SHA-256；驗證採原子刪除，重設由 Better Auth 原子消耗。連結使用 URL fragment，前端立即從網址清除 token，再由明確的 POST 送到同源 API；token 不附於一般 HTTP URL／Referer。所有寫入要求允許 Origin，拒絕使用者提供任意 callback 或 redirect URL。

寄件服務會收到必要的收件 Email、郵件內容，以及經本人確認寄送的私人報告 PDF。報告可包含摘要、建議、事件時間／座標，不附完整 GPS 軌跡；不寄送使用者密碼。PDF 只寄到登入帳戶的已驗證 Email，每帳戶每小時最多 5 次，同一趟每 10 分鐘最多 1 次，與驗證／重設共用 1500 月額度。

## 驗證方式

隔離 PostgreSQL 與 mock Gmail 測試包含註冊前寄碼／驗證後建帳、寄信故障不建帳、錯誤 Email、過期、重送失效、併發與重放、嘗試上限、8 位密碼，以及既有一次性驗證／重設、撤銷舊登入、未知／Google-only 帳號與濫用限額；Worker 原生 runtime 驗證 OAuth refresh 與 Gmail request，以及禁止跟隨重新導向。`auth-review-server.ts --mail-review` 只使用記憶體中的測試信箱，沒有寄出真實郵件。

月限額測試涵蓋台灣時間跨月、跨年、閏年二月、31 天內不重設、舊每日額度不影響寄送、各郵件類型共用計數、失敗消耗及最後一筆額度的併發競爭。

真實驗收以專用寄件信箱為收件人測試，避免修改真實使用者密碼。若 Gmail 授權到期，可重新設定三個 Secret；停用寄信以 `AUTH_MAIL_ENABLED=0` 再部署，不需要刪除使用者帳號。

2026-10-10 試行部署版本 `17ec8fb0-6c5d-4cae-9948-70fa0baa1343`，來源 `v2-account-mail-2026-10-10`。公開 auth config 確認 Email 驗證／密碼重設均啟用，資料／版本檢查通過；既有 Google 帳號設定正確顯示使用 Google 登入。前端 159 項、Worker 38 項、TypeScript 與建置通過。沒有對真實使用者執行密碼變更。
