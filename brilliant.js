'use strict';

// Dots & Boxes Brilliant Move Classifier (Double-Cross / Hard-Hearted Handout,
// Loop Handout, Double-Box Sweep, Long-Chain Parity Sacrifice), Multi-Ply Ghost-Edge Preview,
// Tactical Tension Heuristic (for Sparring AI), Curated Setups, and Collection.
const DotsBrilliant = (() => {
  const COLLECTION_KEY = 'dots-and-boxes-brilliant.collection';
  const AI_STYLES = ['normal', 'magician', 'sparring'];
  const EVAL_MODES = ['off', 'prefer', 'active', 'romantic'];

  function validAiStyle(v) {
    return AI_STYLES.includes(v) ? v : 'normal';
  }

  function validEvalMode(v) {
    return EVAL_MODES.includes(v) ? v : 'prefer';
  }

  function boxDegrees(E, state) {
    const g = E.getGeometry(state.size);
    const deg = new Uint8Array(g.numBoxes);
    let capturableBoxes = 0;
    for (let b = 0; b < g.numBoxes; b++) {
      const be = g.boxEdges[b];
      let d = 0;
      if (state.edges[be[0]]) d++;
      if (state.edges[be[1]]) d++;
      if (state.edges[be[2]]) d++;
      if (state.edges[be[3]]) d++;
      deg[b] = d;
      if (d === 3) capturableBoxes++;
    }
    return { g, deg, capturableBoxes };
  }

  function analyzeDotsTactics(E, state, move) {
    const out = {
      caps: 0,
      givesBoxes: 0,
      hasCapturableBox: false,
      isDoubleCross: false,
      isLoopHandout: false,
      isDoubleBox: false,
      isSafeMove: false,
      isChainSacrifice: false
    };
    if (!state || state.finished || move === E.SWAP_MOVE || !Number.isInteger(move)) return out;
    if (!E.isLegalMove(state, move)) return out;

    const { g, deg, capturableBoxes } = boxDegrees(E, state);
    out.hasCapturableBox = capturableBoxes > 0;

    const adj = g.edgeBoxes[move];
    for (let i = 0; i < adj.length; i++) {
      const d = deg[adj[i]];
      if (d === 3) out.caps++;
      else if (d === 2) out.givesBoxes++;
    }

    out.isDoubleBox = out.caps >= 2;
    out.isSafeMove = out.caps === 0 && out.givesBoxes === 0;
    out.isChainSacrifice = out.caps === 0 && out.givesBoxes >= 1;
    // Canonical Double-Cross (Hard-Hearted Handout): a capturable (deg-3) box already exists,
    // yet player deliberately plays a 0-capture edge turning an adjacent deg-2 box into deg-3
    // so both share a single edge (handing out 2 boxes to force opponent to open the long chain).
    let createsSharedDoubleCross = false;
    if (out.hasCapturableBox && out.caps === 0 && out.givesBoxes >= 1) {
      for (let i = 0; i < adj.length; i++) {
        const b = adj[i];
        if (deg[b] !== 2) continue;
        const be = g.boxEdges[b];
        for (let k = 0; k < 4; k++) {
          const otherEdge = be[k];
          if (otherEdge === move || state.edges[otherEdge]) continue;
          const neighbors = g.edgeBoxes[otherEdge];
          for (let j = 0; j < neighbors.length; j++) {
            const nb = neighbors[j];
            if (nb !== b && deg[nb] === 3) createsSharedDoubleCross = true;
          }
        }
      }
    }
    out.isDoubleCross = out.hasCapturableBox && out.caps === 0 && (createsSharedDoubleCross || out.givesBoxes >= 2);
    out.isLoopHandout = out.hasCapturableBox && out.caps === 0 && !out.isDoubleCross && out.givesBoxes === 1;
    return out;
  }

  // Build multi-ply ghost-edge preview along PV [edge1, edge2, ...].
  function buildGhostPath(E, state, pvMoves, maxPlies = 4, brilliantPlyIdx = 0) {
    const cap = Math.max(0, Math.min(4, Number(maxPlies) || 0));
    if (cap === 0 || !Array.isArray(pvMoves) || pvMoves.length === 0) return [];
    let sim = E.cloneState(state);
    const steps = [];
    for (let i = 0; i < pvMoves.length && steps.length < cap; i++) {
      const m = pvMoves[i];
      if (!Number.isInteger(m) || m === E.SWAP_MOVE || sim.finished || !E.isLegalMove(sim, m)) break;
      const player = sim.turn;
      const next = E.applyMove(sim, m);
      if (!next) break;
      steps.push({
        ply: steps.length + 1,
        move: m,
        notation: E.formatMove(sim.size, m),
        player,
        scoredBoxes: next.lastMove ? next.lastMove.scoredBoxes.slice() : [],
        isBrilliant: steps.length === brilliantPlyIdx
      });
      sim = next;
    }
    return steps;
  }

  function classifyCandidate(E, state, cand, allCands, opts = {}) {
    const mode = validEvalMode(opts.mode || 'prefer');
    if (!cand || !Number.isInteger(cand.move) || cand.move === E.SWAP_MOVE) {
      return { isBrilliant: false, badge: '', tag: '', score: 0, ghostPath: [], tactics: null };
    }

    const best = allCands[0] || cand;
    const second = allCands.find(x => x.move !== cand.move) || null;
    const bestScore = Number.isFinite(best.score) ? best.score : 0;
    const candScore = Number.isFinite(cand.score) ? cand.score : 0;
    const scoreLoss = Math.max(0, bestScore - candScore);
    const scoreGap = second ? (candScore - (Number.isFinite(second.score) ? second.score : 0)) : 0;
    const tactics = cand.tactics || analyzeDotsTactics(E, state, cand.move);
    const pv = Array.isArray(cand.pv) && cand.pv.length > 0 ? cand.pv : [cand.move];
    const ghostPlies = opts.ghostPlies === undefined ? 4 : opts.ghostPlies;

    const isTop = (cand.move === best.move) || (scoreLoss <= 25);

    let tag = '';
    let badge = '';
    let isBrilliant = false;
    let score = 0;

    if (isTop) {
      if (tactics.isDoubleCross && (scoreGap >= 60 || candScore >= 0)) {
        tag = 'double_cross_brilliant';
        badge = '!!';
        isBrilliant = true;
        score = 99;
      } else if (tactics.isLoopHandout && scoreGap >= 80) {
        tag = 'loop_handout_brilliant';
        badge = '!!';
        isBrilliant = true;
        score = 97;
      } else if (tactics.isDoubleBox && (scoreGap >= 80 || allCands.length === 1)) {
        tag = 'double_box_brilliant';
        badge = '!!';
        isBrilliant = true;
        score = 94;
      } else if (tactics.isChainSacrifice && scoreGap >= 150) {
        tag = 'parity_sacrifice_brilliant';
        badge = '!!';
        isBrilliant = true;
        score = 93;
      } else if (scoreGap >= 180) {
        tag = 'only_defense_brilliant';
        badge = '!!';
        isBrilliant = true;
        score = 90;
      }
    }

    // Active / Romantic setup modes (strict safety floor — never throw a solved win)
    if (!isBrilliant && (mode === 'active' || mode === 'romantic')) {
      const maxLoss = mode === 'romantic' ? 180 : 80;
      const throwsWin = bestScore >= 100 && candScore < 0;
      const hasSpark = tactics.isDoubleCross || tactics.isLoopHandout || tactics.isDoubleBox || tactics.isChainSacrifice;
      if (!throwsWin && scoreLoss <= maxLoss && hasSpark) {
        if (mode === 'romantic' && scoreLoss > 80) {
          tag = 'romantic_risk';
          badge = '⚠';
          score = 72;
        } else {
          tag = 'tactical_setup';
          badge = '◇';
          score = 80;
        }
      }
    }

    const showGhost = isBrilliant || badge === '◇' || badge === '⚠' || (cand.move === best.move && pv.length > 1);
    const ghostPath = showGhost ? buildGhostPath(E, state, pv, ghostPlies, 0) : [];

    return {
      isBrilliant,
      badge,
      tag,
      score: Math.round(score),
      ghostPath,
      tactics
    };
  }

  function rankCandidates(E, state, cands, opts = {}) {
    const mode = validEvalMode(opts.mode || 'prefer');
    if (!Array.isArray(cands) || cands.length === 0) return [];
    const bestMove = cands[0].move;

    const enriched = cands.map(c => {
      const brilliant = mode === 'off'
        ? {
            isBrilliant: false,
            badge: '',
            tag: '',
            score: 0,
            ghostPath: c.move === bestMove && Array.isArray(c.pv) && c.pv.length > 1
              ? buildGhostPath(E, state, c.pv, opts.ghostPlies === undefined ? 4 : opts.ghostPlies, -1)
              : [],
            tactics: null
          }
        : classifyCandidate(E, state, c, cands, opts);
      return { ...c, brilliant };
    });

    if (mode === 'off') {
      for (const c of enriched) c.isObjectiveBest = c.move === bestMove;
      return enriched;
    }

    const ordered = enriched.slice().sort((a, b) => {
      const aPri = a.brilliant.isBrilliant ? 3 : (a.brilliant.badge === '◇' ? 2 : (a.brilliant.badge === '⚠' ? 1 : 0));
      const bPri = b.brilliant.isBrilliant ? 3 : (b.brilliant.badge === '◇' ? 2 : (b.brilliant.badge === '⚠' ? 1 : 0));
      if (mode === 'prefer') {
        if ((aPri === 3) !== (bPri === 3)) return bPri - aPri;
      } else if (mode === 'active' || mode === 'romantic') {
        if (aPri !== bPri) return bPri - aPri;
      }
      return (b.score || 0) - (a.score || 0);
    });

    for (const c of ordered) c.isObjectiveBest = c.move === bestMove;
    return ordered;
  }

  function tacticalTension(E, state) {
    const { deg, capturableBoxes } = boxDegrees(E, state);
    let deg2 = 0;
    for (let i = 0; i < deg.length; i++) if (deg[i] === 2) deg2++;
    return capturableBoxes * 5 + deg2 * 2;
  }

  // Curated Iconic Dots & Boxes Double-Cross & Long-Chain Setups (inside Endgame Setup)
  const BRILLIANT_SETUPS = [
    {
      id: 'setup-3x3-double-cross',
      rules: { size: 3, opening: 'standard', extraTurn: true, misere: false, pieRule: false },
      // Canonical 3x3 Double-Cross: Column 0 has an open 2-box chain ((1,0) deg 3, (2,0) deg 2)
      // separated by wall B1-B2-B3-B4 from a 6-box long chain in Columns 1-2.
      // Greedily taking A3-B3 + A4-B4 forces you to open the 6-box chain and lose;
      // playing the Hard-Hearted Handout A4-B4 gives 2 boxes and wins the 6-box chain!
      moves: [
        'B1-B2', 'B2-B3', 'B3-B4',
        'B1-C1', 'C1-D1', 'D1-D2', 'D2-D3', 'D3-D4', 'C4-D4', 'B4-C4', 'C2-C3',
        'A1-B1', 'A1-A2', 'A2-B2', 'A2-A3', 'A3-A4'
      ],
      hintMove: 'A4-B4',
      title: {
        en: '!! Classic 3x3 Double-Cross Handout (A4-B4)',
        'zh-TW': '!! 3×3 經典雙重讓步反殺（A4-B4）',
        'zh-CN': '!! 3×3 经典双重让步反杀（A4-B4）',
        ja: '!! 王道3×3ダブルクロス譲り（A4-B4）'
      }
    },
    {
      id: 'setup-3x3-double-box',
      rules: { size: 3, opening: 'standard', extraTurn: true, misere: false, pieRule: false },
      moves: ['A1-B1', 'B1-C1', 'A2-B2', 'B2-C2', 'A1-A2', 'C1-C2'],
      hintMove: 'B1-B2',
      title: {
        en: '!! Single-Stroke Double-Box Sweep (B1-B2)',
        'zh-TW': '!! 一線雙格連吃掃場（B1-B2）',
        'zh-CN': '!! 一线双格连吃扫场（B1-B2）',
        ja: '!! 一手2マス同時取り（B1-B2）'
      }
    },
    {
      id: 'setup-3x3-short-sac',
      rules: { size: 3, opening: 'standard', extraTurn: true, misere: false, pieRule: false },
      moves: [
        'A1-B1', 'B1-C1', 'C1-D1', 'A4-B4', 'B4-C4', 'C4-D4',
        'A1-A2', 'A2-A3', 'A3-A4', 'D1-D2', 'D2-D3', 'D3-D4',
        'B2-C2', 'C2-C3', 'B3-C3', 'B2-B3'
      ],
      hintMove: 'A2-B2',
      title: {
        en: '!! 3x3 Chain Opener & Parity Trap (A2-B2)',
        'zh-TW': '!! 3×3 破鏈奇偶陷阱（A2-B2）',
        'zh-CN': '!! 3×3 破链奇偶陷阱（A2-B2）',
        ja: '!! 3×3 チェーン開放の罠（A2-B2）'
      }
    },
    {
      id: 'setup-4x4-loop-handout',
      rules: { size: 4, opening: 'standard', extraTurn: true, misere: false, pieRule: false },
      moves: [
        'A1-B1', 'B1-C1', 'C1-D1', 'D1-E1',
        'A5-B5', 'B5-C5', 'C5-D5', 'D5-E5',
        'A1-A2', 'A2-A3', 'A3-A4', 'A4-A5',
        'E1-E2', 'E2-E3', 'E3-E4', 'E4-E5',
        'B2-C2', 'C2-D2', 'B4-C4', 'C4-D4',
        'B2-B3', 'B3-B4', 'D2-D3', 'D3-D4',
        'C2-C3', 'C3-C4'
      ],
      hintMove: 'A2-B2',
      title: {
        en: '!! 4x4 Closed-Loop 4-Box Handout',
        'zh-TW': '!! 4×4 閉環四格讓步殘局',
        'zh-CN': '!! 4×4 闭环四格让步残局',
        ja: '!! 4×4 閉ループ4マス譲り終盤'
      }
    },
    {
      id: 'setup-4x4-icelandic',
      rules: { size: 4, opening: 'icelandic', extraTurn: true, misere: false, pieRule: false },
      moves: ['B2-C2', 'C2-D2', 'B4-C4', 'C4-D4', 'B2-B3', 'D3-D4'],
      hintMove: 'B3-B4',
      title: {
        en: '!! 4x4 Icelandic Chain Control',
        'zh-TW': '!! 4×4 冰島開局長鏈控場',
        'zh-CN': '!! 4×4 冰岛开局长链控场',
        ja: '!! 4×4 アイスランド定跡チェーン制御'
      }
    },
    {
      id: 'setup-5x5-berlekamp',
      rules: { size: 5, opening: 'standard', extraTurn: true, misere: false, pieRule: false },
      moves: [
        'C3-D3', 'C4-D4', 'C3-C4', 'A1-B1', 'E1-F1', 'A6-B6', 'E6-F6',
        'A1-A2', 'F1-F2', 'A5-A6', 'F5-F6', 'B2-C2', 'D2-E2', 'B5-C5', 'D5-E5'
      ],
      hintMove: 'B2-B3',
      title: {
        en: '!! 5x5 Berlekamp Long-Chain Parity',
        'zh-TW': '!! 5×5 Berlekamp 長鏈奇偶戰',
        'zh-CN': '!! 5×5 Berlekamp 长链奇偶战',
        ja: '!! 5×5 バーレカンプ長鎖パリティ'
      }
    }
  ];

  function buildSetupState(E, setup) {
    return E.replayMoves(setup.moves || [], setup.rules);
  }

  // Persistence for user's brilliant-move collection (isolated cleanly for history archives)
  function loadCollection() {
    try {
      const raw = localStorage.getItem(COLLECTION_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveCollectionEntry(entry) {
    try {
      const list = loadCollection();
      const key = `${entry.notation || ''}|${entry.tag || ''}`;
      if (!list.some(x => `${x.notation || ''}|${x.tag || ''}` === key)) {
        list.unshift({ ...entry, ts: Date.now() });
        if (list.length > 50) list.length = 50;
        localStorage.setItem(COLLECTION_KEY, JSON.stringify(list));
      }
      return list.length;
    } catch {
      return 0;
    }
  }

  return {
    AI_STYLES,
    EVAL_MODES,
    BRILLIANT_SETUPS,
    validAiStyle,
    validEvalMode,
    analyzeDotsTactics,
    buildGhostPath,
    classifyCandidate,
    rankCandidates,
    tacticalTension,
    buildSetupState,
    loadCollection,
    saveCollectionEntry
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = DotsBrilliant;
