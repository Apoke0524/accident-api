# Gemini 免費試用容量

核對日期：2026-10-10。XW 的 `accident-api-gemini-trial` 專案未連結帳單；金鑰只存 Cloudflare Secret。以下為試用估算，並非免費容量承諾。

## 目前與校準後

目前可保存私人行程與基本報告。真機校準尚未完成，`calibrated:false` 表示尚未完成正式校準；2026-10-11 已以 `experimental:true` 開放有效觀測區間的參考結果與 AI 建議，必須標示試驗觀測。下面的生成容量指完成校準、資料品質足夠且使用者同意後的可能用量；現在不能把它當成可產生 2,000 份正式 AI 報告。

## 實際專案額度與 App 保護值

AI Studio 選中上述專案時，`gemini-3.1-flash-lite` Free Tier 顯示：

| 限制 | 當日值 |
|---|---:|
| 每分鐘請求 RPM | 15 |
| 每分鐘輸入 tokens TPM | 250,000 |
| 每日請求 RPD | 500 |

若 30 天每天都使用每日上限，理論上約 15,000 次請求；這不是 Google 提供的固定月額度，也不保證全部成功。限額與模型可用性會變更，請以 [AI Studio Rate Limit](https://aistudio.google.com/usage?tab=rate-limit) 的專案值為準。[官方速率說明](https://ai.google.dev/gemini-api/docs/rate-limits)。

App 採更保守的共用限制：每帳號 10 次／UTC 日、全專案 100 次／UTC 日、2,000 次／UTC 月。失敗／重試通常也占嘗試次數；供應商以 HTTP 400 拒絕、未生成內容時，會補回該次已預留的額度。成功份數通常少於或等於 2,000；單帳號在 30 天最多 300 次計入額度的嘗試。成功報告再次查看使用資料庫快取，不再呼叫 Gemini。沒有自動付費或額度耗盡後切換模型。

## 正式站連線設定

2026-10-12 的實際行程排查確認：Gemini 曾以 HTTP 400 拒絕 Cloudflare 預設執行位置的請求，原因為連線區域不支援。Worker 的 `placement.region` 現設定為 `gcp:us-east4`；此設定影響整個 API 的執行位置，部署時需一併驗證登入、搜尋與路由。配置方式見 [Cloudflare Placement](https://developers.cloudflare.com/workers/configuration/placement/)。

生成請求最多等待 45 秒，前端等待 60 秒。診斷只記錄固定錯誤分類和 HTTP 狀態，不記錄供應商原始回應、提示內容、行程位置或金鑰。部署驗收須包含已同意的真實行程生成及已保存報告重開，不能只以模擬供應商測試認定正式串接成功。

## 實測單次用量

以合成匿名摘要（10 分鐘、約 5 公里、固定分數 90、急煞 2 次、轉向事件 1 次）呼叫實際模型成功，沒有傳送真實軌跡、姓名或 Email。一次樣本測得：

| 指標 | 用量 |
|---|---:|
| 輸入 tokens | 191 |
| 輸出 tokens | 94 |
| 合計 tokens | 285 |
| Gemini 請求 JSON | 1,190 bytes |
| Gemini 回應 JSON | 1,051 bytes |

按同樣短回應估算，2,000 次約 382,000 輸入＋188,000 輸出 tokens，Gemini 交換內容約 **4.5 MB／月**。這是一份樣本的線性推估；回應長度、失敗與重試會變動。上限 512 輸出 tokens 並非每次實際用量。

這 4.5 MB **只算 Worker 與 Gemini 的 JSON 內容**，不含 TLS／HTTP 開銷、App 報告下載、地圖圖磚、照片、GPS／IMU 上傳與 Neon 傳輸。不能用它代表全 App 手機流量。騎乘原始資料的免費儲存容量可能更早遇到限制：25Hz 動作與 1Hz GPS 的一小時行程約 90,000／3,600 個樣本，須以真機量測每日騎乘時數、10 天保留量；目前未完成容量驗收。

## 品質與後續方案

輕量模型仍可能產生錯誤內容。分數與事件先由程式計算；Gemini 僅撰寫建議，回應限定 JSON 與已觀測類別，並拒絕常見不存在的急煞／轉向、超速／違規／事故機率等主張。這些規則不能消除所有語意錯誤，介面明示 AI 建議僅供騎乘後參考。[Google 安全與事實性指引](https://ai.google.dev/gemini-api/docs/safety-guidance)。

免費輸入／輸出可能用於改善 Google 產品，報告按鈕需先確認匿名摘要用途。[資料使用條款](https://ai.google.dev/gemini-api/terms)。多人正式運行前須比較實際品質、配額、付費 API 預算、其他模型／供應商與資料處理條件；Google AI Pro／學生訂閱不抵扣本 App API 用量。
