# Dots & Boxes Brilliant Master — Project Knowledge

## 🎯 願景、憲法與真人原話
- 承襲全系列妙手大師規格：介面按鈕維持與母版一致，不額外塞雜亂主按鈕；AI 支援「正常 / 魔術師 / 餵球陪練（預設不提示，可開關與分級提示）」；我方 `◎ 評估` 支援 `off / prefer / active / romantic` 與多步半透明編號虛線預覽（`②③④`）；擺殘局內建精選妙手局、名局新增 `!! 妙手` 分類與直達按鈕。
- 嚴格隔離母版識別：GoatCounter、歷史版本下載檔名、localStorage key、Service Worker、manifest、sitemap、canonical URL 與 `.txt` 匯出檔名均須完全指向 `dots-and-boxes-brilliant`，並以單元測試防呆。

## 💡 給人看的技術真相與決策依據
- **為什麼點格棋非常適合妙手大師**：點格棋的核心戰術「雙重讓步（Double-Cross）」本質上就是典型的**反直覺棄子（故意讓對手多吃 2 格或閉環 4 格，換取下一條長鏈的控制權）**，天然符合 `!!` 妙手美學，且 3×3 / 4×4 殘局能由純 JS 精確算透。
- **評估選單排版**：將 `#evalBrilliantSelect` 直接放在 `.eval-group`（`grid-template-columns: minmax(0, 1fr) auto`）中與 `◎ 評估` 並排，桌機側欄與 390px 手機皆不裁切、不遮盤面。

## ⭐ 核心決策與踩坑解法
- SVG 虛線推演層（`.layer-ghost`）與評估徽章層（`.layer-eval`）皆加上 `data-share-omit="1"`，且在名局猜步模式（`studyGuess`）下自動隱藏，避免洩題。
- 行動版（`<= 860px`）隱藏 `#modeBadge` 與 `.ver`，確保「點格棋妙手大師」標題完整顯示不被截斷。
- 幫助頁其他作品連結採用 `id="moreApps"` 以對齊共通工具與驗收標準。

## 📥 近期收件區
- `v001` 已通過全套硬防線（24/24 測試、`stability-lint` 0/0、`stability-smoke` 8/8）與獨立唯讀評審團 2.1 Round 2（**98/100 PASS**，0 P0/P1），修正了 `ghostFutureEdges` 徽章防遮擋與手機端 `move-list` 容器捲動；本機已提交並登記 `catalog.mjs`，待 GH 發布員單線建倉上架。
