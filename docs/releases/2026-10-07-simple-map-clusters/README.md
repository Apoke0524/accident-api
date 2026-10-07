# 單色圓形群聚

起點 f70c62d；功能 ec6850f；工作分支 fix/urgent-runtime-errors。

## 2026-10-07：單色圓形群聚（ec6850f）

- 按使用者回饋，移除群聚的紅／藍分格、分類角標與不同分類底色。所有群聚固定為深藍灰色 48 px 圓圈，只顯示一個合計數字；個別標記維持紅色通報、橘色含 A1、藍色 A2，未知分類仍不誤標為 A2。
- 合計為「歷史原始紀錄筆數＋民眾通報筆數」，稱資料項目，不是已去重事故數、死亡數或人數。滑鼠提示與可及性描述保留歷史／A1／A2／未知／通報明細；點擊仍放大或展開個別標記，手機可繼續點開詳情。
- 本機前端 43＋Worker 6 項測試、型別、build、歷史品質稽核通過；CI 一併執行 Java 15（共 64），最終結果見 PR 檢查。驗證不同組成的群聚同樣式／尺寸、混合總數、分類明細、篩選與重載互不清除。
- 本機瀏覽器實際驗證「歷史 8＋通報 1＝9」，展開後配色仍正確；390×844 全部資料顯示 3,828 區域、群聚可點擊展開，頁寬 390 無橫向溢出。公開預覽 815×851 驗證合計群聚與展開；沒有授予 GPS 權限或寫入／刪除真實通報。
- Cloudflare source ec6850f，部署 ID b5bb237a-0ebc-4528-a906-8a8def23a001；/health、/health/ready、/api/reports 均 200，Neon reachable，列表 6 筆。本輪只讀雲端資料，資料庫 schema、照片與既有 Secret 不變。
- 這次群聚故意不以顏色表示 A1；放大／展開後才能辨識分類。整體視覺、騎乘可辨識度及門檻仍待共同驗收。登入系統仍是下一個開發項目，本輪沒有提前實作。

版本紀錄：[單色圓形群聚 README](https://github.com/Apoke0524/accident-api/blob/fix/urgent-runtime-errors/docs/releases/2026-10-07-simple-map-clusters/README.md)。回復可 revert ec6850f 後 build／重新部署，無外部資料移轉。

main 尚未合併，正式 Vercel 不隨分支推送更新；分支預覽需要 Vercel 登入。先前事故分類與定位卡紀錄保留於 [前輪 README](../2026-10-07-accident-severity-ui/README.md)。
