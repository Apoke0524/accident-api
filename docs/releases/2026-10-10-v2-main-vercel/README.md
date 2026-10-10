# V2 main／Vercel 發布與驗收

2026-10-10 使用者授權將 `codex/v2-feasibility` 合併 main，並正式發布 https://accident-api.vercel.app/。功能來源 `fd030f51d887f3a53dadfbaf0e7d65ce772a29a4`；合併前 main 為 `c9167dfaf65f83cafb191e86b4f4c049cae19249`。

## 發布內容與配置

- TomTom 搜尋、手選起點與最快／安全優先／平衡策略；同一條候選路線合併顯示，不為湊三張卡製造不同路線。共用搜尋上限 4,900 次／月；Valhalla 全專案每日最多 100 次上游请求。
- 私人騎乘紀錄、基本報告、事件／軌跡地圖與報告快取；完整評分及 AI 行為建議仍受真機校準／資料品質門檻保護。
- 117 筆已核對官方油耗型式、個人實測油耗優先、CO₂e 估算；A2／密集歷史與通報合併提醒。
- 騎乘紀錄移至儲存設定後、油耗欄位留白，以及 Email 驗證／密碼重設彈窗間距修正。
- Vercel 沿用同源 `/api` 到 Cloudflare；改用既有 allowlist 建置工具，只發布 `workers/api/public-preview`。所有金鑰仍在 Cloudflare Secret，不新增前端憑證或 Vercel 金鑰。

Cloudflare 已部署 `17ec8fb0-6c5d-4cae-9948-70fa0baa1343`，來源 `v2-account-mail-2026-10-10`；Neon 007–009 遷移已在前輪套用。本輪不重新遷移、搬庫或改寫使用者資料。

## 合併前驗證

功能來源的 [GitHub CI](https://github.com/Apoke0524/accident-api/actions/runs/38053656219)通過：Java、前端 159 項、Worker 38 項、秘密掃描、歷史稽核、TypeScript 與建置。實際 Gmail 自寄測試由帳號持有人確認收件；完整驗證／重設流程採隔離資料庫驗證，未修改真實使用者密碼。

正式發布須另外核對 main CI、Vercel Ready／來源、公開資產、同源 API、私人端點防護與瀏覽器畫面；完成後於下方記錄實際結果，不將試行站結果冒充正式網域驗收。

## 保留限制與回復

Gmail Audience 仍為 Testing，寄信試行至台灣時間 **2026-10-17 20:00**，到期關閉寄信入口；長期品牌與網域驗證待完成。完整分數／AI 建議、彎道速度過快、真實機車禁行路網、背景／鎖屏、偏航與語音時機仍待實機验收，不因本次發布標成完成。詳見 [V2 進度](../../v2/progress.md) 與 [寄信限制](../../auth-mail-deployment.md)。

回復可用 Vercel 前一個已驗證 Production 部署或 git revert；不要整庫還原、刪帳號、行程、通報或照片。需要停用寄信時設 `AUTH_MAIL_ENABLED=0` 再部署後端。回復前端不等於回復共用 Worker；後端回復須先核對新增行程／報告与治理狀態的相容性。

## 正式發布結果

- [PR #7](https://github.com/Apoke0524/accident-api/pull/7)已合併 main `fd04e6b27b4db63984ae2ad5f92dd80d9642501b`，保留分支與功能歷史。來源 `6515f8c` 的 push／PR CI 與 [main CI](https://github.com/Apoke0524/accident-api/actions/runs/38065140484)全部通過，包含 Java、前端 159 項、Worker 38 項、秘密掃描、歷史稽核、TypeScript 與建置。
- Vercel Production／Ready `74ZzdMKGdTPxVhw4Yy5bi9JMxBMx`，來源 main／fd04e6b；正式網域 https://accident-api.vercel.app/ 已指向本版。37 個公開檔案與建置來源一致；原 6 筆公開通報回應摘要一致，5,238 筆歷史快照 SHA／筆數一致。
- 正式同源 API：TomTom／騎乘紀錄／Email 驗證／重設開關正常；未登入私人 profile／rides／account-security 均 401，不允許 Origin 寫入 403。後端設定、寄信工具、研究資料與本機 QA 頁均 404；沒有把秘密資料當作公開靜態檔案發布。
- 親自完成正式網域的既有 XW Google 登入並返回，讀取 CYGNUS X 原設定；騎乘紀錄位於儲存設定後，油耗留白 20px，Google-only 正確提示不需重設本站密碼。私人清單三趟可讀；既有資料不足報告顯示待校準、沒有分數與 AI 建議。未變更使用者密碼或機車設定。
- 正式搜尋「玉山銀行 北高雄」找到北高雄分行，手選公開道路起點並確認，得到最快 0.65 km／2.2 分、安全優先 0.63 km／2.7 分、平衡 0.63 km／2.7 分的三條不同候選；CO₂e 估算可讀，切換平衡後開始按鈕正確更新。601px 可視寬度無水平溢出。沒有將此次公共地標規劃當成實車導航或合法路網驗收。

後續版本紀錄提交只修改 Markdown，會觸發公開程式內容相同的正式部署；最新部署／CI 可從 [GitHub Actions](https://github.com/Apoke0524/accident-api/actions?query=branch%3Amain)核對。金鑰與 Cloudflare 配置沿用前輪，本次不改授權範圍或試行期限。
