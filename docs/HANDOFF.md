# Dots & Boxes Brilliant Master (`dots-and-boxes-brilliant`) — Handoff

- **目前版本**：`v001`
- **發布狀態**：**本機已乾淨提交，待 GH 發布員單線建倉、推送、啟用 Pages 並投遞 `directory-queue`**（依新 App 首發 GH 單線解耦規範，本對話不執行 `gh repo create`）。
- **硬防線驗收結果**：
  - `node tools/offline.mjs`：PASS
  - `node --test tools/verify.mjs tests/dots-and-boxes-brilliant.test.mjs`：**24 / 24 PASS**（含零母版 slug 殘留檢查、6 組妙手擺局、Double-Cross 與 Double-Box 偵測、3 種 AI 風格、名局 `brilliantPlies`）
  - `test-profile.mjs . --require-confirmed`：PASS
  - `stability-lint.mjs . --strict`：PASS（0 error, 0 warn）
  - `stability-smoke.mjs .`：PASS（8/8 gates）
- **獨立唯讀評審團 2.1 結果**：
  - Round 1：89/100（1 項 P1：`#2`/`#3` 評估徽章覆蓋虛線 `②`/`③` 圓標；已以 `ghostFutureEdges` 抑制重疊徽章，並將手機 `move-list` 改為容器內捲動）
  - Round 2：**PASS · 98 / 100（0 P0, 0 P1）**
- **本機預覽指令**：`node C:\projects\webApp\dots-and-boxes-brilliant\tools\preview.mjs`

## 2026-12-29 多語增量（v002）

修正網址語言優先、阿語方向及模式、空棋譜用詞。依 R234 r2 核對 18 語入口、德語與阿語切換及已存偏好，已重建 offline.html。verify、嚴格 lint、smoke 通過。由 v001 升至 v002。僅複驗此變動及直接影響，未重評整款。

## 2026-12-29　R236 單庫驗證

改為單庫可執行的 Playwright 測試，涵蓋桌機、手機雙向、毀損儲存、離線與連點。僅調整開發工具與測試，交付內容與版號不變。
