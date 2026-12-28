'use strict';

// Dots and Boxes (點格棋) Pure Core Engine
// Supports 3x3 / 4x4 / 5x5 / 6x6 boards, Standard / Icelandic / Cross openings,
// Forced Extra-Turn / Alternating turns, Standard / Misere (Anti-Dots), Pie Rule,
// D4 symmetry transforms, lossless position codes, and flexible move-list import/export.

const DotsEngine = (() => {
  const FIRST = 1;
  const SECOND = 2;
  const SWAP_MOVE = -1;
  const COLS = 'ABCDEFG';

  const VALID_SIZES = [3, 4, 5, 6];
  const VALID_OPENINGS = ['standard', 'icelandic', 'cross'];

  const DEFAULT_RULES = Object.freeze({
    size: 5,
    opening: 'standard',
    extraTurn: true,
    misere: false,
    pieRule: false
  });

  const RULE_PRESETS = Object.freeze({
    standard: Object.freeze({ size: 5, opening: 'standard', extraTurn: true, misere: false, pieRule: false }),
    icelandic: Object.freeze({ size: 5, opening: 'icelandic', extraTurn: true, misere: false, pieRule: true }),
    quick3: Object.freeze({ size: 3, opening: 'standard', extraTurn: true, misere: false, pieRule: false }),
    misere: Object.freeze({ size: 5, opening: 'standard', extraTurn: true, misere: true, pieRule: false }),
    alternating: Object.freeze({ size: 5, opening: 'standard', extraTurn: false, misere: false, pieRule: false })
  });

  function otherPlayer(p) {
    return p === FIRST ? SECOND : FIRST;
  }

  function normalizeRules(raw) {
    const r = raw && typeof raw === 'object' ? raw : DEFAULT_RULES;
    const size = VALID_SIZES.includes(Number(r.size)) ? Number(r.size) : DEFAULT_RULES.size;
    const opening = VALID_OPENINGS.includes(r.opening) ? r.opening : DEFAULT_RULES.opening;
    const extraTurn = r.extraTurn === undefined ? DEFAULT_RULES.extraTurn : Boolean(r.extraTurn);
    const misere = r.misere === undefined ? DEFAULT_RULES.misere : Boolean(r.misere);
    const pieRule = r.pieRule === undefined ? DEFAULT_RULES.pieRule : Boolean(r.pieRule);
    return { size, opening, extraTurn, misere, pieRule };
  }

  function rulesEqual(a, b) {
    const x = normalizeRules(a);
    const y = normalizeRules(b);
    return x.size === y.size &&
      x.opening === y.opening &&
      x.extraTurn === y.extraTurn &&
      x.misere === y.misere &&
      x.pieRule === y.pieRule;
  }

  function rulesKey(raw) {
    const r = normalizeRules(raw);
    const op = r.opening === 'icelandic' ? 'ice' : r.opening === 'cross' ? 'crs' : 'std';
    return `${r.size}x${r.size}-${op}-${r.extraTurn ? 'ext' : 'alt'}-${r.misere ? 'mis' : 'nor'}-${r.pieRule ? 'pie' : 'nop'}`;
  }

  function parseRulesKey(key) {
    if (typeof key !== 'string') return null;
    const m = /^([3-6])x([3-6])-(std|ice|crs)-(ext|alt)-(nor|mis)-(nop|pie)$/.exec(key.trim());
    if (!m || m[1] !== m[2]) return null;
    return {
      size: Number(m[1]),
      opening: m[3] === 'ice' ? 'icelandic' : m[3] === 'crs' ? 'cross' : 'standard',
      extraTurn: m[4] === 'ext',
      misere: m[5] === 'mis',
      pieRule: m[6] === 'pie'
    };
  }

  function detectPreset(raw) {
    const r = normalizeRules(raw);
    for (const [id, preset] of Object.entries(RULE_PRESETS)) {
      if (rulesEqual(r, preset)) return id;
    }
    return 'custom';
  }

  // Precomputed board geometry cache per size N (3..6)
  const GEOM_CACHE = new Map();

  function getGeometry(size) {
    const N = VALID_SIZES.includes(Number(size)) ? Number(size) : 5;
    if (GEOM_CACHE.has(N)) return GEOM_CACHE.get(N);

    const numH = (N + 1) * N;
    const numV = N * (N + 1);
    const numEdges = numH + numV;
    const numBoxes = N * N;

    const edgeBoxes = new Array(numEdges);
    const edgeInfo = new Array(numEdges);
    const boxEdges = new Array(numBoxes);

    for (let br = 0; br < N; br++) {
      for (let bc = 0; bc < N; bc++) {
        const b = br * N + bc;
        const top = br * N + bc;
        const bottom = (br + 1) * N + bc;
        const left = numH + br * (N + 1) + bc;
        const right = numH + br * (N + 1) + (bc + 1);
        boxEdges[b] = [top, right, bottom, left];
      }
    }

    for (let r = 0; r <= N; r++) {
      for (let c = 0; c < N; c++) {
        const e = r * N + c;
        const boxes = [];
        if (r > 0) boxes.push((r - 1) * N + c);
        if (r < N) boxes.push(r * N + c);
        edgeBoxes[e] = boxes;
        edgeInfo[e] = {
          index: e,
          dir: 'H',
          r,
          c,
          r1: r, c1: c,
          r2: r, c2: c + 1,
          notation: `${COLS[c]}${r + 1}-${COLS[c + 1]}${r + 1}`
        };
      }
    }

    for (let r = 0; r < N; r++) {
      for (let c = 0; c <= N; c++) {
        const e = numH + r * (N + 1) + c;
        const boxes = [];
        if (c > 0) boxes.push(r * N + (c - 1));
        if (c < N) boxes.push(r * N + c);
        edgeBoxes[e] = boxes;
        edgeInfo[e] = {
          index: e,
          dir: 'V',
          r,
          c,
          r1: r, c1: c,
          r2: r + 1, c2: c,
          notation: `${COLS[c]}${r + 1}-${COLS[c]}${r + 2}`
        };
      }
    }

    // D4 symmetry transforms (8 dihedral symmetries of the N x N grid)
    function transformDot(r, c, sym) {
      let nr = r, nc = c;
      if (sym & 4) {
        // Horizontal reflection
        nc = N - nc;
      }
      const rot = sym & 3;
      for (let k = 0; k < rot; k++) {
        const tr = nc;
        const tc = N - nr;
        nr = tr;
        nc = tc;
      }
      return [nr, nc];
    }

    const d4EdgeMaps = [];
    const d4BoxMaps = [];
    for (let sym = 0; sym < 8; sym++) {
      const eMap = new Int16Array(numEdges);
      for (let e = 0; e < numEdges; e++) {
        const info = edgeInfo[e];
        const [nr1, nc1] = transformDot(info.r1, info.c1, sym);
        const [nr2, nc2] = transformDot(info.r2, info.c2, sym);
        const minR = Math.min(nr1, nr2);
        const minC = Math.min(nc1, nc2);
        if (nr1 === nr2) {
          eMap[e] = minR * N + minC;
        } else {
          eMap[e] = numH + minR * (N + 1) + minC;
        }
      }
      const bMap = new Int16Array(numBoxes);
      for (let br = 0; br < N; br++) {
        for (let bc = 0; bc < N; bc++) {
          const [rA, cA] = transformDot(br, bc, sym);
          const [rB, cB] = transformDot(br + 1, bc + 1, sym);
          const nbr = Math.min(rA, rB);
          const nbc = Math.min(cA, cB);
          bMap[br * N + bc] = nbr * N + nbc;
        }
      }
      d4EdgeMaps.push(eMap);
      d4BoxMaps.push(bMap);
    }

    const geom = {
      size: N,
      numH,
      numV,
      numEdges,
      numBoxes,
      edgeBoxes,
      edgeInfo,
      boxEdges,
      d4EdgeMaps,
      d4BoxMaps
    };
    GEOM_CACHE.set(N, geom);
    return geom;
  }

  function openingEdgesFor(rules) {
    const r = normalizeRules(rules);
    const N = r.size;
    const g = getGeometry(N);
    const list = [];
    if (r.opening === 'icelandic') {
      // All outer perimeter edges
      for (let c = 0; c < N; c++) {
        list.push(c); // top row r=0
        list.push(N * N + c); // bottom row r=N
      }
      for (let row = 0; row < N; row++) {
        list.push(g.numH + row * (N + 1)); // left col c=0
        list.push(g.numH + row * (N + 1) + N); // right col c=N
      }
    } else if (r.opening === 'cross') {
      // D4-symmetric non-scoring cross spokes
      if (N % 2 === 0) {
        const h = N >> 1;
        // Central 4 spokes radiating from center dot (h, h)
        list.push(h * N + (h - 1));
        list.push(h * N + h);
        list.push(g.numH + (h - 1) * (N + 1) + h);
        list.push(g.numH + h * (N + 1) + h);
        if (N >= 6) {
          // Extend one more step symmetrically
          list.push(h * N + (h - 2));
          list.push(h * N + (h + 1));
          list.push(g.numH + (h - 2) * (N + 1) + h);
          list.push(g.numH + (h + 1) * (N + 1) + h);
        }
      } else {
        const m = (N - 1) >> 1;
        // 4 outer midpoint edges
        list.push(0 * N + m);
        list.push(N * N + m);
        list.push(g.numH + m * (N + 1) + 0);
        list.push(g.numH + m * (N + 1) + N);
        if (N >= 5) {
          // 4 inner parallel edges one step inward (0 boxes completed, 100% D4 symmetric)
          list.push(1 * N + m);
          list.push((N - 1) * N + m);
          list.push(g.numH + m * (N + 1) + 1);
          list.push(g.numH + m * (N + 1) + (N - 1));
        }
      }
    }
    return list;
  }

  function computeWinner(scores, rules) {
    const s1 = scores[FIRST];
    const s2 = scores[SECOND];
    if (s1 === s2) return 0;
    if (rules.misere) {
      return s1 < s2 ? FIRST : SECOND;
    }
    return s1 > s2 ? FIRST : SECOND;
  }

  function createInitialState(rawRules) {
    const rules = normalizeRules(rawRules);
    const g = getGeometry(rules.size);
    const edges = new Uint8Array(g.numEdges);
    const boxes = new Uint8Array(g.numBoxes);
    const pre = openingEdgesFor(rules);
    for (let i = 0; i < pre.length; i++) {
      edges[pre[i]] = 3; // neutral pre-drawn
    }
    const edgesRemaining = g.numEdges - pre.length;
    return {
      rules,
      size: rules.size,
      edges,
      boxes,
      scores: [0, 0, 0],
      turn: FIRST,
      ply: 0,
      edgesRemaining,
      finished: edgesRemaining === 0,
      winner: 0,
      pieUsed: false,
      lastMove: null,
      history: []
    };
  }

  function cloneState(st) {
    return {
      rules: { ...st.rules },
      size: st.size,
      edges: new Uint8Array(st.edges),
      boxes: new Uint8Array(st.boxes),
      scores: [0, st.scores[FIRST], st.scores[SECOND]],
      turn: st.turn,
      ply: st.ply,
      edgesRemaining: st.edgesRemaining,
      finished: st.finished,
      winner: st.winner,
      pieUsed: st.pieUsed,
      lastMove: st.lastMove ? { ...st.lastMove, scoredBoxes: st.lastMove.scoredBoxes.slice() } : null,
      history: st.history.map(h => ({ ...h, scoredBoxes: h.scoredBoxes.slice() }))
    };
  }

  function canPieSwap(st) {
    return Boolean(st && !st.finished && st.rules.pieRule && st.ply === 1 && !st.pieUsed && st.turn === SECOND);
  }

  function isLegalMove(st, move) {
    if (!st || st.finished) return false;
    if (move === SWAP_MOVE) return canPieSwap(st);
    if (!Number.isInteger(move)) return false;
    if (move < 0 || move >= st.edges.length) return false;
    return st.edges[move] === 0;
  }

  function getLegalMoves(st) {
    if (!st || st.finished) return [];
    const moves = [];
    if (canPieSwap(st)) moves.push(SWAP_MOVE);
    for (let e = 0; e < st.edges.length; e++) {
      if (st.edges[e] === 0) moves.push(e);
    }
    return moves;
  }

  function formatMove(size, move) {
    if (move === SWAP_MOVE) return 'SWAP';
    const g = getGeometry(size);
    if (!Number.isInteger(move) || move < 0 || move >= g.numEdges) return '?';
    return g.edgeInfo[move].notation;
  }

  function parseMove(size, token) {
    if (token === SWAP_MOVE) return SWAP_MOVE;
    if (typeof token === 'number' && Number.isInteger(token)) {
      const g = getGeometry(size);
      return token >= 0 && token < g.numEdges ? token : null;
    }
    const s = String(token || '').trim().toUpperCase();
    if (!s) return null;
    if (s === 'SWAP' || s === 'PIE') return SWAP_MOVE;
    const g = getGeometry(size);
    const N = g.size;

    // Dot-pair notation: A1-B1 or B1-A1 or A1B1
    const mPair = /^([A-G])([1-7])[-–—]?([A-G])([1-7])$/.exec(s);
    if (mPair) {
      const c1 = COLS.indexOf(mPair[1]);
      const r1 = Number(mPair[2]) - 1;
      const c2 = COLS.indexOf(mPair[3]);
      const r2 = Number(mPair[4]) - 1;
      if (r1 < 0 || r1 > N || r2 < 0 || r2 > N || c1 < 0 || c1 > N || c2 < 0 || c2 > N) return null;
      const dr = Math.abs(r1 - r2);
      const dc = Math.abs(c1 - c2);
      if (dr + dc !== 1) return null;
      const minR = Math.min(r1, r2);
      const minC = Math.min(c1, c2);
      if (dr === 0) return minR * N + minC;
      return g.numH + minR * (N + 1) + minC;
    }

    // Explicit H r,c or V r,c (0-based)
    const mHV = /^([HV])(\d+)[,:](\d+)$/.exec(s);
    if (mHV) {
      const r = Number(mHV[2]);
      const c = Number(mHV[3]);
      if (mHV[1] === 'H') {
        if (r >= 0 && r <= N && c >= 0 && c < N) return r * N + c;
      } else {
        if (r >= 0 && r < N && c >= 0 && c <= N) return g.numH + r * (N + 1) + c;
      }
      return null;
    }

    // Numeric edge index E12 or raw integer string
    const mIdx = /^E?(\d+)$/.exec(s);
    if (mIdx) {
      const idx = Number(mIdx[1]);
      if (idx >= 0 && idx < g.numEdges) return idx;
    }
    return null;
  }

  function applyMove(st, move) {
    if (!isLegalMove(st, move)) return null;
    const next = cloneState(st);
    const player = next.turn;
    const prevTurn = st.turn;
    const prevPieUsed = st.pieUsed;

    if (move === SWAP_MOVE) {
      // Swap colors of all drawn non-neutral edges & boxes & scores; turn returns to FIRST
      for (let e = 0; e < next.edges.length; e++) {
        if (next.edges[e] === FIRST) next.edges[e] = SECOND;
        else if (next.edges[e] === SECOND) next.edges[e] = FIRST;
      }
      for (let b = 0; b < next.boxes.length; b++) {
        if (next.boxes[b] === FIRST) next.boxes[b] = SECOND;
        else if (next.boxes[b] === SECOND) next.boxes[b] = FIRST;
      }
      const tmp = next.scores[FIRST];
      next.scores[FIRST] = next.scores[SECOND];
      next.scores[SECOND] = tmp;
      next.pieUsed = true;
      next.turn = FIRST;
      next.ply += 1;
      const rec = {
        move: SWAP_MOVE,
        player,
        scoredBoxes: [],
        extraTurn: false,
        isSwap: true,
        notation: 'SWAP',
        prevTurn,
        prevPieUsed
      };
      next.lastMove = rec;
      next.history.push(rec);
      return next;
    }

    const g = getGeometry(next.size);
    next.edges[move] = player;
    next.edgesRemaining -= 1;

    const adj = g.edgeBoxes[move];
    const scoredBoxes = [];
    for (let i = 0; i < adj.length; i++) {
      const b = adj[i];
      if (next.boxes[b] !== 0) continue;
      const be = g.boxEdges[b];
      if (next.edges[be[0]] && next.edges[be[1]] && next.edges[be[2]] && next.edges[be[3]]) {
        next.boxes[b] = player;
        next.scores[player] += 1;
        scoredBoxes.push(b);
      }
    }

    const extraTurn = scoredBoxes.length > 0 && next.rules.extraTurn && next.edgesRemaining > 0;
    next.ply += 1;
    if (next.edgesRemaining === 0) {
      next.finished = true;
      next.winner = computeWinner(next.scores, next.rules);
    } else if (!extraTurn) {
      next.turn = otherPlayer(player);
    }

    const rec = {
      move,
      player,
      scoredBoxes,
      extraTurn,
      isSwap: false,
      notation: g.edgeInfo[move].notation,
      prevTurn,
      prevPieUsed
    };
    next.lastMove = rec;
    next.history.push(rec);
    return next;
  }

  function undoMove(st) {
    if (!st || !st.history || st.history.length === 0) return null;
    const prev = cloneState(st);
    const rec = prev.history.pop();
    prev.ply -= 1;
    prev.finished = false;
    prev.winner = 0;
    prev.turn = rec.prevTurn;
    prev.pieUsed = rec.prevPieUsed;

    if (rec.isSwap) {
      for (let e = 0; e < prev.edges.length; e++) {
        if (prev.edges[e] === FIRST) prev.edges[e] = SECOND;
        else if (prev.edges[e] === SECOND) prev.edges[e] = FIRST;
      }
      for (let b = 0; b < prev.boxes.length; b++) {
        if (prev.boxes[b] === FIRST) prev.boxes[b] = SECOND;
        else if (prev.boxes[b] === SECOND) prev.boxes[b] = FIRST;
      }
      const tmp = prev.scores[FIRST];
      prev.scores[FIRST] = prev.scores[SECOND];
      prev.scores[SECOND] = tmp;
    } else {
      prev.edges[rec.move] = 0;
      prev.edgesRemaining += 1;
      for (let i = 0; i < rec.scoredBoxes.length; i++) {
        const b = rec.scoredBoxes[i];
        prev.boxes[b] = 0;
        prev.scores[rec.player] -= 1;
      }
    }
    prev.lastMove = prev.history.length ? { ...prev.history[prev.history.length - 1], scoredBoxes: prev.history[prev.history.length - 1].scoredBoxes.slice() } : null;
    return prev;
  }

  function replayMoves(moves, rawRules, startState) {
    let st = startState ? cloneState(startState) : createInitialState(rawRules);
    if (!Array.isArray(moves)) return null;
    for (let i = 0; i < moves.length; i++) {
      const m = typeof moves[i] === 'number' ? moves[i] : parseMove(st.size, moves[i]);
      if (m === null) return null;
      st = applyMove(st, m);
      if (!st) return null;
    }
    return st;
  }

  // Transform a state by D4 symmetry sym (0..7)
  function transformState(st, sym) {
    const g = getGeometry(st.size);
    const eMap = g.d4EdgeMaps[sym & 7];
    const bMap = g.d4BoxMaps[sym & 7];
    const out = cloneState(st);
    out.edges.fill(0);
    out.boxes.fill(0);
    for (let e = 0; e < g.numEdges; e++) {
      out.edges[eMap[e]] = st.edges[e];
    }
    for (let b = 0; b < g.numBoxes; b++) {
      out.boxes[bMap[b]] = st.boxes[b];
    }
    out.history = [];
    out.lastMove = null;
    return out;
  }

  // Pack 2-bit values into hex string
  function pack2Bits(arr) {
    let hex = '';
    for (let i = 0; i < arr.length; i += 2) {
      const a = arr[i] & 3;
      const b = i + 1 < arr.length ? (arr[i + 1] & 3) : 0;
      hex += ((a << 2) | b).toString(16);
    }
    return hex;
  }

  function unpack2Bits(hex, len) {
    const expectedChars = Math.ceil(len / 2);
    if (typeof hex !== 'string' || hex.length !== expectedChars || !/^[0-9a-f]+$/i.test(hex)) return null;
    const out = new Uint8Array(len);
    for (let i = 0; i < expectedChars; i++) {
      const nibble = parseInt(hex[i], 16);
      out[i * 2] = (nibble >> 2) & 3;
      if (i * 2 + 1 < len) out[i * 2 + 1] = nibble & 3;
    }
    return out;
  }

  // Encode/decode lossless position code:
  // DAB1|<rulesKey>|<turn>|<pieUsed:0|1>|<ply>|<edgeHex>|<boxHex>
  function encodePosition(st) {
    return `DAB1|${rulesKey(st.rules)}|${st.turn}|${st.pieUsed ? 1 : 0}|${st.ply}|${pack2Bits(st.edges)}|${pack2Bits(st.boxes)}`;
  }

  function decodePosition(code) {
    if (typeof code !== 'string') return null;
    const parts = code.trim().split('|');
    if (parts.length !== 7 || parts[0] !== 'DAB1') return null;
    const rules = parseRulesKey(parts[1]);
    if (!rules) return null;
    const turn = Number(parts[2]);
    if (turn !== FIRST && turn !== SECOND) return null;
    const pieUsed = parts[3] === '1';
    if (parts[3] !== '0' && parts[3] !== '1') return null;
    const ply = Number(parts[4]);
    if (!Number.isInteger(ply) || ply < 0 || ply > 512) return null;

    const g = getGeometry(rules.size);
    const edges = unpack2Bits(parts[5], g.numEdges);
    const boxes = unpack2Bits(parts[6], g.numBoxes);
    if (!edges || !boxes) return null;

    let rem = 0;
    for (let e = 0; e < g.numEdges; e++) {
      if (edges[e] === 0) rem++;
    }
    const scores = [0, 0, 0];
    for (let b = 0; b < g.numBoxes; b++) {
      if (boxes[b] > 2) return null;
      const be = g.boxEdges[b];
      const full = Boolean(edges[be[0]] && edges[be[1]] && edges[be[2]] && edges[be[3]]);
      if (boxes[b] !== 0) {
        if (!full) return null; // Claimed box must have all 4 edges drawn
        scores[boxes[b]] += 1;
      }
    }
    const finished = rem === 0;
    return {
      rules,
      size: rules.size,
      edges,
      boxes,
      scores,
      turn,
      ply,
      edgesRemaining: rem,
      finished,
      winner: finished ? computeWinner(scores, rules) : 0,
      pieUsed,
      lastMove: null,
      history: []
    };
  }

  // Export human-readable transcript (supports rules + optional start position + moves)
  function exportTranscript(st, startState) {
    const lines = [
      `[Game "Dots and Boxes"]`,
      `[Rules "${rulesKey(st.rules)}"]`
    ];
    if (startState) {
      lines.push(`[Setup "${encodePosition(startState)}"]`);
    }
    lines.push(`[Position "${encodePosition(st)}"]`);
    lines.push(`[Score "${st.scores[FIRST]}-${st.scores[SECOND]}"]`);
    const movesStr = st.history.map((h, i) => `${i + 1}.${h.notation}`).join(' ');
    if (movesStr) lines.push('', movesStr);
    return lines.join('\n');
  }

  // Flexible import: accepts raw DAB1 position code, full transcript, or bare move list
  function importTranscript(text, fallbackRules) {
    if (typeof text !== 'string' || !text.trim()) return null;
    const trimmed = text.trim();

    // Direct position code
    if (trimmed.startsWith('DAB1|') && !trimmed.includes('\n')) {
      const pos = decodePosition(trimmed);
      if (!pos) return null;
      return { state: pos, startState: cloneState(pos), rules: pos.rules, moves: [] };
    }

    let rules = normalizeRules(fallbackRules || DEFAULT_RULES);
    let setupState = null;
    let posState = null;
    const bodyLines = [];

    for (const rawLine of trimmed.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const mTag = /^\[(\w+)\s+"([^"]*)"\]$/.exec(line);
      if (mTag) {
        const key = mTag[1].toLowerCase();
        const val = mTag[2].trim();
        if (key === 'rules') {
          const parsed = parseRulesKey(val);
          if (parsed) rules = parsed;
        } else if (key === 'setup') {
          const decoded = decodePosition(val);
          if (!decoded) return null;
          setupState = decoded;
          rules = decoded.rules;
        } else if (key === 'position') {
          const decoded = decodePosition(val);
          if (decoded) posState = decoded;
        }
        continue;
      }
      if (line.startsWith('DAB1|')) {
        const decoded = decodePosition(line);
        if (!decoded) return null;
        posState = decoded;
        rules = decoded.rules;
        continue;
      }
      bodyLines.push(line);
    }

    const moveText = bodyLines.join(' ').trim();
    if (moveText) {
      const tokens = moveText
        .replace(/\(\+\d[^)]*\)/g, ' ')
        .split(/[\s,;]+/)
        .map(t => t.replace(/^\d+\.+/, '').trim())
        .filter(Boolean);
      const base = setupState ? cloneState(setupState) : createInitialState(rules);
      const parsedMoves = [];
      let cur = base;
      for (const tok of tokens) {
        const m = parseMove(cur.size, tok);
        if (m === null) return null;
        cur = applyMove(cur, m);
        if (!cur) return null;
        parsedMoves.push(m);
      }
      return { state: cur, startState: setupState, rules: cur.rules, moves: parsedMoves };
    }

    if (setupState) {
      return { state: cloneState(setupState), startState: cloneState(setupState), rules: setupState.rules, moves: [] };
    }
    if (posState) {
      return { state: cloneState(posState), startState: cloneState(posState), rules: posState.rules, moves: [] };
    }
    return null;
  }

  return {
    FIRST,
    SECOND,
    SWAP_MOVE,
    COLS,
    VALID_SIZES,
    VALID_OPENINGS,
    DEFAULT_RULES,
    RULE_PRESETS,
    otherPlayer,
    normalizeRules,
    rulesEqual,
    rulesKey,
    parseRulesKey,
    detectPreset,
    getGeometry,
    openingEdgesFor,
    computeWinner,
    createInitialState,
    cloneState,
    canPieSwap,
    isLegalMove,
    getLegalMoves,
    formatMove,
    parseMove,
    applyMove,
    undoMove,
    replayMoves,
    transformState,
    encodePosition,
    decodePosition,
    exportTranscript,
    importTranscript
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = DotsEngine;
}
