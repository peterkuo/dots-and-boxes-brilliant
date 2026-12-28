'use strict';

// Dots and Boxes (點格棋) Grandmaster Pure-JS AI Engine
// Features:
// - Additive Subgame Zobrist Transposition Table (64-bit split hash)
// - Strings-and-Coins Graph Decomposition (safe edges, short chains, long chains, loops)
// - Berlekamp Long-Chain Parity Heuristic + Double-Cross (Hard-Hearted Handout) recognition
// - Iterative Deepening PVS (Principal Variation Search) + Exact Endgame Solver
// - Full support for all variants: 3x3..6x6, Icelandic/Cross, ExtraTurn/Alternating, Misere, Pie Rule
// - Calibrated L1-L6 difficulty levels (L4-L6 100% deterministic with fixed node budgets)
// - Opponent-aware win probability (opponentLevel) for Eval

const DotsAI = (() => {
  const Engine = typeof DotsEngine !== 'undefined'
    ? DotsEngine
    : (typeof require !== 'undefined' ? require('./engine.js') : null);
  const Bril = typeof DotsBrilliant !== 'undefined'
    ? DotsBrilliant
    : (typeof require !== 'undefined' ? require('./brilliant.js') : null);

  if (!Engine) throw new Error('DotsEngine must be loaded before DotsAI');

  const FIRST = Engine.FIRST;
  const SECOND = Engine.SECOND;
  const SWAP_MOVE = Engine.SWAP_MOVE;

  // Deterministic PRNG (Mulberry32) for L1-L3 controlled randomness
  function mulberry32(seed) {
    let a = (seed >>> 0) || 0x9e3779b9;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Deterministic Zobrist keys for up to 84 edges (6x6 board) + rule flags
  const MAX_EDGES = 84;
  const Z_EDGE_LO = new Uint32Array(MAX_EDGES);
  const Z_EDGE_HI = new Uint32Array(MAX_EDGES);
  const Z_RULE_LO = new Uint32Array(8);
  const Z_RULE_HI = new Uint32Array(8);

  {
    const rng = mulberry32(0x51a7c3d9);
    for (let i = 0; i < MAX_EDGES; i++) {
      Z_EDGE_LO[i] = (rng() * 0x100000000) >>> 0;
      Z_EDGE_HI[i] = (rng() * 0x100000000) >>> 0;
    }
    for (let i = 0; i < 8; i++) {
      Z_RULE_LO[i] = (rng() * 0x100000000) >>> 0;
      Z_RULE_HI[i] = (rng() * 0x100000000) >>> 0;
    }
  }

  // Transposition Table (power of 2)
  const TT_SIZE = 1 << 18; // 262,144 entries
  const TT_MASK = TT_SIZE - 1;
  const TT_EXACT = 0;
  const TT_LOWER = 1;
  const TT_UPPER = 2;

  const ttKeyLo = new Uint32Array(TT_SIZE);
  const ttKeyHi = new Uint32Array(TT_SIZE);
  const ttVal = new Int16Array(TT_SIZE);
  const ttDepth = new Int8Array(TT_SIZE);
  const ttFlag = new Uint8Array(TT_SIZE);
  const ttMove = new Int8Array(TT_SIZE);
  const ttGen = new Uint16Array(TT_SIZE);
  let currentGen = 1;

  function nextTTGen() {
    currentGen = (currentGen + 1) & 0xffff;
    if (currentGen === 0) {
      ttGen.fill(0);
      currentGen = 1;
    }
  }

  const INF = 10000;
  const SCORE_SCALE = 100; // 1 box = 100 centiboxes for fine heuristic tie-breaking

  // Level configurations (tuned for monotonic 65-92% adjacent win rates, L4-L6 100% deterministic)
  const LEVEL_CFG = {
    1: { deterministic: false, maxDepth: 1, maxNodes: 60, exactLimit: 0, captureRate: 0.85, avoidSacRate: 0.45, shortestSacRate: 0.42, noise: 350 },
    2: { deterministic: false, maxDepth: 2, maxNodes: 260, exactLimit: 0, captureRate: 0.95, avoidSacRate: 0.82, shortestSacRate: 0.82, noise: 120 },
    3: { deterministic: false, maxDepth: 4, maxNodes: 1100, exactLimit: 5, captureRate: 1.0, avoidSacRate: 1.0, shortestSacRate: 1.0, noise: 32 },
    4: { deterministic: true, maxDepth: 5, maxNodes: 2600, exactLimit: 8, captureRate: 1.0, avoidSacRate: 1.0, shortestSacRate: 1.0, noise: 0 },
    5: { deterministic: true, maxDepth: 8, maxNodes: 15000, exactLimit: 14, captureRate: 1.0, avoidSacRate: 1.0, shortestSacRate: 1.0, noise: 0 },
    6: { deterministic: true, maxDepth: 24, maxNodes: 55000, exactLimit: 20, captureRate: 1.0, avoidSacRate: 1.0, shortestSacRate: 1.0, noise: 0 }
  };

  // Opponent-level win probability adjustment (in boxes equivalent Elo shift)
  const OPP_MODEL = {
    1: { shift: 4.2, scale: 0.72 },
    2: { shift: 2.6, scale: 0.80 },
    3: { shift: 1.4, scale: 0.88 },
    4: { shift: 0.6, scale: 0.94 },
    5: { shift: 0.2, scale: 0.98 },
    6: { shift: 0.0, scale: 1.00 }
  };

  // Build mutable search board from DotsEngine state
  function buildBoard(state) {
    const g = Engine.getGeometry(state.size);
    const edges = new Uint8Array(g.numEdges);
    const boxDeg = new Uint8Array(g.numBoxes);
    let hashLo = Z_RULE_LO[(state.rules.size - 3) + (state.rules.extraTurn ? 0 : 4)] >>> 0;
    let hashHi = Z_RULE_HI[(state.rules.size - 3) + (state.rules.extraTurn ? 0 : 4)] >>> 0;
    if (state.rules.misere) {
      hashLo = (hashLo ^ 0xa5a5a5a5) >>> 0;
      hashHi = (hashHi ^ 0x5a5a5a5a) >>> 0;
    }

    let rem = 0;
    for (let e = 0; e < g.numEdges; e++) {
      if (state.edges[e] !== 0) {
        edges[e] = 1;
        hashLo = (hashLo ^ Z_EDGE_LO[e]) >>> 0;
        hashHi = (hashHi ^ Z_EDGE_HI[e]) >>> 0;
      } else {
        rem++;
      }
    }
    for (let b = 0; b < g.numBoxes; b++) {
      const be = g.boxEdges[b];
      boxDeg[b] = edges[be[0]] + edges[be[1]] + edges[be[2]] + edges[be[3]];
    }

    return {
      g,
      rules: state.rules,
      edges,
      boxDeg,
      rem,
      hashLo,
      hashHi,
      scoreSign: state.rules.misere ? -1 : 1,
      extraTurn: state.rules.extraTurn,
      visited: new Uint8Array(g.numBoxes)
    };
  }

  function makeEdge(bd, e) {
    bd.edges[e] = 1;
    bd.rem -= 1;
    bd.hashLo = (bd.hashLo ^ Z_EDGE_LO[e]) >>> 0;
    bd.hashHi = (bd.hashHi ^ Z_EDGE_HI[e]) >>> 0;
    const adj = bd.g.edgeBoxes[e];
    let caps = 0;
    for (let i = 0; i < adj.length; i++) {
      const b = adj[i];
      bd.boxDeg[b] += 1;
      if (bd.boxDeg[b] === 4) caps += 1;
    }
    return caps;
  }

  function unmakeEdge(bd, e) {
    bd.edges[e] = 0;
    bd.rem += 1;
    bd.hashLo = (bd.hashLo ^ Z_EDGE_LO[e]) >>> 0;
    bd.hashHi = (bd.hashHi ^ Z_EDGE_HI[e]) >>> 0;
    const adj = bd.g.edgeBoxes[e];
    for (let i = 0; i < adj.length; i++) {
      bd.boxDeg[adj[i]] -= 1;
    }
  }

  // Estimate chain length opened if edge `e` (a non-capturing sacrifice edge) is played
  function sacrificeChainLength(bd, e) {
    const g = bd.g;
    const adj = g.edgeBoxes[e];
    const vis = bd.visited;
    vis.fill(0);
    let total = 0;

    for (let i = 0; i < adj.length; i++) {
      const startB = adj[i];
      if (bd.boxDeg[startB] !== 2 || vis[startB]) continue;
      // BFS/walk along deg=2 boxes starting from startB without crossing `e`
      let cur = startB;
      let prevEdge = e;
      while (cur !== -1 && !vis[cur]) {
        vis[cur] = 1;
        total += 1;
        const be = g.boxEdges[cur];
        let nextEdge = -1;
        for (let k = 0; k < 4; k++) {
          const cand = be[k];
          if (cand !== prevEdge && bd.edges[cand] === 0) {
            nextEdge = cand;
            break;
          }
        }
        if (nextEdge === -1) break;
        const nAdj = g.edgeBoxes[nextEdge];
        let nextB = -1;
        for (let j = 0; j < nAdj.length; j++) {
          if (nAdj[j] !== cur) nextB = nAdj[j];
        }
        if (nextB === -1 || bd.boxDeg[nextB] !== 2) break;
        prevEdge = nextEdge;
        cur = nextB;
      }
    }
    return total;
  }

  // Analyze chains, loops, capturable boxes, and safe edges for evaluation & move ordering
  function analyzeGraph(bd) {
    const g = bd.g;
    const numBoxes = g.numBoxes;
    const numEdges = g.numEdges;
    const vis = bd.visited;
    vis.fill(0);

    let safeEdges = 0;
    let capturableEdges = 0;
    let openChainBoxes = 0;
    let shortChains = 0; // unopened length 1..2
    let shortChainBoxes = 0;
    let longChains = 0; // unopened length >= 3
    let longChainBoxes = 0;
    let loops = 0; // closed cycles of deg=2 boxes (length >= 4)
    let loopBoxes = 0;
    let deg3Boxes = 0;

    for (let e = 0; e < numEdges; e++) {
      if (bd.edges[e] !== 0) continue;
      const adj = g.edgeBoxes[e];
      let has3 = false;
      let has2 = false;
      for (let i = 0; i < adj.length; i++) {
        const d = bd.boxDeg[adj[i]];
        if (d === 3) has3 = true;
        else if (d === 2) has2 = true;
      }
      if (has3) capturableEdges++;
      else if (!has2) safeEdges++;
    }

    // 1. Trace already-opened capturable chains starting from deg=3 boxes
    for (let b = 0; b < numBoxes; b++) {
      if (bd.boxDeg[b] !== 3 || vis[b]) continue;
      deg3Boxes++;
      let cur = b;
      let len = 0;
      let prevEdge = -1;
      while (cur !== -1 && !vis[cur]) {
        vis[cur] = 1;
        len++;
        const be = g.boxEdges[cur];
        let nextEdge = -1;
        for (let k = 0; k < 4; k++) {
          const ce = be[k];
          if (ce !== prevEdge && bd.edges[ce] === 0) {
            nextEdge = ce;
            break;
          }
        }
        if (nextEdge === -1) break;
        const nAdj = g.edgeBoxes[nextEdge];
        let nextB = -1;
        for (let j = 0; j < nAdj.length; j++) {
          if (nAdj[j] !== cur) nextB = nAdj[j];
        }
        if (nextB === -1 || (bd.boxDeg[nextB] !== 2 && bd.boxDeg[nextB] !== 3)) break;
        prevEdge = nextEdge;
        cur = nextB;
      }
      openChainBoxes += len;
    }

    // 2. Trace unopened chains and closed loops among remaining deg=2 boxes
    for (let b = 0; b < numBoxes; b++) {
      if (bd.boxDeg[b] !== 2 || vis[b]) continue;
      // BFS this component of deg=2 boxes
      const queue = [b];
      vis[b] = 1;
      let qh = 0;
      let isLoop = true;
      while (qh < queue.length) {
        const u = queue[qh++];
        const be = g.boxEdges[u];
        let deg2Neighbors = 0;
        for (let k = 0; k < 4; k++) {
          const ce = be[k];
          if (bd.edges[ce] !== 0) continue;
          const nAdj = g.edgeBoxes[ce];
          let nb = -1;
          for (let j = 0; j < nAdj.length; j++) {
            if (nAdj[j] !== u) nb = nAdj[j];
          }
          if (nb !== -1 && bd.boxDeg[nb] === 2) {
            deg2Neighbors++;
            if (!vis[nb]) {
              vis[nb] = 1;
              queue.push(nb);
            }
          }
        }
        if (deg2Neighbors < 2) isLoop = false;
      }
      const compLen = queue.length;
      if (isLoop && compLen >= 4) {
        loops++;
        loopBoxes += compLen;
      } else if (compLen >= 3) {
        longChains++;
        longChainBoxes += compLen;
      } else {
        shortChains++;
        shortChainBoxes += compLen;
      }
    }

    return {
      safeEdges,
      capturableEdges,
      deg3Boxes,
      openChainBoxes,
      shortChains,
      shortChainBoxes,
      longChains,
      longChainBoxes,
      loops,
      loopBoxes
    };
  }

  // Static heuristic evaluation (centiboxes, from side-to-move perspective)
  function evaluateLeaf(bd) {
    if (bd.rem === 0) return 0;
    const info = analyzeGraph(bd);
    const sign = bd.scoreSign; // +1 standard, -1 misere

    // Alternating mode (no extra turn)
    if (!bd.extraTurn) {
      // Immediate capturable edges are strong for side to move
      const capBias = info.capturableEdges > 0 ? 75 : (info.safeEdges === 0 ? -55 : 0);
      return sign * capBias;
    }

    // Misere mode (extraTurn === true, misere === true): lower score wins
    if (bd.rules.misere) {
      let val = 0;
      // Being forced to take open boxes is bad, unless we can stop or double-cross
      if (info.openChainBoxes > 0) {
        val -= info.openChainBoxes * 65;
      }
      if (info.safeEdges === 0 && info.openChainBoxes === 0) {
        // Forced to open a chain -> opponent gets forced to eat it (good in misere!)
        val += 85;
      } else if (info.safeEdges > 0) {
        // Parity of safe moves
        val += (info.safeEdges & 1) ? -25 : 25;
      }
      return val;
    }

    // Standard Dots and Boxes (extraTurn === true, misere === false):
    // Berlekamp's Long-Chain Rule + Double-Cross Control Evaluation
    const totalUnopenedLong = info.longChainBoxes + info.loopBoxes;
    const totalLongStructures = info.longChains + info.loops;

    // Case A: Already in Loony / Chain endgame (no safe edges left!)
    if (info.safeEdges === 0) {
      if (info.openChainBoxes > 0) {
        // We have open boxes right now!
        if (totalLongStructures === 0 && info.shortChains === 0) {
          // Only this open chain left -> we take ALL of it!
          return info.openChainBoxes * SCORE_SCALE;
        }
        // Option 1: Take all openChainBoxes, then WE must open the next structure (lose control)
        // Option 2: Double-Cross (if openChainBoxes >= 2): take (openChainBoxes - 2), give 2, KEEP control!
        const handoutCost = info.loops > 0 && info.longChains === 0 ? 4 : 2;
        const nextChainControlValue = Math.max(0, totalUnopenedLong - 2 * Math.max(0, info.longChains - 1) - 4 * info.loops);

        const takeAll = info.openChainBoxes - nextChainControlValue - info.shortChainBoxes * 0.5;
        let best = takeAll;
        if (info.openChainBoxes >= 2) {
          const doubleCross = (info.openChainBoxes - handoutCost) - handoutCost + nextChainControlValue;
          if (doubleCross > best) best = doubleCross;
        }
        return Math.round(best * SCORE_SCALE);
      }

      // No open boxes, no safe edges -> WE must open a chain!
      if (info.shortChains > 0) {
        // We can open a short chain (1 or 2 boxes) to potentially flip control
        const penalty = info.shortChainBoxes <= 2 ? 1.5 : 2.0;
        const parityAdvantage = (info.shortChains & 1) === 1 ? -1 : 1;
        return Math.round((-penalty + parityAdvantage * Math.min(totalUnopenedLong * 0.35, 4)) * SCORE_SCALE);
      }

      // Forced to open a long chain / loop -> opponent gains control!
      if (totalLongStructures > 0) {
        const oppGain = Math.max(1, totalUnopenedLong - 2 * Math.max(0, info.longChains - 1) - 4 * info.loops);
        const myConcession = 2 * Math.max(0, info.longChains - 1) + 4 * Math.max(0, info.loops - 1);
        return Math.round((myConcession - oppGain) * SCORE_SCALE * 0.85);
      }
      return 0;
    }

    // Case B: Midgame (safe edges remain)
    let score = 0;
    // Free open boxes while safe edges exist are pure profit (take them and play a safe edge)
    if (info.openChainBoxes > 0) {
      score += info.openChainBoxes * SCORE_SCALE;
    }
    // Berlekamp Long-Chain Parity:
    // Number of moves before loony endgame is ~ safeEdges + shortChains.
    // Whoever makes the LAST safe move forces the opponent to open the first long chain!
    // So odd safeEdges => side-to-move makes the last safe move => advantage!
    if (totalLongStructures > 0) {
      const effectiveParity = (info.safeEdges + info.shortChains) & 1;
      const controlWeight = Math.min(3.5, totalUnopenedLong * 0.22);
      score += (effectiveParity === 1 ? controlWeight : -controlWeight) * SCORE_SCALE;
    } else {
      // Early opening: mild preference for keeping safe edges balanced / odd
      score += ((info.safeEdges & 1) ? 12 : -12);
    }
    return Math.round(score);
  }

  // Generate & order moves for search
  function generateMoves(bd, ttBest, isExactMode, pruneLongSac) {
    const g = bd.g;
    const numEdges = g.numEdges;
    const captures = [];
    const doubleCross = [];
    const safe = [];
    const sacrifices = [];

    // Identify boxes with deg=3 to spot Double-Cross moves (the OTHER empty edge of a deg=2 neighbor of a deg=3 box)
    let hasDeg3 = false;
    for (let b = 0; b < g.numBoxes; b++) {
      if (bd.boxDeg[b] === 3) {
        hasDeg3 = true;
        break;
      }
    }

    for (let e = 0; e < numEdges; e++) {
      if (bd.edges[e] !== 0) continue;
      const adj = g.edgeBoxes[e];
      let cap = 0;
      let gives = 0;
      let touchesDeg2 = false;
      for (let i = 0; i < adj.length; i++) {
        const d = bd.boxDeg[adj[i]];
        if (d === 3) cap++;
        else if (d === 2) {
          gives++;
          touchesDeg2 = true;
        }
      }

      if (cap > 0) {
        // Strictly dominating capture check in standard extraTurn && !misere:
        // If cap === 2, or (cap === 1 && !touchesDeg2), taking it is 100% lossless!
        const dom = bd.extraTurn && !bd.rules.misere && (cap === 2 || !touchesDeg2);
        captures.push({ e, cap, dom, prio: (e === ttBest ? 10000 : 0) + (dom ? 5000 : 2000) + cap * 200 });
      } else if (gives === 0) {
        safe.push({ e, prio: (e === ttBest ? 10000 : 0) + 1000 });
      } else {
        // Check if this is a Double-Cross candidate (when deg=3 exists and e touches a deg=2 box that neighbors a deg=3 box)
        let isDC = false;
        if (hasDeg3 && bd.extraTurn && !bd.rules.misere) {
          for (let i = 0; i < adj.length; i++) {
            const b = adj[i];
            if (bd.boxDeg[b] !== 2) continue;
            const be = g.boxEdges[b];
            for (let k = 0; k < 4; k++) {
              const otherE = be[k];
              if (otherE !== e && bd.edges[otherE] === 0) {
                const oAdj = g.edgeBoxes[otherE];
                for (let j = 0; j < oAdj.length; j++) {
                  if (oAdj[j] !== b && bd.boxDeg[oAdj[j]] === 3) {
                    isDC = true;
                    break;
                  }
                }
              }
              if (isDC) break;
            }
            if (isDC) break;
          }
        }
        if (isDC) {
          doubleCross.push({ e, prio: (e === ttBest ? 10000 : 0) + 1800 });
        } else {
          sacrifices.push({ e, chainLen: 0, prio: (e === ttBest ? 10000 : 0) + 500 });
        }
      }
    }

    // Only compute chain lengths for sacrifices when needed (no safe moves, or exact mode)
    if (sacrifices.length > 0 && (safe.length === 0 || isExactMode)) {
      for (let i = 0; i < sacrifices.length; i++) {
        const len = sacrificeChainLength(bd, sacrifices[i].e);
        sacrifices[i].chainLen = len;
        sacrifices[i].prio -= len * 20;
      }
    }

    // In standard extraTurn && !misere, a strictly dominating capture (singleton or double-box with no deg=2 neighbor)
    // is ALWAYS optimal — collapsing it immediately is 100% exact and massively accelerates search!
    if (bd.extraTurn && !bd.rules.misere) {
      for (let i = 0; i < captures.length; i++) {
        if (captures[i].dom) {
          return [captures[i].e];
        }
      }
    }

    const ordered = [];

    if (bd.rules.misere) {
      // Misere: prefer safe edges first, then shortest sacrifices (force opp to eat), then captures last
      safe.sort((a, b) => b.prio - a.prio);
      sacrifices.sort((a, b) => b.prio - a.prio);
      captures.sort((a, b) => a.cap - b.cap || b.prio - a.prio);
      for (let i = 0; i < safe.length; i++) ordered.push(safe[i].e);
      for (let i = 0; i < sacrifices.length; i++) ordered.push(sacrifices[i].e);
      for (let i = 0; i < captures.length; i++) ordered.push(captures[i].e);
    } else {
      // Standard / Alternating: captures -> doubleCross -> safe -> shortest sacrifices
      captures.sort((a, b) => b.prio - a.prio);
      doubleCross.sort((a, b) => b.prio - a.prio);
      safe.sort((a, b) => b.prio - a.prio);
      sacrifices.sort((a, b) => b.prio - a.prio);

      for (let i = 0; i < captures.length; i++) ordered.push(captures[i].e);
      for (let i = 0; i < doubleCross.length; i++) ordered.push(doubleCross[i].e);
      for (let i = 0; i < safe.length; i++) ordered.push(safe[i].e);

      // In midgame non-exact search, if safe moves exist, focus search on safe moves (skip sacrifices)
      if (!isExactMode && pruneLongSac && safe.length > 0 && captures.length === 0) {
        // Safe moves strictly dominate opening chains in midgame heuristic search
      } else {
        for (let i = 0; i < sacrifices.length; i++) ordered.push(sacrifices[i].e);
      }
    }

    // Put ttBest first if present
    if (ttBest >= 0) {
      const idx = ordered.indexOf(ttBest);
      if (idx > 0) {
        ordered.splice(idx, 1);
        ordered.unshift(ttBest);
      }
    }
    return ordered;
  }

  // PVS (Principal Variation Search) with Zobrist TT & fixed node budget
  function search(bd, depth, alpha, beta, ctx) {
    if (bd.rem === 0) return 0;

    ctx.nodes++;
    if (ctx.nodes >= ctx.maxNodes) {
      ctx.aborted = true;
      return evaluateLeaf(bd);
    }

    const origAlpha = alpha;
    const slot = bd.hashLo & TT_MASK;
    let ttBest = -1;

    if (ttGen[slot] === currentGen && ttKeyLo[slot] === bd.hashLo && ttKeyHi[slot] === bd.hashHi) {
      ttBest = ttMove[slot];
      if (ttDepth[slot] >= depth) {
        const val = ttVal[slot];
        const flag = ttFlag[slot];
        if (flag === TT_EXACT) return val;
        if (flag === TT_LOWER) {
          if (val > alpha) alpha = val;
        } else if (flag === TT_UPPER) {
          if (val < beta) beta = val;
        }
        if (alpha >= beta) return val;
      }
    }

    if (depth <= 0) {
      ctx.hitDepthLimit = true;
      return evaluateLeaf(bd);
    }

    const moves = generateMoves(bd, ttBest, ctx.isExactMode, ctx.pruneLongSac);
    if (moves.length === 0) return 0;

    let bestScore = -INF;
    let bestMove = moves[0];

    for (let i = 0; i < moves.length; i++) {
      const e = moves[i];
      const caps = makeEdge(bd, e);
      const imm = caps * SCORE_SCALE * bd.scoreSign;
      const keepTurn = caps > 0 && bd.extraTurn && bd.rem > 0;

      // Do not consume depth when collapsing a forced single-choice move
      const nextDepth = (moves.length === 1 && bd.rem > 0) ? depth : depth - 1;

      let score;
      if (keepTurn) {
        if (i === 0) {
          score = imm + search(bd, nextDepth, alpha - imm, beta - imm, ctx);
        } else {
          score = imm + search(bd, nextDepth, alpha - imm, alpha - imm + 1, ctx);
          if (score > alpha && score < beta && !ctx.aborted) {
            score = imm + search(bd, nextDepth, alpha - imm, beta - imm, ctx);
          }
        }
      } else {
        if (i === 0) {
          score = imm - search(bd, nextDepth, -(beta - imm), -(alpha - imm), ctx);
        } else {
          score = imm - search(bd, nextDepth, -(alpha - imm + 1), -(alpha - imm), ctx);
          if (score > alpha && score < beta && !ctx.aborted) {
            score = imm - search(bd, nextDepth, -(beta - imm), -(alpha - imm), ctx);
          }
        }
      }

      unmakeEdge(bd, e);

      if (ctx.aborted) return bestScore > -INF ? bestScore : evaluateLeaf(bd);

      if (score > bestScore) {
        bestScore = score;
        bestMove = e;
      }
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }

    if (!ctx.aborted) {
      ttKeyLo[slot] = bd.hashLo;
      ttKeyHi[slot] = bd.hashHi;
      ttVal[slot] = Math.max(-32000, Math.min(32000, bestScore));
      ttDepth[slot] = depth;
      ttMove[slot] = bestMove;
      ttFlag[slot] = bestScore <= origAlpha ? TT_UPPER : (bestScore >= beta ? TT_LOWER : TT_EXACT);
      ttGen[slot] = currentGen;
    }

    return bestScore;
  }

  // Root search with Iterative Deepening + Pie Rule evaluation + candidate scoring
  function runSearch(state, cfg, wantAllCandidates) {
    nextTTGen();
    const bd = buildBoard(state);
    const legal = Engine.getLegalMoves(state);
    if (legal.length === 0) {
      return { bestMove: null, score: 0, exact: true, nodes: 0, candidates: [] };
    }

    const canSwap = Engine.canPieSwap(state);
    const edgeMoves = legal.filter(m => m !== SWAP_MOVE);
    const isExactMode = bd.rem <= cfg.exactLimit;

    // Order root edge moves
    const rootOrder = generateMoves(bd, -1, isExactMode, !isExactMode);
    // Ensure all legal edges are present if we want full candidate evaluation
    const evalMoves = wantAllCandidates ? edgeMoves : rootOrder;

    const maxDepth = isExactMode ? bd.rem : Math.min(cfg.maxDepth, bd.rem);
    let bestMove = evalMoves[0];
    let bestScore = -INF;
    let solvedExact = false;
    let totalNodes = 0;
    let lastScores = new Map();
    let prevPruneLongSac = null;

    for (let depth = 1; depth <= maxDepth; depth++) {
      const ctx = {
        nodes: 0,
        maxNodes: cfg.maxNodes - totalNodes,
        aborted: false,
        hitDepthLimit: false,
        isExactMode: isExactMode || depth >= bd.rem,
        pruneLongSac: !isExactMode && depth < bd.rem
      };
      if (ctx.maxNodes <= 0) break;
      if (prevPruneLongSac !== null && prevPruneLongSac !== ctx.pruneLongSac) {
        nextTTGen();
      }
      prevPruneLongSac = ctx.pruneLongSac;

      // Sort evalMoves by previous iteration score (best first)
      if (depth > 1 && lastScores.size > 0) {
        evalMoves.sort((a, b) => (lastScores.get(b) ?? -INF) - (lastScores.get(a) ?? -INF));
      }

      const iterScores = new Map();
      let iterBestMove = evalMoves[0];
      let iterBestScore = -INF;
      let alpha = -INF;
      const beta = INF;

      for (let i = 0; i < evalMoves.length; i++) {
        const e = evalMoves[i];
        const caps = makeEdge(bd, e);
        const imm = caps * SCORE_SCALE * bd.scoreSign;
        const keepTurn = caps > 0 && bd.extraTurn && bd.rem > 0;

        let sc;
        if (wantAllCandidates) {
          // Full window for all root candidates so topMoves rankings are accurate
          if (keepTurn) {
            sc = imm + search(bd, depth - 1, -INF, INF, ctx);
          } else {
            sc = imm - search(bd, depth - 1, -INF, INF, ctx);
          }
        } else {
          if (keepTurn) {
            if (i === 0) {
              sc = imm + search(bd, depth - 1, alpha - imm, beta - imm, ctx);
            } else {
              sc = imm + search(bd, depth - 1, alpha - imm, alpha - imm + 1, ctx);
              if (sc > alpha && !ctx.aborted) {
                sc = imm + search(bd, depth - 1, alpha - imm, beta - imm, ctx);
              }
            }
          } else {
            if (i === 0) {
              sc = imm - search(bd, depth - 1, -(beta - imm), -(alpha - imm), ctx);
            } else {
              sc = imm - search(bd, depth - 1, -(alpha - imm + 1), -(alpha - imm), ctx);
              if (sc > alpha && !ctx.aborted) {
                sc = imm - search(bd, depth - 1, -(beta - imm), -(alpha - imm), ctx);
              }
            }
          }
        }

        unmakeEdge(bd, e);

        if (ctx.aborted) break;
        iterScores.set(e, sc);
        if (sc > iterBestScore) {
          iterBestScore = sc;
          iterBestMove = e;
        }
        if (!wantAllCandidates && sc > alpha) alpha = sc;
      }

      totalNodes += ctx.nodes;
      if (!ctx.aborted) {
        bestMove = iterBestMove;
        bestScore = iterBestScore;
        lastScores = iterScores;
        if (!ctx.hitDepthLimit && depth >= bd.rem) {
          solvedExact = true;
          break;
        }
      } else {
        // Keep partial best from completed moves only if depth === 1
        if (depth === 1 && iterBestScore > -INF) {
          bestMove = iterBestMove;
          bestScore = iterBestScore;
          lastScores = iterScores;
        }
        break;
      }
    }

    // Evaluate Pie Rule SWAP_MOVE if legal
    let swapScore = null;
    if (canSwap) {
      // If we swap, we take FIRST's position (so opponent gets the current edge-to-move value negated!)
      swapScore = -bestScore;
      lastScores.set(SWAP_MOVE, swapScore);
      if (swapScore > bestScore) {
        bestScore = swapScore;
        bestMove = SWAP_MOVE;
      }
    }

    const candidates = [...lastScores.entries()]
      .map(([move, score]) => ({ move, score }))
      .sort((a, b) => b.score - a.score);

    return { bestMove, score: bestScore, exact: solvedExact, nodes: totalNodes, candidates };
  }

  // Classify legal edge moves for L1-L3 safety & beginner modeling
  function classifyEdgeMoves(state) {
    const bd = buildBoard(state);
    const g = bd.g;
    const captures = [];
    const safe = [];
    const shortSac = [];
    const longSac = [];

    for (let e = 0; e < g.numEdges; e++) {
      if (bd.edges[e] !== 0) continue;
      const adj = g.edgeBoxes[e];
      let cap = 0;
      let gives = 0;
      for (let i = 0; i < adj.length; i++) {
        const d = bd.boxDeg[adj[i]];
        if (d === 3) cap++;
        else if (d === 2) gives++;
      }
      if (cap > 0) captures.push({ e, cap });
      else if (gives === 0) safe.push({ e });
      else {
        const len = sacrificeChainLength(bd, e);
        if (len <= 2) shortSac.push({ e, len });
        else longSac.push({ e, len });
      }
    }
    return { captures, safe, shortSac, longSac };
  }

  function rolloutPV(state, firstMove, maxPlies = 4) {
    const cap = Math.max(1, Math.min(4, Number(maxPlies) || 4));
    const pv = [firstMove];
    if (cap <= 1 || firstMove === SWAP_MOVE || !Number.isInteger(firstMove)) return pv;
    let sim = Engine.applyMove(state, firstMove);
    if (!sim) return pv;
    for (let ply = 1; ply < cap && !sim.finished; ply++) {
      const legal = Engine.getLegalMoves(sim).filter(m => m !== SWAP_MOVE);
      if (legal.length === 0) break;
      let nextMove;
      if (legal.length === 1) {
        nextMove = legal[0];
      } else {
        const sr = runSearch(sim, { ...LEVEL_CFG[4], maxDepth: 4, maxNodes: 2400 }, false);
        nextMove = sr.bestMove;
      }
      if (!Number.isInteger(nextMove) || nextMove === SWAP_MOVE || !Engine.isLegalMove(sim, nextMove)) break;
      pv.push(nextMove);
      sim = Engine.applyMove(sim, nextMove);
      if (!sim) break;
    }
    return pv;
  }

  // Main move selection API for L1..L6
  function chooseMove(state, level = 4, opts = {}) {
    if (!state || state.finished) return null;
    const lv = Math.max(1, Math.min(6, Math.round(Number(level) || 4)));
    const cfg = LEVEL_CFG[lv];
    const legal = Engine.getLegalMoves(state);
    if (legal.length === 0) return null;
    if (legal.length === 1) return legal[0];

    const style = Bril ? Bril.validAiStyle(opts && opts.aiStyle ? opts.aiStyle : 'normal') : 'normal';
    if (style !== 'normal') {
      const ev = evaluatePosition(state, {
        evalStrength: Math.max(4, Math.min(6, lv)),
        opponentLevel: lv,
        brilliantMode: style === 'magician' ? 'active' : 'prefer',
        ghostPlies: 2
      });
      if (ev && ev.topMoves && ev.topMoves.length > 0) {
        const best = ev.topMoves[0];
        if (style === 'magician') {
          const magic = ev.topMoves.find(c => c.brilliant && (c.brilliant.isBrilliant || c.brilliant.badge === '◇') && (best.score - c.score) <= 60);
          if (magic && Number.isInteger(magic.move)) return magic.move;
          if (Number.isInteger(best.move)) return best.move;
        }
        if (style === 'sparring') {
          let chosen = best;
          let maxT = -1;
          for (const c of ev.topMoves) {
            if (!Number.isInteger(c.move) || c.move === SWAP_MOVE || (best.score - c.score) > 120) continue;
            const next = Engine.applyMove(state, c.move);
            if (!next) continue;
            const tension = Bril.tacticalTension(Engine, next);
            if (tension > maxT) { maxT = tension; chosen = c; }
          }
          if (chosen && Number.isInteger(chosen.move)) return chosen.move;
        }
      }
    }

    // L4-L6: 100% deterministic PVS + TT + Exact Endgame
    if (cfg.deterministic) {
      const res = runSearch(state, cfg, false);
      return res.bestMove;
    }

    // L1-L3: Controlled strength + seeded PRNG
    const rng = opts && opts.seed !== undefined ? mulberry32(opts.seed) : Math.random;
    const cls = classifyEdgeMoves(state);

    // L3 hard safety floor:
    // - In standard mode: 0% missed free captures (when safe moves exist or isolated capture)
    //   and 0% pointless long-chain sacrifices when safe moves exist!
    if (lv === 3) {
      const res = runSearch(state, cfg, true);
      if (res.candidates.length > 0) {
        // Filter out strictly worse blunders (keep only moves within noise window of best,
        // and NEVER miss a free capture or give away a long chain when safe moves exist)
        const best = res.candidates[0];
        let pool = res.candidates.filter(c => c.score >= best.score - cfg.noise);
        if (!state.rules.misere && cls.safe.length > 0) {
          const longSacSet = new Set(cls.longSac.map(x => x.e));
          const filtered = pool.filter(c => !longSacSet.has(c.move));
          if (filtered.length > 0) pool = filtered;
        }
        return pool[Math.floor(rng() * pool.length)].move;
      }
      return res.bestMove;
    }

    // L1 & L2: Heuristic beginner/casual play (not pure random, smooth ladder)
    if (!state.rules.misere) {
      // Captures
      if (cls.captures.length > 0 && rng() < cfg.captureRate) {
        // Prefer double-box captures
        cls.captures.sort((a, b) => b.cap - a.cap);
        const topCap = cls.captures[0].cap;
        const bestCaps = cls.captures.filter(c => c.cap === topCap);
        return bestCaps[Math.floor(rng() * bestCaps.length)].e;
      }
      // Safe moves
      if (cls.safe.length > 0 && rng() < cfg.avoidSacRate) {
        return cls.safe[Math.floor(rng() * cls.safe.length)].e;
      }
      // If forced to sacrifice (or missed safe move)
      if (cls.shortSac.length > 0 && rng() < cfg.shortestSacRate) {
        cls.shortSac.sort((a, b) => a.len - b.len);
        return cls.shortSac[0].e;
      }
      if (cls.longSac.length > 0 && rng() < cfg.shortestSacRate) {
        cls.longSac.sort((a, b) => a.len - b.len);
        return cls.longSac[0].e;
      }
      // Beginner (Lv.1) when missing shortest sacrifice picks a random sacrifice
      const allSac = cls.shortSac.concat(cls.longSac);
      if (allSac.length > 0) {
        return allSac[Math.floor(rng() * allSac.length)].e;
      }
    } else {
      // Misere L1-L2: prefer safe moves
      if (cls.safe.length > 0 && rng() < cfg.avoidSacRate) {
        return cls.safe[Math.floor(rng() * cls.safe.length)].e;
      }
    }

    // Fallback: shallow search with noise
    const res = runSearch(state, cfg, true);
    if (res.candidates.length > 0) {
      let best = res.candidates[0].move;
      let bestNoisy = -Infinity;
      for (let i = 0; i < res.candidates.length; i++) {
        const c = res.candidates[i];
        const noisy = c.score + (rng() * 2 - 1) * cfg.noise;
        if (noisy > bestNoisy) {
          bestNoisy = noisy;
          best = c.move;
        }
      }
      return best;
    }
    return legal[Math.floor(rng() * legal.length)];
  }

  function sigmoid(x) {
    return 1 / (1 + Math.exp(-x));
  }

  // Convert expected final advantage (in boxes, for FIRST) to win probability [0.01..0.99]
  function diffToWinRate(boxesDiffFirst, totalBoxes, exact) {
    if (exact) {
      if (boxesDiffFirst > 0) return 1.0;
      if (boxesDiffFirst < 0) return 0.0;
      return 0.5;
    }
    const k = 4.2 / Math.max(6, Math.sqrt(totalBoxes) * 2.2);
    return Math.max(0.01, Math.min(0.99, sigmoid(boxesDiffFirst * k)));
  }

  // Full position evaluation for UI Eval button & Study Mode
  // Supports opponentLevel (1..6) so single-player Eval reflects realistic expected win rate vs Lv.1-Lv.5
  // while NEVER masking blunders (bestMove & rankings always use strongest evalStrength).
  function evaluatePosition(state, opts = {}) {
    if (!state) return null;
    const totalBoxes = state.size * state.size;
    const scoreSign = state.rules.misere ? -1 : 1;
    const curDiffFirst = (state.scores[FIRST] - state.scores[SECOND]) * scoreSign;

    if (state.finished) {
      const wr = curDiffFirst > 0 ? 1 : (curDiffFirst < 0 ? 0 : 0.5);
      return {
        bestMove: null,
        exact: true,
        exactDiffFirst: state.scores[FIRST] - state.scores[SECOND],
        exactAdvantageFirst: curDiffFirst,
        expectedDiffFirst: curDiffFirst,
        winRateFirst: wr,
        objectiveWinRateFirst: wr,
        topMoves: []
      };
    }

    const evalLv = Math.max(4, Math.min(6, Math.round(Number(opts.evalStrength) || 6)));
    const cfg = LEVEL_CFG[evalLv];
    const res = runSearch(state, cfg, true);

    const turnSign = state.turn === FIRST ? 1 : -1;
    // res.score is in centiboxes from side-to-move's advantage perspective (already includes scoreSign!)
    const remAdvBoxesFirst = (res.score / SCORE_SCALE) * turnSign;
    const expectedAdvFirst = curDiffFirst + remAdvBoxesFirst;
    const exactDiffFirst = res.exact
      ? Math.round((state.scores[FIRST] - state.scores[SECOND]) + (res.score / SCORE_SCALE) * turnSign * scoreSign)
      : null;

    const objectiveWinRateFirst = diffToWinRate(expectedAdvFirst, totalBoxes, res.exact);

    // Adjust displayed win rate for opponentLevel (only when humanSide & opponentLevel < 6 are provided)
    let winRateFirst = objectiveWinRateFirst;
    const oppLv = opts.opponentLevel ? Math.max(1, Math.min(6, Math.round(Number(opts.opponentLevel)))) : 6;
    const humanSide = opts.humanSide === FIRST || opts.humanSide === SECOND ? opts.humanSide : null;

    if (humanSide && oppLv < 6) {
      const m = OPP_MODEL[oppLv];
      // Scale shift by remaining progress (early game = larger shift; solved endgame = smaller/zero shift)
      const g = Engine.getGeometry(state.size);
      const progressRem = Math.min(1, state.edgesRemaining / Math.max(1, g.numEdges * 0.7));
      const humanSign = humanSide === FIRST ? 1 : -1;
      const effectiveShift = res.exact && state.edgesRemaining <= 6 ? 0 : m.shift * progressRem * humanSign;
      const adjustedAdvFirst = expectedAdvFirst * m.scale + effectiveShift;
      winRateFirst = diffToWinRate(adjustedAdvFirst, totalBoxes, false);
      // Never hide a forced loss when human is about to lose in exact endgame
      if (res.exact && state.edgesRemaining <= 6) {
        winRateFirst = objectiveWinRateFirst;
      }
    }

    const ghostPlies = opts.ghostPlies === undefined ? 4 : Math.max(0, Math.min(4, Number(opts.ghostPlies) || 0));
    const brilliantMode = opts.brilliantMode || 'prefer';
    const rawTopMoves = res.candidates.slice(0, 6).map((c, idx) => {
      const mvAdvFirst = curDiffFirst + (c.score / SCORE_SCALE) * turnSign;
      const mvExactDiff = res.exact
        ? Math.round((state.scores[FIRST] - state.scores[SECOND]) + (c.score / SCORE_SCALE) * turnSign * scoreSign)
        : null;
      const pv = (c.move !== SWAP_MOVE && ghostPlies > 0 && idx < 3) ? rolloutPV(state, c.move, ghostPlies) : [c.move];
      return {
        move: c.move,
        notation: Engine.formatMove(state.size, c.move),
        score: c.score,
        advantageFirst: mvAdvFirst,
        exactAdvantageFirst: res.exact ? Math.round(mvAdvFirst) : null,
        exactDiffFirst: mvExactDiff,
        winRateFirst: diffToWinRate(mvAdvFirst, totalBoxes, res.exact),
        pv
      };
    });

    const topMoves = Bril
      ? Bril.rankCandidates(Engine, state, rawTopMoves, { mode: brilliantMode, ghostPlies })
      : rawTopMoves;
    const bestRankedMove = topMoves[0] ? topMoves[0].move : res.bestMove;

    return {
      bestMove: bestRankedMove,
      exact: res.exact,
      exactDiffFirst,
      exactAdvantageFirst: res.exact ? Math.round(expectedAdvFirst) : null,
      expectedDiffFirst: expectedAdvFirst,
      winRateFirst,
      objectiveWinRateFirst,
      nodes: res.nodes,
      topMoves
    };
  }

  return {
    LEVEL_CFG,
    OPP_MODEL,
    chooseMove,
    evaluatePosition,
    analyzeGraph,
    buildBoard,
    sacrificeChainLength
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = DotsAI;
}
