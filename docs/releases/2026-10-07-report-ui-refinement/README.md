# 通報介面、簡潔底圖與跨類型群聚修正

日期：2026-10-07（Asia/Taipei）；起點 b3cac38，功能提交 7bd2872。
分支：fix/urgent-runtime-errors；[草稿 PR #1](https://github.com/Apoke0524/accident-api/pull/1)。

## 使用者回饋與改動

- 紅色交通錐不合適：改為圓形訊息標記，保持紅／藍高對比。
- 不需要浮出總筆數：正常載入後隱藏提示，保留載入／故障狀態；詳細資料說明仍可展開。
- 通報入口應在左上：移回左上，與搜尋列並列；修正手機舊 width:90% 樣式導致的溢出。
- 通報表單：分成確認位置、現場狀況、補充資訊，定位方式並列、底部操作列常駐。類型與通行情況先顯示「請選擇」，避免預設嚴重車禍／全線封閉。取消重設、失敗保留輸入、照片壓縮與重試契約保留；新舊通報共用詳情卡。
- 底圖：OpenFreeMap Positron、中文／當地地名優先，減少雙語標籤；保留 OSM 基本底圖備援及原定位／搜尋功能。
- 跨類型重疊：歷史與通報改用共享視覺群聚；混合標記分成藍色紀錄與紅色通報，兩種筆數不相加。替換歷史顯示保留通報，重載或解除通報保留歷史。延續無慢移與新增後展開詳情。

## 驗證與部署

| 驗證 | 結果 |
|---|---|
| 前端 | 29 項通過；新增群聚測試驗證兩種載入順序、篩選／重載／刪除互不清掉另一類，以及混合計數不相加 |
| Worker／資料 | 型別、6 項隔離 PostgreSQL 測試、build、現行快照品質稽核通過；CI 另跑 Java 15 項，共 50 項 |
| 本機瀏覽器 | 表單分段、地址／其他類型、取消重設、選點完成、失敗保留輸入；群聚展開、全部／重點切換、既有通報詳情及基本底圖備援 |
| 手機尺寸 | 390×844：左上通報 x=12–88，搜尋 x=96–378，狀態 x=12–278；正常總筆數不可見，標記 transition=0s。未替代實機 |
| 雲端照片 | 自有測試 69：新增立即顯示與重載 KV 照片均 1600×1067 JPEG；描述含 script 僅顯示文字，無 script 節點 |
| 群聚新增／解除 | 自有測試 70：與 69 相差約一公尺，在全部歷史圖層內新增即展開詳情；介面解除後歷史仍在；不是精確同座標的本輪測試 |
| 雲端 API | readiness、CRUD、同請求同 ID、變更 payload 回 409、非允許來源回 403 通過；readiness 1.30 秒／列表 0.73 秒為單次觀察 |
| 清理 | 69、70 與 API 測試均清除；原 8 筆通報保留，刪除測試照片 API 回 404。四張原圖與備份未修改 |
| 安全 | 程式提交前掃描沒有真實憑證；DATABASE_URL 仍僅在 Worker Secret，沒有新權限或 DB 移轉 |

[Cloudflare 公開預覽](https://accident-api-pilot.xuanweilin805.workers.dev/)：SOURCE_VERSION 7bd2872，部署 ef5d0827-bfbf-4047-abcf-b1d73c89f05d。
遠端結果見 [PR 檢查](https://github.com/Apoke0524/accident-api/pull/1/checks)；Vercel 分支預覽有登入保護，正式站 main 尚未合併。

## 保留範圍與回復

現行歷史仍為 5,238 筆快照 20261006-79c083e50a0f；官方候選尚未切換。50 m／至少 5 筆／27 重點及 GPS／冷卻規則不變，等待共同確認。手機實車、背景／鎖屏、弱網與受控冷啟動仍待驗收。

簡潔底圖少了部分 POI；高雄大學、商家等地標的需求及視覺效果需共同確認，不能把換樣式稱為資料精度改善。群聚減少重疊，展開時用連線表示原位置；沒有保證所有縮放層級完全無遮擋。日間／夜間延後。

回復本輪可 git revert 7bd2872 後重新 build／部署，並同步最新進度文件；不改外部資料，不需要還原整個 DB。繼續用原分支、保留共享歷史，沒有 force push。

底圖樣式依 [OpenFreeMap 官方樣式說明](https://github.com/hyperknot/openfreemap-styles/blob/main/README.md)；標記使用 [Leaflet.markercluster 公開 API](https://github.com/Leaflet/Leaflet.markercluster)，中文標籤使用 [MapLibre layout API](https://maplibre.org/maplibre-gl-js/docs/API/classes/Map/#setlayoutproperty)。

[完整進度](../../分步改版方案與進度表.md) · [前版紀錄](../2026-10-07-history-quality-map/README.md)
