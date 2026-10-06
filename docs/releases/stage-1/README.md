# 階段 1：照片壓縮、歷史靜態供應與通報 API

紀錄日期：2026-10-06（Asia/Taipei）
起點：ecd21cd。主要提交：73bd8a8 → 11b4e02 → c1be1f4；雲端串接與分支切換於 4e0b20a 完成。
狀態：已實作並驗證；歷史資料期間／更新規則、實機及受控閒置對照待補。

## 步驟 1：照片壓縮

JPEG／PNG／WebP 在瀏覽器修正方向、縮至最長邊 1600 px，目標不超過 512 KiB。保留舊 Base64 上傳方式；無照片亦可送出。新選圖不接受 HEIC，舊圖轉換另見階段 2。

本機手機照片樣本與雲端不含個資的測試圖片已驗證方向、尺寸、上傳與重新載入；Android／iPhone 實機拍攝及道路細節可辨識度尚待驗收。

## 步驟 2：歷史事故靜態供應

- 版本：20261006-79c083e50a0f，5,238 筆。
- SHA-256：79c083e50a0f62e317955fce33fdd691a2d5cdca70e879aaecf41ef18c70639f。
- [manifest](../../../data/manifest.json) 與快照分開；載入核對版本、筆數、內容雜湊。
- 歷史與通報獨立載入，通報 API 故障時歷史地圖仍可用。
- 原 API 沒有事故日期／事件 ID，period:null。快照擷取日不是事故發生日，筆數不是獨立事故數或風險機率。

靜態供應管線已完成。2026-10-07 以 e0f1d7d 補齊 [品質與更新規則](../../history-data-policy.md)、現行稽核及官方 2025 候選；18 筆座標隔離、一組識別碰撞待核對，尚未替換現行資料。最新驗證見 [版本 README](../2026-10-07-history-quality-map/README.md)。

## 步驟 3：通報 API

Cloudflare Worker／TypeScript 已直接連 Neon，分支前端預設使用新 API。CRUD、400／404／503、精確 CORS、請求去重與衝突已驗證；保留舊 JSON／Base64 契約，圖片整合見階段 2。

[公開預覽](https://accident-api-pilot.xuanweilin805.workers.dev/) 的原有 8 筆通報保留；自有測試已清除。單次 readiness 約 1.78 秒、列表約 0.75 秒；Neon 仍可能冷啟動，尚未重做閒置超過 15 分鐘的受控比較。

## 驗證、部署與回復

功能版共 41 項測試及 [GitHub CI](https://github.com/Apoke0524/accident-api/actions/runs/37484673783) 通過。Vercel 分支部署成功但需要登入；main 正式站未更新。

歷史來源可切回舊 API，但須同時使用仍提供 /api/accidents 的舊服務。全面切回 Java／Render 前，須處理新 KV 照片讀取相容性；不能只切 URL。

DATABASE_URL 只存加密 Secret，不寫入本文件／Git。部署、圖片與資料回復不由 git revert 自動完成。

[完整進度](../../分步改版方案與進度表.md) · [階段 2](../stage-2/README.md)
