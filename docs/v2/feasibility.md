# V2 第 1 階段：技術與資料驗證

日期：2026-10-09。狀態：部分完成，尚未通過整階段驗收。以下原型是本機研究工具，未接入正式網站。

## 路由候選與實測

採 Valhalla 公開 demo 的 `motor_scooter` 做候選驗證，尚未選為正式供應服務。只傳三組公開地標附近座標，不傳騎士軌跡、登入或金鑰；每輪 6 次查詢順序執行且間隔至少 1.1 秒。輸出見 [route-probe-results.json](route-probe-results.json)，包含取得時間、公開地標與各候選的完整折線、參數與限制，可離線重算暴露；路網更新仍可能改變重新查詢的結果。

測試使用 `top_speed:80`、`use_highways:0`、`alternates:2`，這是研究設定，不是台灣白牌法規設定；`use_highways:0` 只是偏好避開，不能作為完全排除禁行道路的保證。

| 起終點 | 不同路線數 | 最快（分） | 候選最低暴露（分） | 平衡（分） | 結果 |
|---|---:|---:|---:|---:|---|
| 高雄大學周邊 → 楠梓車站周邊 | 3 | 17.06 | 17.06 | 17.06 | 避讓查詢未提供新幾何；三種策略選到同一條，不能假裝三條不同路線 |
| 左營車站周邊 → 高雄車站周邊 | 3 | 21.19 | 21.19 | 21.19 | 同上，避讓效果未成立 |
| 高雄車站周邊 → 澄清湖周邊 | 4 | 16.89 | 20.28 | 17.97 | 候選最低暴露符合 1.5 倍上限；最快 A1:7／A2:52，最低暴露 A1:1／A2:30，平衡 A1:4／A2:36 |

數字均是原始資料筆數，不是獨立事故數。候選最低暴露只代表已取得候選中的相對比較，不是全路網最安全；ETA 亦非實測交通時間。尚未查核白牌禁行、路口轉向及通報避讓。

`route-exposure.cjs` 以 30 m 折線接近判定、A1:8／A2:1／通報:8 為**可配置、未校準**實驗值。這只是候選結果排序，權重沒有放進路由引擎的路段成本。`exclude_locations` 是最近道路的避開請求，不等同任意動態軟成本。HTTP 成功另記錄為 `avoidRequestSucceeded`，真正增加路線另記 `avoidAddedDistinctGeometry`；完全相同的折線去重，避免多算候選。

歷史等座標資料不直接去重；缺事件 ID 無法確認是同事故。有效通報依 ID 去重，座標衝突排除。單一資料點即使碰到多個相鄰折線段也只算一次。半徑法不能區分平行路、高架、對向車道；後續需要風險點對應可通行道路，才能進入正式路線功能。

本次本機 Node 幾何計算區間約 13–35 ms（只含避讓候選檢查及排序，不含全部查詢）；這不是 Worker CPU 測量。Cloudflare Free 的 CPU 限制需另驗證，考慮空間索引、候選上限與快取。Workers 可做 API 協調；原生路由引擎與路網圖的託管／自架成本尚未證明可長期免費。

候選比較：Valhalla 有機車相關成本模型可實測；GraphHopper 區域 priority 可評估，但台灣機車 profile／託管額度未查核；Google TWO_WHEELER 的區域與計費仍待確認，本輪沒有啟用其 API。公開 demo 適合概念驗證，未保證正式容量或 SLA。

## 油耗資料

已下載能源署資料索引與其指向的油耗 PDF，視覺核對實際測試值／測試代碼。例子見 [fuel-candidates.json](fuel-candidates.json)，每筆保留來源 URL、PDF 雜湊、頁次、代碼及 km/L。

同名 Cygnus X 的 GQR125AB 與 GQR125CB 測試值不同；帳號只有外觀年款與推測車齡，不能自動把任一測試代碼當成精確對照。因此這份候選表**不提供正式帳號油耗**，全車款對照仍待核實。CO₂e 實作留在第 3 階段；排氣量不是油耗，也不代替實際油耗或燃料種類。

## 手機感測驗證工具

`sensor-quality.js` 檢查 linear acceleration、rotation rate 是否為有限值，保留有效零值，拒絕僅重力數值；檢查 GPS 精度／新鮮度、樣本頻率、初段／中間／尾段缺口及背景中斷。暫定 30 秒、20 Hz、有效比例 80%、動作缺口 500 ms、GPS 缺口 3 秒／精度 50 m，均不代表安全評分標準。

`sensor-probe.html` 由使用者點擊啟動授權，只在頁面記憶體彙整品質；下載不含座標、原始加速度或帳號，不呼叫 API 或 AI。無感測、拒絕、背景中斷時不產生分數。所有摘要固定 `scoreReady:false`、`score:null`；品質合格也只代表可用於下一步校準。

桌面瀏覽器實測啟動／停止：只有 1 筆動作事件、0 筆有效動作、0 筆 GPS；明確判定不足，分數空白。沒有模擬成真機通過。手機仍須可信 HTTPS 或 localhost；手機連電腦一般 LAN HTTP 不符合安全環境，本輪不為測試公開部署。

真機驗收矩陣（尚未執行）：

| 條件 | 檢查 |
|---|---|
| iOS Safari／Android Chrome 前景 30 秒 | 使用者手勢授權、頻率、有效欄位、GPS 精度／時間戳 |
| 拒絕定位／動作權限 | 導航與資料不足提示不崩潰，不假評分 |
| 切換 App、鎖屏後返回 | 標記中斷，缺口不能當連續騎乘 |
| 不同手機架角度／手機方向 | 避免拿未校準手機座標軸當車身加速度／傾角 |
| 實際騎乘及電量觀察 | 事件對照、誤報／漏報與耗電；避免操作手機進行危險測試 |

瀏覽器背景事件可靠性不能由桌面或單元測試證明。若真機前景即可穩定、背景不行，提出「保持前景」或原生感測方案取捨；先給測試證據，不預設已決定。

## 重現

```sh
node --test tests/v2-route-exposure.test.cjs tests/v2-sensor-quality.test.cjs
node tools/v2/valhalla-probe.cjs work/v2/valhalla-kaohsiung.json
node tools/v2/serve-probe.cjs 8791
```

路由重跑依外部服務／路網版本可能變動，服務失敗會回傳非零退出狀態；單元測試不連網。感測工具只提供 `/` 與兩支 JS，其他路徑／方法回 404；不公開 repository 或私人檔案。

## 來源與下一步

- [Valhalla route API](https://valhalla.github.io/valhalla/api/route/api-reference/) 與 [官方 demo 公平使用說明](https://github.com/valhalla/valhalla/blob/master/README.md)：機車成本、候選與避開位置；驗證不代表正式服務授權／容量承諾。
- [GraphHopper custom model](https://github.com/graphhopper/graphhopper/blob/master/docs/core/custom-models.md)：道路 priority／區域条件候選。
- [Google 兩輪路線](https://developers.google.com/maps/documentation/routes/route_two_wheel)：Beta 及區域適用性仍待確認。
- [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/)：Free CPU 等限制需納入部署方案；未作正式 Worker 測量。
- [W3C Device Orientation and Motion](https://www.w3.org/TR/orientation-event/)：安全環境、權限及可見頁面條件。
- [油耗指南資料集](https://data.gov.tw/dataset/11163)、[索引](https://www.moeaea.gov.tw/ECW/populace/opendata/wHandOpenData_File.ashx?set_id=331)、[PDF](https://www.moeaea.gov.tw/ECW/populace/opendata/wHandOpenData_File.ashx?set_id=26)：以測試代碼核對，不直接用外觀照片辨識油耗。

尚缺：高雄道路逐段查核／合法性、正式路由供應與免費容量、風險路段對應、有效通報實測、車型與油耗精確對照、iOS／Android 真機與手機架校準。第 1 階段保持進行中，第 2 階段未開始。
