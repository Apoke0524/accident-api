# 騎乘 PDF、Email 與路口導航

更新：2026-10-11。此輪沿用現有 Gmail Production 授權及 Cloudflare Secret，不新增權限、帳單或資料表。

## 私人報告

完成或中斷的本人行程可下載 PDF，或先確認後寄到自己的已驗證 Email。伺服器重新查核行程擁有權與收件 Email；不接受客戶端提供收件人、PDF、字型或網址。

PDF 依序呈現里程／時間／事件次數、平順度分數條、最多三項已保存的 Gemini 建議、事件位置示意與明細。數值與圖表取自分析結果；Gemini 只協助整理建議，不產生數值。試驗版已開放參考次數及分數，尚未完成實車校準；資料不足時顯示「尚未判定」，不填零、不評分、不呼叫 AI。未生成建議的行程仍能匯出基本報告，生成後重新匯出即可包含建議；下載或寄送不額外消耗 Gemini 額度。

報告使用台灣時間、簡短中文、白底 A4，包含事件時間及座標，原始資料保留時提供概略軌跡，不附完整 GPS 軌跡。原始資料十天到期後仍能匯出已保存的摘要與事件。下載及 Gmail 副本不會隨 App 刪除行程而自動刪除，使用者需自行管理。

### API 與額度

- `GET /api/rides/:id/pdf`：需登入且為本人；`application/pdf`、attachment、no-store，每個帳戶每分鐘最多 10 次。
- `POST /api/rides/:id/email`：需同源寫入及本人已驗證 Email；只接受 `{consent:true}`。成功代表 Gmail 接受寄送，並不保證收件。
- 每帳戶每小時最多 5 次，同一行程每 10 分鐘最多 1 次；來源 IP 每小時最多 10 次，另沿用行程寫入限流。失敗不自動重試，避免重複寄送。
- PDF 與驗證碼／驗證／重設信共用台灣曆月 1,500 次寄信嘗試，失敗仍計次；沒有 App 每日 50 次限制。Gmail 自身限制仍適用。
- MIME 附件由伺服器產生，固定 Gmail 端點且不跟隨重導向；不記錄郵件、token 或 provider response。只沿用 gmail.send，不讀信箱。

### 中文字型

官方 [Noto Sans TC](https://github.com/google/fonts/tree/main/ofl/notosanstc) OFL 字型在離線建置時固定為 400 字重並更名為 RideReportSans-Regular，編譯器為 `tools/v2/build-report-font.py`。授權與來源雜湊隨 `assets/report-fonts` 保留。後端透過 ASSETS 讀取固定字型與 BMP 字元對照，每份 PDF 只嵌入使用的字形；一般前端不下載此字型，也不需把行程送到外部 PDF 服務。超出 BMP 或字型未收錄字元以方框呈現。

## 路口導航

Valhalla 使用 motor_scooter、避免高速公路，要求 OSRM instructions。後端只傳經查核的 maneuver type／modifier／路名／geometry_index／距離／時間／圓環出口，拒絕超量、非單調步驟、錯誤座標、負值及 HTML；不直接輸出上游 narrative。[路由 API](https://valhalla.github.io/valhalla/api/route/api-reference/)

前端以固定中文規則呈現左／右／斜轉、迴轉、匯入、分岔、匝道、圓環出口與抵達；未知類型顯示一般道路提示，沒有步驟時明示不可提供路口導航。步驟清單可完整回看。手機使用精簡浮動卡片，26px 距離及 18px 粗體轉向文字，保留主要地圖；320px 小螢幕略縮字。依使用者回饋移除側邊藍線，字體比初版大但不過度搶占畫面。

GPS 須五秒內、精度 35m 以內；停車、未知速度不播報轉向。沿所選路徑以有限前進範圍匹配，避免自交或迴圈跳至未經過路段／終點。提供預告與路口兩階段，排除重複、過期提示；訊號不穩、偏航或重新規劃時取消語音。既有偏航重規劃保留三筆連續偏離與 30 秒間隔，亦處理無法銜接當前路段的定位跳躍。

路口國語語音使用瀏覽器 SpeechSynthesis，與既有危險提醒共用佇列；危險提醒優先且可中斷轉向語音。導航結束、改起點或登出立即取消。語音被裝置阻擋時可重新啟用，視覺提示繼續保留。

這是路徑步驟引導，不是車道級導航；沒有可靠的車道、兩段式左轉、臨時封路或方向判斷資料，不推測這些指示。道路合法性與真機 GPS／TTS、背景中斷仍需實測。已開放試驗分析與參考分數供實測，沒有宣稱實車校準與準確率已通過驗收。

## 驗證

隔離 PGlite、fake Gmail／Gemini 測試涵蓋 owner 隔離、未驗證拒絕、嚴格 consent、並發防重、1500 共用月額度、故障不重試、MIME 附件可還原、原生 Worker PDF／寄送與 redirects 防護。中文 PDF 已抽字、渲染逐頁檢查，資料達標樣本及不足樣本均使用合成資料。真實公開高雄路線只用來檢查 provider steps；沒有把私人 GPS 或 credentials 寫入測試文件。

這輪沒有寄出真實私人報告。既有 Production 自寄測試證明寄件授權可用；附件路徑使用原生 Worker 與 mock Gmail 驗證。最終實機騎乘和收件仍需使用者確認。
