# 點格棋妙手大師 (Dots & Boxes Brilliant Master)

基於 `dots-and-boxes` 打造的**妙手大師版（Brilliant Edition）**，聚焦點格棋最迷人的組合賽局戰術——**雙重讓步（Double-Cross / Hard-Hearted Handout）**、**閉環四格讓步（Loop Handout）**、**長鏈奇偶棄格（Berlekamp Long-Chain Parity）**與**一線雙格反殺（Double-Box Sweep）**。

## 核心特色

- **AI 風格切換（模式與規則對話框）**：
  - `正常（純最強）`：純粹以 Strings-and-Coins＋殘局算透走最強手。
  - `魔術師（積極打 !!）`：在保持勝勢下優先打出雙重讓步與長鏈反殺妙手。
  - `餵球陪練（製造 !! 機會）`：刻意維持鏈條張力讓玩家練習在實戰中打出 `!!`；預設不打擾，亦可開啟提醒或點擊分級提示；一旦玩家打出 `!!`，AI 立即切換為最強防守。
- **我方 `◎ 評估` 妙手模式與虛線推演**：
  - 提供 `標準評估` / `!! 優先` / `!! 積極` / `!! 浪漫棄格` 四段策略。
  - 棋盤上以青色發光 `!!` 徽章與半透明編號虛線（`②③④`，可調 `0/2/4` 步）預覽後續強制交換路線（猜步模式自動隱藏，截圖/分享標記 `data-share-omit="1"`）。
- **精選妙手擺局與名局直達**：
  - 殘局擺局內建 6 組精選妙手局面（3×3 雙重讓步、一線雙格、4×4 閉環讓四格、3×3 奇偶棄格、4×4 雙鏈交換、4×4 反轉點格陷阱）。
  - 名局打譜新增 `!! 妙手名局` 分類與 `!! 直達妙手` 一鍵跳轉按鈕。
- **完全離線可用與 18 國語系**：保留單檔離線 HTML、PWA Service Worker、護眼背景與 P2P 連線對弈。

## 本機開發與驗收

```bash
node tools/preview.mjs
node tools/offline.mjs
node --test tools/verify.mjs tests/dots-and-boxes-brilliant.test.mjs
```

## 授權

MIT License — © 2026 TaiOne.
