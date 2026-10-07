# 2026-10-06：Cloudflare／Neon 串接交付版

功能提交：4e0b20a；Cloudflare 部署版本：e410d0cd-69a0-45f2-b3d4-69af7694f08c。
分支：fix/urgent-runtime-errors。[PR #1](https://github.com/Apoke0524/accident-api/pull/1)；尚未合併 main。
這份 README 保留本次交付狀態，後續功能改版另建版本目錄，不覆寫這份版本紀錄。

## 本版包含什麼

- [階段 1](../stage-1/README.md)：照片壓縮、5,238 筆歷史靜態供應與 Workers API。
- [階段 2](../stage-2/README.md)：KV 二進位圖片、請求去重與四張舊图可回復移轉。
- [階段 3 原型](../stage-3/README.md)：向量底圖、標記、彙整規則與 GPS 狀態；視覺、門檻和實機尚未驗收。
- Neon 加密 Secret 串接完成，分支前端使用新 API，允許精確的 Vercel 分支來源。沒有提交憑證或私人照片備份。

## 驗證與部署

Java 15＋前端 20＋Worker 6 項測試及 [功能版 CI](https://github.com/Apoke0524/accident-api/actions/runs/37484673783) 通過。
公開雲端預覽已操作通報新增、含照片上傳、重新載入、讀取、重試與清理；原有 8 筆通報、4 張原圖與4份備份保留，四張 KV 圖片雜湊、方向／尺寸通過。

[Cloudflare 公開預覽](https://accident-api-pilot.xuanweilin805.workers.dev/) 是本次實際操作驗證位置。
Vercel 分支部署成功但需要登入；正式站未更新，因為未合併／發布 main。

## 尚未完成

歷史資料正式來源、期間／日期、事件 ID 與更新頻率；地圖細緻度與騎乘標記辨識度；共同確認警示門檻；Android／iPhone、實車／背景 GPS、新版受控閒置測試、跨週巡檢與全面退回舊 Java 的新圖相容。

單次通報列表約 0.75 秒不是冷啟動保證。舊 Java 不能直接讀新 KV 圖，不能僅改 API URL 宣稱完全回復。

## 下一步

先補歷史資料品質與更新規則，再共同討論地圖和標記。文件同步不改本版產品行為，也不觸發合併 main。

[完整進度](../../分步改版方案與進度表.md)
