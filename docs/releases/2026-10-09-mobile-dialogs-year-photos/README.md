# 手機浮動視窗、亮暗配色與年款圖片

分支：`codex/floating-dialogs-motorcycle-years`。起點：main `273f786`。同版修正，無 AI、無 V2；使用者已確認合併，PR #6 與 Vercel 正式發布完成。

## 正式發布結果

- [PR #6](https://github.com/Apoke0524/accident-api/pull/6)合併 main `3c57a8fabe1ef267b20181e75f01579e369db9a1`；[main CI](https://github.com/Apoke0524/accident-api/actions/runs/37889641084/job/113687411476)全120項、型別／建置／歷史稽核／金鑰掃描通過。
- Vercel正式部署`GKNmXMgBbQ8J2KTWHMnrsarqGnuJ`成功，[正式站](https://accident-api.vercel.app/)26個更新檔案與main一致；原6筆通報／4張照片雜湊、5238筆歷史快照、Google設定、私人端點與Secret／QA頁防護核對通過。
- 正式390×660手機實際操作：帳號彈窗四邊間距16／24px，車款確認視窗四邊留白，捲軸樣式none，VJR2017／2022照片均載入；車齡8年預選2017型錄款。既有Google session進地圖正常；取消測試選項，沒有確認寫入正式帳號或通報資料。真實GPS／語音／實機強制深色仍依下方限制待現場驗收。
- Cloudflare沿用已驗證`7d2f9ae9-01bc-40a0-bcdd-86488c0f559b`（來源`bf9b85c`）；本輪沒有API、DB migration或Secret變更。下方待驗收文字保留當時歷程，以本節發布結果為準。後續文件提交會觸發內容相同的正式部署。

手機帳號與車款確認視窗四周留白，顯示模糊地圖；亮／暗配色分別處理表單、搜尋、帳號、按鈕與地圖詳情。原圖若有透明背景會直接呈現；含白底的照片置於圓角展示區，不修改車身。說明縮短為「外觀參考，請核對車身」，窄手機平衡換行。

## 車款資料

| 品牌 | 新接入車系 | 參考年款 |
|---|---|---|
| KYMCO | Racing S 125、VJR 125、GP 125、MANY 125、LIKE 125、名流125、金牌125、MANY 110 | 2017–2022型錄款及有核對的現行／2024／2026改款 |
| SYM | DRGBT、JET S／SR、JET SL、JET SL+158、Fiddle125／LT／DX、全新迪爵、迪爵、Z1 attila | 2015–2022舊款及2024–2026改款 |

共新增18組、35年款選項、20張舊款照片。主選單62款；包含既有Yamaha共21組、48年款選項。圖片由Luna研究，主代理複核車系對照、年份、左前角度與SHA；KYMCO官方JP2原圖只轉PNG，保留原始透明度，SYM舊照以Yahoo車款頁核對。未宣稱圖片有開源授權，來源留在[年款複核表](../../motorcycle-year-reference.json)。欠缺照片的JET SL2021等保留待補，不以現行款冒充。

上市年份與型錄版本年分開：有官方上市證據才填since；其餘referenceYear只用於預選，儲存前仍由本人核對。已確認車款優先保留，取消不寫入，早期選項不套用勁戰的「第1–5代」分組。Woo100與Woo115分開，沒有混配。

[排氣量規格表](../../../data/motorcycle-specifications.json)包含110筆，104筆有數值；按品牌及確認年款識別，附官方來源。勁戰1–5代欠世代專屬規格與VJR2022矛盾數字保留null，不猜測。資料是靜態參照，尚未計算油耗或碳排；不能僅依排氣量推算每公里排放。

## 驗證與發布狀態

- 本機前端90項、Worker15項、TypeScript與build通過，歷史5238筆快照稽核通過。
- 隔離PostgreSQL／合成帳號實際驗證光陽儲存與回讀、三陽車齡预選、取消保留草稿；沒有修改正式帳號或真實通報。
- 390×660亮／暗及320×568窄手機驗證：四邊有間距、確認按鈕可操作；說明分行均衡，圖片載入正常。隱藏捲軸後仍可觸控、滾輪與鍵盤捲動；窄手機實際滑到圖片清單底端（scrollTop 55）。亮／暗QA輔助頁只在被忽略的本機public-preview，不發布。
- 無DB migration／Secret變更；research工作目錄忽略，不提交原始私人研究路徑與測試紀錄。正式站仍保持前輪，待使用者確認本輪預覽。
- 功能提交`b949841`與捲軸修正`bf9b85c`已推送，草稿[PR #6](https://github.com/Apoke0524/accident-api/pull/6)等待使用者確認合併。`bf9b85c`的[GitHub CI](https://github.com/Apoke0524/accident-api/actions/runs/37888636828/job/113684276518)全120項及建置成功；Vercel分支預覽成功，尚未發布正式站。
- [Cloudflare公開預覽](https://accident-api-pilot.xuanweilin805.workers.dev/)版本`7d2f9ae9-01bc-40a0-bcdd-86488c0f559b`，來源`bf9b85c`；唯讀核對26個更新公開檔、原6筆通報／4張照片、5238歷史紀錄、Google登入設定及私人端點防護通過。Secret與本機QA頁均無法公開讀取；本輪2個提交／254個唯一Git blob金鑰掃描零發現。
- 真實Safari／Android強制深色及GPS／語音播放需要使用者實機確認；桌面瀏覽器測試不能代替實車測試。

回復使用git revert或部署上一個已驗證靜態版本；不要刪除profile或通報資料。
