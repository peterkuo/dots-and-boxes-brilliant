# 點格棋妙手大師 (`dots-and-boxes-brilliant`) — Workspace Guide

- **母版來源**：`C:\projects\webApp\dots-and-boxes`（MIT License，純前端零相依）
- **定位**：專為「雙重讓步（Double-Cross / Hard-Hearted Handout）、閉環四格讓步（Loop Handout）、長鏈奇偶棄格（Berlekamp Parity Sacrifice）與一線雙格（Double-Box Sweep）」打造的點格棋妙手大師版。
- **核心模組**：
  - `engine.js`：3×3～6×6 規則、Icelandic / Cross / Misère / Alternating / Pie Rule、DAB1 編解碼。
  - `brilliant.js`：Strings-and-Coins 雙重讓步、閉環讓步、奇偶棄格與一線雙格 `!!` 偵測器、`buildGhostPath()` 多步虛線推演、6 組精選妙手擺局 `BRILLIANT_SETUPS`。
  - `ai.js`：支援 `normal` / `magician` / `sparring` 三種 AI 風格，以及 `off` / `prefer` / `active` / `romantic` 四段 `◎ 評估` 妙手策略。
  - `app.js` / `index.html` / `style.css`：青色 `!!` 徽章與半透明編號虛線（`②③④`）、`#evalBrilliantSelect`、`#setupPresetSelect`、`#studyBrilliantJumpBtn` 與 `#sparringHintBtn`。
- **驗收命令**：
  - `node tools/offline.mjs`
  - `node --test tools/verify.mjs tests/dots-and-boxes-brilliant.test.mjs`
  - `node ../webapp-kit/tools/test-profile.mjs . --require-confirmed`
  - `node ../webapp-kit/tools/stability-lint.mjs . --strict`
  - `node ../webapp-kit/tools/stability-smoke.mjs .`
