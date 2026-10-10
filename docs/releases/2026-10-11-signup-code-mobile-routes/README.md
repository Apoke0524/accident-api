# 註冊驗證碼與手機選路更新

使用者授權完成驗證後直接推送、合併 main、發布 Vercel。來源分支 `codex/signup-code-mobile-routes`，基準 main `d66a7b5`；後端來源 `v2-signup-code-mobile-routes-2026-10-11`。

## 更新內容

- Email 新註冊先寄 6 位驗證碼，原畫面驗證成功才建立帳號／登入；碼 10 分鐘有效、最多 5 次嘗試、重送後舊碼失效。寄件故障不建立帳號，不接受客戶端偽造驗證。既有帳號與 Google 登入保留。
- 註冊與重設密碼改為 8–128 字元，原密碼雜湊強度與重設後撤銷登入保持原設定。
- 手機底部橫排最快／安全優先／平衡卡片，數量以 `A1:7`、`A2:52`、`通報:0` 呈現；約四分之一畫面高度，完整資料可展開「詳情」。同一路徑仍合併，不製造第三條候選；桌面版型保持原樣。
- 切換卡片同步更新選中路線與開始導航按鈕；地圖視野避開面板。Leaflet 來源標示限制在地圖堆疊範圍，彈窗保持最上層。
- 個人檔案移除 Google 驗證提示，密碼帳號 Email 狀態靠左、重設密碼靠右。

## 驗證

隔離資料庫與 mock Gmail 驗證寄碼時無帳號／Session、驗證後 Email 已驗證、送信失敗不建帳、錯誤碼／Email、過期、重放、重送、併發提交與嘗試上限。沒有更改真實使用者密碼。手機 320px／390px 亮暗版檢查數量列不溢出，390×844 面板 210px；親自切換三種候選，地圖線條與開始按鈕同步變化。既有路線與帳號測試保持執行。

本機前端 **163 項**、Worker **40 項**、TypeScript、建置、秘密掃描與歷史快照檢查通過。本機 Java 未安裝 Maven，Java 15 項以 GitHub CI 為正式驗證；遠端 CI 通過後才合併發布，部署結果以 GitHub Actions、Vercel Ready 與正式站資產核對為準。

## 限制與回復

Gmail 沿用既有 Testing 授權，寄信試行至台灣時間 **2026-10-17 20:00**、全專案每日最多 50 次寄信嘗試。到期會停止新 Email 註冊與寄信，既有登入不受影響；長期寄信發布與網域設定仍待完成。金鑰僅留 Cloudflare Secret。本輪不新增資料遷移、不修改真實帳號設定、通報或行程；真機校準、合法路網與 AI 評分門檻保持原狀。

若須回復，前端與共用 Worker 必須一併核對相容性；舊前端無驗證碼，不可單獨回復並宣稱註冊可用。可以保留登入並暫停新註冊，避免繞過 Email 驗證。回復使用版本部署或 git revert，不整庫還原或刪除使用者資料。

## 正式發布結果

- [PR #8](https://github.com/Apoke0524/accident-api/pull/8)已合併 main `0b09b0cbfaab2d7b083c8805a39d59612486b65e`，來源 `6fe683c`。來源 push／PR 與 [main CI](https://github.com/Apoke0524/accident-api/actions/runs/38071153023)全部成功，包含 Java、163 項前端、40 項 Worker、TypeScript、建置、秘密掃描及歷史稽核。
- Vercel Production 部署 `6984200362`（GitHub deployment ID）狀態 success，來源 main／`0b09b0c`，正式網域 https://accident-api.vercel.app/ 已供應本輪內容；37 個公開檔案逐一與建置一致。Cloudflare 版本 `75e1eecc-e845-4d7f-99e8-39f93c41f4ab`，來源 `v2-signup-code-mobile-routes-2026-10-11`。
- 正式同源 API 啟用 signupCode，直接以 `emailVerified:true` 但不附驗證碼的新註冊拒絕 400；私人端點 401、非法 Origin 403、非公開原始碼／設定／工具 404。原 6 筆通報指紋與 5,238 筆歷史資料保持一致。
- 親自讀取既有 Google 帳號設定，CYGNUS X／車齡 2 保持原值，Google-only 安全列隱藏，沒有寫入帳號設定。正式 TomTom 找到北高雄分行，以公開道路手選起點成功規劃；手機 390×844 無水平溢出，面板 210px，最快／安全優先卡片可切換，A1／A2／通報皆有冒號。同一路徑的安全優先／平衡保留合併。沒有開始或保存真實行程；新帳號完整驗證流程仍以隔離資料庫與 mock 寄信驗收，實際 Gmail 寄件授權沿用前輪已確認的自寄測試。

後續僅補入此發布紀錄的 Markdown 提交，會觸發公開程式內容相同的部署；GitHub Actions 與正式資產核對仍是最終依據。
