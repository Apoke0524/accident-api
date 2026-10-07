# 專案帳號的 Neon 搬移與 Render 重建

後續架構修正：新版後端只使用 Cloudflare Worker，新 Render 重建屬多餘的過渡操作，已停用，可恢復；原 Render 暫供舊正式站。以下保留搬移當下的驗證紀錄，最新狀態見 [Cloudflare 主線紀錄](../2026-10-07-cloudflare-primary/README.md)。

功能提交：`4a60d94`。工作分支：`fix/urgent-runtime-errors`，未合併 main。
Cloudflare 公開預覽：[試行站](https://accident-api-pilot.xuanweilin805.workers.dev/)，部署 `92eec65e-ecbf-472b-955c-a1d5bfc29394`。

## 已完成

- 在專案專用帳號建立免費 Neon Accident，AWS Singapore。使用 PostgreSQL 完整備份／還原，保留 schema、索引、外鍵、流水號、帳號、密碼雜湊、Session、通報、私人設定與照片備份；沒有用 CSV 重建帳號。
- 切換前比對十張 public 資料表的完整列內容 SHA-256、欄位／預設值與 sequence last_value／is_called，全部一致。搬移當下歷史紀錄 5,238、舊通報 6、登入者通報 0、使用者 6、帳號 6、Session 3、設定 1、照片備份 4、限流 5、驗證資料 0。
- 原庫 PostgreSQL 17.11／pgcrypto 1.3，新庫 18.6／pgcrypto 1.4；完整還原及實際密碼登入驗證通過。沒有更改既有使用者密碼、Google Client Secret 或 AUTH_SECRET。
- Cloudflare DATABASE_URL 已改為新庫的 pooled 連線，值只存原 Worker 加密 Secret。KV 與四張舊照片保留。備份與工具在 Git 儲存庫外；備份以 Windows CurrentUser DPAPI 加密並核對解密結果，沒有提交私人資料。
- 新增 DATABASE_MAINTENANCE 切換守門：設為 1 時登入／Session、私人設定與 API 寫入回 503、Retry-After 60，保留通報與照片公開讀取；目前已恢復正常。固定 Wrangler account_id，避免新增帳號後部署到錯誤 Cloudflare 帳號。

## 驗證

- Worker 11 項、型別與 build 通過；前端與 Java 本輪未修改。CI 一併執行原前端 50 與 Java 15 項，結果見 [PR 檢查](https://github.com/Apoke0524/accident-api/pull/1/checks)。
- 新庫公開 API：Email 註冊／正確與錯誤密碼、HttpOnly／Secure／SameSite Cookie、設定儲存與另帳號隔離、401 匿名／撤銷 Session、403 不允許 Origin／他人解除、照片二進位一致、重試同 ID 全部通過。合成通報已清除，既有 6 筆通報保留；2 個合成帳號及 1 份合成設定保留，測試密碼／Cookie 不寫檔。
- 四張舊照片逐張以公開 API 核對 SHA-256、尺寸與無 EXIF，全部通過。
- 公開瀏覽器以原 Google 帳號真正登入返回，按繼續後開啟地圖，讀取原帳號設定與既有通報；沒有更改真人偏好或授予 GPS。這不代替實機聽音、騎乘或背景定位驗收。

## Render 重建與相容性

專案 Gmail 已有自己的 Render 帳號，原帳號不能再改成相同信箱。使用者選擇在新帳號重建免費服務、保留舊服務。私人 GitHub 專案需要原持有人 Apoke0524 的部署連線；新 GitHub 帳號沒有原私人儲存庫權限。

- 新帳號服務：[accident-api-project](https://accident-api-project.onrender.com)，服務 `srv-db32hf3ncjis73e878hg`，Singapore、Docker、Free $0／月、Auto-Deploy Off。部署 `dep-db32hfrncjis73e87bg0` 已 Live，來源 `c3133300ad7bda4d6ed15f1eb1ff4306fe2dd978`、工作分支 `fix/urgent-runtime-errors`。
- 新服務已使用新 Neon 的 pooled JDBC 連線。歷史 5,238、既有通報 6、Java 新增通報立即由 Worker 讀到、刪除後兩邊恢復 6 筆，全部通過；四張原 Base64 照片與舊 API 回傳內容 SHA-256 一致。新服務不是登入 API；登入與私人設定仍由 Worker 提供。
- 原 Render 保留 [原網址](https://accident-api-6js1.onrender.com)，服務 `srv-d7oj2vv7f7vs739dsv7g`。環境變數須先展開秘密欄位再修改，保存後重新載入核對值，不能只看輸入時的頁面。Restart service 沿用部署時的環境，需重新部署才能套用新變數；最新 main 仍有舊建置問題，使用先前成功提交 `852ae30e6f1348bc31830da99607d69b7af54999` 保留原網站相容性。部署 `dep-db32mlk9v7es73aols4g` 已 Live；歷史 5,238、通報 6、Java 新增立即由 Worker 讀到及清理後兩邊恢復 6 筆均通過，確認原服務也已切換新庫。Auto-Deploy Off，避免重新部署有建置問題的 main。
- main 未合併，正式 Vercel 前端仍為原版，API 網址仍指向保留的原 Render；新 Render 作為專案帳號的 Java 服務，不宣稱已改正式前端網址。Cloudflare 預覽直接連 Worker。

## 平台帳號與工作清單

| 平台 | 現況 | 本輪完成／剩餘 |
|---|---|---|
| 專案 Gmail | accidentapi.notify@gmail.com | 專案管理帳號已建立；尚未啟用驗證信／重設信寄送 |
| Neon | 新 Accident 屬專案帳號；原 Accident 留在原帳號 | 完整資料與 schema 已搬移；舊庫保留，沒有刪除或移交舊帳號 |
| Render | 新服務屬專案帳號；舊服務屬 XW | 新服務已停用；原 API 已切新 Neon，暫供舊正式站，待正式站切換新版後停用 |
| Cloudflare | Worker 與 KV 仍屬原 XW 帳號 | DATABASE_URL 已切新 Neon；帳號／管理權移轉尚未完成 |
| Google OAuth | accident-api-auth 仍屬 XW 個人 Google 帳號 | OAuth 保留且搬移後登入通過；沒有搬 OAuth 專案或變更密鑰 |
| GitHub | 私人儲存庫持有人 Apoke0524 | 新 Render 已連 Apoke0524 部署憑證；沒有移交儲存庫或改公開。accidentapinotify 不等於儲存庫持有人 |
| Vercel | 原設定保留 | 正式前端未更新；帳號管理權未移轉 |

憑證只存指定 Worker Secret／Render 私密環境變數。版本紀錄不含 DB 密碼、OAuth 密鑰、登入 Cookie 或私人備份；帳號搬移不等於所有平台已由新 Gmail 接管。

## 回復與限制

原資料庫保留，不刪除舊帳號或服務。切換後有新寫入時，不可直接切回原庫或以舊備份覆蓋新庫；須先暫停兩邊寫入、備份新庫並核對增量，再決定回復方式。

Cloudflare 帳號及 KV 歸屬沿用原設定，這次搬的是 Neon 與連線，沒有宣稱完成 Cloudflare 帳號搬移。免費 Neon／Render 仍可能休眠，帳號搬移不會消除休眠。Email 驗證／密碼重設寄信、通報治理、實機驗收及 main 發布仍未完成。
