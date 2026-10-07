# Email／Google 登入系統

起點：36c4056；初始登入程式：087badd；Google 同分頁：532a8c6；登出修正及已部署功能：50d2127。

公開預覽：[高雄機車安全預警](https://accident-api-pilot.xuanweilin805.workers.dev/)

- Email／密碼註冊、登入、登出與 Google 登入已部署，入口取代原開始導航頁。忘記密碼僅保留說明，不寄信；Email 驗證信仍未製作。
- Google 改為同分頁重新導向，避免手機／內嵌瀏覽器彈窗問題；真正回呼後由 Server Session 確認身份。返回新頁需按「繼續開啟地圖・啟用語音」提供新的播放手勢，不能宣稱跨頁後自動播放一定成功。
- 密碼 SHA-256 前處理＋pgcrypto bcrypt cost 12；Cookie HttpOnly／Secure／SameSite=Lax。Session 寫入前查 DB、登出撤銷、原子限流；未驗證 Email 不自動連結 Google 身份。
- 新通報存 auth_reports，舊 user_reports 公開讀取並維持未歸戶；共用原 ID sequence。新版解除僅本人，舊 Java 的固定 CRUD 不能刪除新表通報；這不代表舊 API 或舊通報治理已完成。解除為頁面內二次確認，可取消。
- Neon 002／003 增量移轉均完成；移轉核對 6 筆舊通報、0 筆新通報、4 份照片備份，原圖保留。AUTH_SECRET、DATABASE_URL、Google Client ID／替代密鑰均只存指定 Worker 加密 Secret。
- Google 使用 XW 個人帳號的 accident-api-auth，政策依持有人當下同意完成；僅要求 openid、email、profile。誤出現在工具紀錄的首組密鑰已由持有人停用並移除，未用於部署；真正登入以後來的替代密鑰驗證。GitHub 不含任何密鑰值、連線字串或私人照片。
- 本機前端 48＋Worker 9＋Java 15（共 72）通過；型別、build、歷史稽核通過，npm audit 0。新增 CI 密鑰掃描，檢查追蹤檔案與可取得的工作分支提交，只輸出檔名與結果，不輸出匹配值。遠端 CI 結果見 PR checks。
- 隔離瀏覽器已重測註冊、登入、錯誤密碼、忘記密碼說明、新增通報、取消解除、確認本人解除與登出；舊原生確認框及入口遮擋問題已修正。没有動真實通報或授予 GPS。
- 公開 API：Email 註冊／登入／登出與 Session 撤銷、Cookie 屬性、未登入寫入 401、他人解除 403、惡意 Origin 403、照片二進位雜湊、同請求同 ID 通過；合成通報已清除，原有 6 筆通報 ID 保留。保留 2 個無通報的合成 API 測試帳號，以及 1 個合成 UI 測試帳號，沒有使用真人密碼。
- 公開瀏覽器：實際個人 Google 登入回呼、繼續開啟地圖、登出通過；Email 註冊、錯誤密碼、忘記密碼說明與正確登入通過。沒有語音失敗提示；這是浏览器验证，仍不代替實機騎乘、背景／鎖屏驗收。
- Cloudflare 功能版本 50d2127，部署 aa49b795-505a-4e83-9bad-0db34fde311a；前端與 Worker 同版，登入畫面已可見。原分支推送不合併 main；正式 Vercel 仍為先前版本，受保護分支預覽與正式 OAuth 尚未完整驗證。

下一步：請共同驗收登入畫面、Google 返回後的語音操作與手機體驗；再討論 Email 驗證／密碼重設、帳號設定及通報治理。官方事故候選、門檻、受控閒置、實機／背景驗證及共同 PRD 仍保留，沒有因此標為完成。

## Google 發布狀態

Google 控制台仍為測試模式，只要求基本 OpenID Connect 登入資料。[Google 官方說明](https://support.google.com/cloud/answer/15549945)明定此範圍不要求使用者在測試名單，亦不套用測試授權七日到期規則；本輪實測為專案持有人的個人帳號，不宣稱已驗證各種其他帳號或品牌正式發布。Google 驗證後畫面可能以 Worker 網域顯示應用程式，名稱／Logo 品牌驗證仍待處理。

## 回復

參照 [部署與回復說明](../../auth-deployment.md)。保留 auth_user、Session 與 auth_reports，新舊通報都不刪；前端、Worker、API 來源一起處理。前版 Worker 不讀新表通報，全面退回須先安排相容讀取。不得 force push 或整庫還原覆蓋後來的通報。
