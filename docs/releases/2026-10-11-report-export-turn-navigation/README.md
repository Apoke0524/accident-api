# 2026-10-11 騎乘報告與路口導航

分支：`codex/v2-report-export-turn-navigation`。基準：`main fb81f9e`，前版 Worker `263c0560-a206-4944-8d0a-b94638076857`。來源：`v2-report-export-turns-2026-10-11`。

本人騎乘報告新增中文 PDF 下載及確認後寄到已驗證 Email，包含摘要、平順度分數條、已保存 Gemini 建議與事件明細。沒有資料不評分，匯出不額外呼叫 AI。沿用 Production gmail.send 與台灣曆月 1500 次共用寄信嘗試，未新增權限或付費。

導航新增經查核的完整路口步驟、中文轉向與路名、可靠 GPS 進度及國語語音；語音共用危險提醒佇列，不同時播報，定位失效／偏航／結束立即取消。手機距離及轉向文字依使用者回饋加大、加粗，維持地圖視野，亮暗版分開配色。

驗證：前端 172／172；Worker 45／45；TypeScript、建置與秘密掃描。PDF 合成達標樣本五頁、不足樣本一頁皆已渲染檢查，瀏覽器實際下載的兩頁 PDF 可開啟。附件在原生 Worker runtime 測試可解碼為相同 PDF。手機亮暗版、步驟清單與寄送確認使用隔離資料驗證。

Linux CI 的原生測試因 Miniflare 未保持事件迴圈而提前取消；20 秒有界 watchdog 現在涵蓋請求及 dispose 清理，保留原生請求／附件／redirect 斷言，不跳過測試。修正後重新查核 CI 才發布。導航卡片依最新回饋拿掉側邊藍線，手機距離／轉向改為 26px／18px，保持粗體且比初版大。

沒有修改正式 DB／帳號／密碼或發送真實私人報告。真機 GPS、語音、道路合法性、背景與感測校準仍待實測。路口引導不提供可靠車道／兩段式左轉／臨時封路判定；Production 是 OAuth 發布狀態，Google 品牌與敏感範圍驗證尚未完成。

完整契約與限制見 [報告／導航說明](../../v2/report-export-turn-navigation.md)。回復可重新部署前版 Worker 並將正式前端回到基準提交，不需 DB migration。

發布證據：

- [PR #12](https://github.com/Apoke0524/accident-api/pull/12) 已合併；main 產品提交 `dc98a048437b1f9125b709cb5f1f85799551c351`。
- 分支 HEAD `ee0ca9a01bdd9c5829917262ec34a05552bf5064` 的 [push CI](https://github.com/Apoke0524/accident-api/actions/runs/38117041507) 與 [PR CI](https://github.com/Apoke0524/accident-api/actions/runs/38117044154) 均成功，包含 Java、前端、Worker、型別、建置及秘密掃描。
- Worker 版本 `833f8ae8-6a40-4f0f-9d9d-f83f43987f03` 已部署，`/health/ready` 回傳 `v2-report-export-turns-2026-10-11`。
- Vercel Production deployment `6991764908` 成功：[部署網址](https://accident-ooy6eib0h-apoke0524s-projects.vercel.app)，[正式站](https://accident-api.vercel.app)。正式站已有 PDF 與路口導航入口、26px／18px 字體且沒有藍色側線。
- 正式資料完整性檢查通過（5238 筆）；未登入的私人 PDF 回傳 401 及 no-store。寄信／驗證碼／密碼重設設定仍啟用，沒有修改寄件憑證。
- 本次 PDF 與附件完整流程使用隔離合成行程與 fake Gmail；沒有在正式環境寄出私人行程，真機 GPS／語音及正式個人 PDF 仍待使用者實測。
