'use strict';

// Classic Studies & Tactical Puzzles Library for Dots and Boxes (點格棋)
// Every study uses verified algebraic moves or DAB1 position codes compatible with DotsEngine.

const DotsClassics = (() => {
  const STUDIES = [
    {
      id: 'double-cross-3x3',
      category: 'brilliant',
      brilliantPlies: [16],
      rules: { size: 3, opening: 'standard', extraTurn: true, misere: false, pieRule: false },
      title: {
        'zh-TW': '雙重讓步經典課（3×3 Double-Cross）',
        'zh-CN': '双重让步经典课（3×3 Double-Cross）',
        en: 'Classic Double-Cross Lesson (3×3)'
      },
      summary: {
        'zh-TW': '全盤最後沒有安全邊時，故意讓出 2 格搶回長鏈控制權，以 5:4 逆轉獲勝的點格棋核心心法。',
        'zh-CN': '全盘最后没有安全边时，故意让出 2 格抢回长链控制权，以 5:4 逆转获胜的点格棋核心心法。',
        en: 'When no safe edges remain, sacrifice 2 boxes via a Double-Cross to force the opponent to open the long chain.'
      },
      moves: [
        'A1-B1', 'B1-C1', 'C1-D1', 'A4-B4', 'B4-C4', 'C4-D4',
        'A1-A2', 'A2-A3', 'A3-A4', 'D1-D2', 'D2-D3', 'D3-D4',
        'B2-C2', 'C2-C3', 'B3-C3', 'B2-B3',
        // Remaining 8 spokes: playing A2-B2 opens a 2-box chain; receiver takes 0 and double-crosses or takes & hands out!
        'A2-B2', 'B1-B2', 'A3-B3', 'B3-B4', 'C1-C2', 'C2-D2', 'C3-D3', 'C3-C4'
      ],
      notes: {
        16: {
          'zh-TW': '安全邊已盡！先手被迫打開上側短鏈，接下來就是雙重讓步（Double-Cross）的勝負分水嶺。',
          'zh-CN': '安全边已尽！先手被迫打开上侧短链，接下来就是双重让步（Double-Cross）的胜负分水岭。',
          en: 'No safe moves left! First is forced to open a chain—watch the Double-Cross handover.'
        }
      }
    },
    {
      id: 'double-box-combo',
      category: 'tactics',
      brilliantPlies: [6],
      rules: { size: 3, opening: 'standard', extraTurn: true, misere: false, pieRule: false },
      title: {
        'zh-TW': '一線雙格連吃逆轉（3×3）',
        'zh-CN': '一线双格连吃逆转（3×3）',
        en: 'Single-Stroke Double-Box Sweep (3×3)'
      },
      summary: {
        'zh-TW': '示範單一落線同時圍成相鄰 2 格並觸發強制連走，一口氣清光整條長鏈。',
        'zh-CN': '示范单一落线同时围成相邻 2 格并触发强制连走，一口气清光整条长链。',
        en: 'Demonstrates completing 2 adjacent boxes with one stroke and sweeping the entire chain.'
      },
      moves: [
        'A1-B1', 'B1-C1', 'A2-B2', 'B2-C2', 'A1-A2', 'C1-C2',
        'B1-B2',
        'C1-D1', 'D1-D2', 'C2-D2', 'A2-A3', 'A3-B3', 'B2-B3',
        'B3-C3', 'C2-C3', 'C3-D3', 'D2-D3',
        'A3-A4', 'A4-B4', 'B3-B4', 'B4-C4', 'C3-C4', 'C4-D4', 'D3-D4'
      ],
      notes: {
        6: {
          'zh-TW': '關鍵一線 B1-B2！同時圍成左右兩格直接得 +2 分，並強制再走一線。',
          'zh-CN': '关键一线 B1-B2！同时围成左右两格直接得 +2 分，并强制再走一线。',
          en: 'Key move B1-B2! Completes two boxes simultaneously (+2) with a forced extra turn.'
        }
      }
    },
    {
      id: 'long-chain-parity-5x5',
      category: 'opening',
      rules: { size: 5, opening: 'standard', extraTurn: true, misere: false, pieRule: false },
      title: {
        'zh-TW': '5×5 長鏈奇偶控制（Berlekamp 定律）',
        'zh-CN': '5×5 长链奇偶控制（Berlekamp 定律）',
        en: '5×5 Long-Chain Parity (Berlekamp Rule)'
      },
      summary: {
        'zh-TW': '5×5 正統開局如何透過安全邊奇偶性，逼迫對手成為第一個打開長鏈的人。',
        'zh-CN': '5×5 正统开局如何通过安全边奇偶性，逼迫对手成为第一个打开长链的人。',
        en: 'Standard 5×5 opening illustrating safe-edge parity to force the opponent to open the first long chain.'
      },
      moves: [
        'C3-D3', 'C4-D4', 'C3-C4', 'A1-B1', 'E1-F1', 'A6-B6', 'E6-F6',
        'A1-A2', 'F1-F2', 'A5-A6', 'F5-F6', 'B2-C2', 'D2-E2', 'B5-C5', 'D5-E5',
        'B2-B3', 'E2-E3', 'B4-B5', 'E4-E5', 'C1-D1', 'C6-D6', 'A3-A4', 'F3-F4'
      ],
      notes: {
        2: {
          'zh-TW': '開局切忌把單一格子畫到第 3 條邊，應優先搶佔安全邊並規劃長鏈數量。',
          'zh-CN': '开局切忌把单一格子画到第 3 条边，应优先抢占安全边并规划长链数量。',
          en: 'Avoid giving any box a 3rd edge in the opening; build safe edges while tracking chain parity.'
        }
      }
    },
    {
      id: 'loop-4x4-endgame',
      category: 'endgame',
      brilliantPlies: [25],
      rules: { size: 4, opening: 'standard', extraTurn: true, misere: false, pieRule: false },
      title: {
        'zh-TW': '4×4 閉環四格讓步殘局',
        'zh-CN': '4×4 闭环四格让步残局',
        en: '4×4 Closed-Loop 4-Box Handout Endgame'
      },
      summary: {
        'zh-TW': '面對閉環（Loop）時，雙重讓步一次需讓出 4 格而非 2 格，算清淨分差是關鍵。',
        'zh-CN': '面对闭环（Loop）时，双重让步一次需让出 4 格而非 2 格，算清净分差是关键。',
        en: 'In a closed loop, a double-cross hands out 4 boxes instead of 2—calculate the net swing carefully.'
      },
      moves: [
        'A1-B1', 'B1-C1', 'C1-D1', 'D1-E1',
        'A5-B5', 'B5-C5', 'C5-D5', 'D5-E5',
        'A1-A2', 'A2-A3', 'A3-A4', 'A4-A5',
        'E1-E2', 'E2-E3', 'E3-E4', 'E4-E5',
        'B2-C2', 'C2-D2', 'B4-C4', 'C4-D4',
        'B2-B3', 'B3-B4', 'D2-D3', 'D3-D4',
        'C2-C3', 'C3-C4'
      ],
      notes: {
        25: {
          'zh-TW': '內圈與外圈已形成對稱環狀結構，開啟「◎ 評估」即可查看精確殘局算透分差！',
          'zh-CN': '内圈与外圈已形成对称环状结构，开启「◎ 评估」即可查看精确残局算透分差！',
          en: 'Symmetric inner and outer loops are formed—turn on Eval to see the exact solved box differential!'
        }
      }
    },
    {
      id: 'icelandic-5x5-pie',
      category: 'variant',
      rules: { size: 5, opening: 'icelandic', extraTurn: true, misere: false, pieRule: true },
      title: {
        'zh-TW': '冰島外框開局＋Pie Rule 換邊實戰',
        'zh-CN': '冰岛外框开局＋Pie Rule 换边实战',
        en: 'Icelandic Border Opening + Pie Rule'
      },
      summary: {
        'zh-TW': '外框已預畫，零垃圾手直接進入中盤攻防；第 1 手後後手可選擇換邊平衡先手優勢。',
        'zh-CN': '外框已预画，零垃圾手直接进入中盘攻防；第 1 手后后手可选择换边平衡先手优势。',
        en: 'Outer borders pre-drawn for immediate tactical play, balanced with the first-move Pie Rule swap.'
      },
      moves: [
        'C3-D3', 'SWAP', 'C4-D4', 'B2-C2', 'D5-E5', 'B4-B5', 'E2-E3', 'C2-C3', 'D4-D5', 'B3-C3', 'D3-E3'
      ],
      notes: {
        1: {
          'zh-TW': '後手啟用 Pie Rule 換邊，接手先手的中央好位！',
          'zh-CN': '后手启用 Pie Rule 换边，接手先手的中央好位！',
          en: 'Second invokes the Pie Rule to swap sides and claim the strong central opening edge.'
        }
      }
    },
    {
      id: 'misere-trap-4x4',
      category: 'variant',
      brilliantPlies: [11],
      rules: { size: 4, opening: 'standard', extraTurn: true, misere: true, pieRule: false },
      title: {
        'zh-TW': '反轉點格棋（少者勝 Misère）逼吃陷阱',
        'zh-CN': '反转点格棋（少者胜 Misère）逼吃陷阱',
        en: 'Misère (Anti-Dots) Forced-Feed Trap'
      },
      summary: {
        'zh-TW': '少者勝玩法中「得分反而吃虧」：故意送出短鏈逼對手連吃並陷入下一條長鏈。',
        'zh-CN': '少者胜玩法中「得分反而吃亏」：故意送出短链逼对手连吃并陷入下一条长链。',
        en: 'In Misère Dots and Boxes, lowest score wins: feed a short chain to trap the opponent into eating the rest.'
      },
      moves: [
        'A1-B1', 'B1-C1', 'C1-D1', 'D1-E1',
        'A2-B2', 'B2-C2', 'C2-D2', 'D2-E2',
        'A1-A2', 'E1-E2', 'B1-B2', 'C1-C2'
      ],
      notes: {
        11: {
          'zh-TW': '在少者勝規則下，被迫圍格連吃的一方反而陷入劣勢！點「接手對弈」親自挑戰 AI。',
          'zh-CN': '在少者胜规则下，被迫围格连吃的一方反而陷入劣势！点「接手对弈」亲自挑战 AI。',
          en: 'Under Misère rules, being forced to capture boxes hurts—click Play from Here to test against AI!'
        }
      }
    },
    {
      id: 'cross-opening-5x5',
      category: 'variant',
      rules: { size: 5, opening: 'cross', extraTurn: true, misere: false, pieRule: false },
      title: {
        'zh-TW': '十字對稱開局四區分戰（5×5）',
        'zh-CN': '十字对称开局四区分战（5×5）',
        en: 'Center-Cross Quadrant Battle (5×5)'
      },
      summary: {
        'zh-TW': '十字開局將 5×5 盤面天然分成四個象限，考驗跨象限的鏈長計算與奇偶調度。',
        'zh-CN': '十字开局将 5×5 盘面天然分成四个象限，考验跨象限的链长计算与奇偶调度。',
        en: 'The symmetric cross opening divides the 5×5 grid into four quadrants for rich multi-chain strategy.'
      },
      moves: [
        'B2-C2', 'D5-E5', 'B5-C5', 'D2-E2', 'B2-B3', 'E4-E5', 'B4-B5', 'E2-E3',
        'A2-B2', 'E5-F5', 'A5-B5', 'E2-F2'
      ],
      notes: {
        0: {
          'zh-TW': '四條對稱十字軸線讓開局更緊湊，避免漫長無關的邊緣安全手。',
          'zh-CN': '四条对称十字轴线让开局更紧凑，避免漫长无关的边缘安全手。',
          en: 'Four symmetric axes tighten the opening and lead quickly into quadrant chain battles.'
        }
      }
    },
    {
      id: 'alternating-5x5',
      category: 'variant',
      rules: { size: 5, opening: 'standard', extraTurn: false, misere: false, pieRule: false },
      title: {
        'zh-TW': '輪流不連走休閒變體（Alternating）',
        'zh-CN': '轮流不连走休闲变体（Alternating）',
        en: 'Alternating Turns Casual Variant'
      },
      summary: {
        'zh-TW': '圍格得分但不額外連走：一線雙格（+2）成為全場最高價值搶分目標！',
        'zh-CN': '围格得分但不额外连走：一线双格（+2）成为全场最高价值抢分目标！',
        en: 'Scoring boxes does not grant extra turns—double-box strokes (+2) become the ultimate prize.'
      },
      moves: [
        'B2-C2', 'C2-D2', 'B3-C3', 'C3-D3', 'B2-B3', 'D2-D3', 'C2-C3',
        'B4-C4', 'C4-D4', 'B3-B4', 'D3-D4', 'C3-C4'
      ],
      notes: {
        6: {
          'zh-TW': 'C2-C3 一舉拿下 +2 分後直接換手，戰術重心從長鏈控制轉向雙格爭奪。',
          'zh-CN': 'C2-C3 一举拿下 +2 分后直接换手，战术重心从长链控制转向双格争夺。',
          en: 'C2-C3 scores +2 then passes the turn—strategy shifts from chain control to double-box contests.'
        }
      }
    }
  ];

  function getTitle(study, lang) {
    return (study.title && (study.title[lang] || study.title.en)) || study.id;
  }

  function getSummary(study, lang) {
    return (study.summary && (study.summary[lang] || study.summary.en)) || '';
  }

  function getNote(study, ply, lang) {
    if (!study.notes || !study.notes[ply]) return '';
    const n = study.notes[ply];
    return n[lang] || n.en || '';
  }

  return {
    STUDIES,
    getTitle,
    getSummary,
    getNote
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = DotsClassics;
}
