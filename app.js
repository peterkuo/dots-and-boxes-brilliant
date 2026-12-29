'use strict';

(() => {
  const Engine = typeof DotsEngine !== 'undefined' ? DotsEngine : window.DotsEngine;
  const Brilliant = typeof DotsBrilliant !== 'undefined' ? DotsBrilliant : window.DotsBrilliant;
  const AI = typeof DotsAI !== 'undefined' ? DotsAI : window.DotsAI;
  const Classics = typeof DotsClassics !== 'undefined' ? DotsClassics : window.DotsClassics;
  const P2P = typeof DotsP2P !== 'undefined' ? DotsP2P : {
    VALID_ASSIST: ['off', 'both', 'first', 'second'],
    sanitizeRoomCode: s => String(s || '').replace(/\D+/g, '').slice(0, 6),
    generateRoomCode: () => '0000',
    validatePacket: () => ({ ok: false, reason: 'offline' }),
    createRoom: null,
    joinRoom: null
  };
  const MSGS = typeof messages !== 'undefined' ? messages : (window.messages || {});
  const DETECT_LANG = typeof detectLanguage === 'function' ? detectLanguage : window.detectLanguage;
  const QR_FN = typeof QrEncode === 'function' ? QrEncode : (typeof window.QrEncode === 'function' ? window.QrEncode : null);

  const STORAGE_KEY = 'dots-and-boxes-brilliant-state-v1';
  const LANG_STORAGE_KEY = 'dots-and-boxes-brilliant-lang';
  const SCHEMA_VERSION = 1;
  const CANONICAL_URL = 'https://peterkuo.github.io/dots-and-boxes-brilliant/';
  const GAME_ID = 'dots-and-boxes-brilliant';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const TOAST_MS = 1800;
  const GHOST_NUMS = ['①', '②', '③', '④', '⑤', '⑥'];

  const $ = id => document.getElementById(id);

  // App state
  let rules = Engine.normalizeRules(Engine.DEFAULT_RULES);
  let startState = null; // non-null for custom setup / imported setup
  let state = Engine.createInitialState(rules);
  let redoStack = [];
  let mode = 'ai'; // 'ai' | 'local' | 'p2p' | 'study' | 'setup'
  let level = 4;
  let evalStrength = 6;
  let humanSide = Engine.FIRST;
  let evalOn = false;
  let lastEval = null;
  let aiStyle = 'magician'; // 'normal' | 'magician' | 'sparring'
  let brilliantMode = 'active'; // 'off' | 'prefer' | 'active' | 'romantic'
  let ghostPlies = 4; // 0 | 2 | 4
  let sparringAlert = false;
  let sparringLanded = false;
  let sparringHintStage = 0;
  let lastSparringAlertPly = -1;
  let assistMode = 'off'; // 'off' | 'both' | 'first' | 'second'
  let boardTheme = 'paper';
  let bgTheme = 'warm';
  let bgCustom = '#f4f1e8';
  let animOn = true;

  // R163 eye-care background presets & WCAG luminance derivation
  const BG_PRESETS = {
    warm: { bg: '#f4f1e8', surface: '#fbf9f4', surface2: '#ece7da', ink: '#2c2a26', muted: '#676258', line: '#d8d1c2', accent: '#38574a', accentHover: '#2c463b', danger: '#a63a3a', dark: false },
    parchment: { bg: '#dfd9cb', surface: '#e8e2d5', surface2: '#d5cebe', ink: '#27231e', muted: '#524b41', line: '#c4bba8', accent: '#355245', accentHover: '#283f35', danger: '#9b2c23', dark: false },
    sage: { bg: '#d3dfd4', surface: '#dfe9e0', surface2: '#c8d6c9', ink: '#1e2820', muted: '#465448', line: '#b4c6b6', accent: '#2c5540', accentHover: '#214130', danger: '#9b2c23', dark: false },
    slate: { bg: '#d4dce3', surface: '#e0e7ed', surface2: '#c8d2dc', ink: '#1d252d', muted: '#47535f', line: '#b2beca', accent: '#2b4f6e', accentHover: '#213e57', danger: '#9b2c23', dark: false },
    walnut: { bg: '#231f1b', surface: '#2e2923', surface2: '#3a332b', ink: '#f3ece0', muted: '#c2b6a3', line: '#4d443a', accent: '#7da68d', accentHover: '#6a937a', danger: '#e06c62', dark: true },
    charcoal: { bg: '#161918', surface: '#202523', surface2: '#2a312e', ink: '#eef1ed', muted: '#b1bbb5', line: '#3b4440', accent: '#7bb396', accentHover: '#669f82', danger: '#e06c62', dark: true }
  };
  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    const c = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  }
  function relLum([r, g, b]) {
    const f = c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function deriveCustomPalette(hex) {
    const rgb = hexToRgb(hex) || [244, 241, 232];
    const dark = relLum(rgb) < 0.32;
    const sh = d => rgbToHex(rgb[0] + d, rgb[1] + d, rgb[2] + d);
    return {
      bg: rgbToHex(...rgb),
      surface: sh(dark ? 14 : 11),
      surface2: sh(dark ? 26 : -14),
      ink: dark ? '#f2f0eb' : '#1f1d1a',
      muted: dark ? '#c2beb5' : '#4a4640',
      line: sh(dark ? 44 : -32),
      accent: dark ? '#7cb396' : '#2f5242',
      accentHover: dark ? '#679f82' : '#233f32',
      danger: dark ? '#e06c62' : '#a63a3a',
      dark
    };
  }
  function applyBgTheme(key, customHex) {
    const p = key === 'custom' ? deriveCustomPalette(customHex) : (BG_PRESETS[key] || BG_PRESETS.warm);
    const rs = document.documentElement.style;
    rs.setProperty('--bg', p.bg);
    rs.setProperty('--surface', p.surface);
    rs.setProperty('--surface-2', p.surface2);
    rs.setProperty('--ink', p.ink);
    rs.setProperty('--muted', p.muted);
    rs.setProperty('--line', p.line);
    rs.setProperty('--border', p.line);
    rs.setProperty('--accent', p.accent);
    rs.setProperty('--accent-hover', p.accentHover);
    rs.setProperty('--danger', p.danger);
    document.body.dataset.bgDark = p.dark ? '1' : '0';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', p.dark ? p.bg : p.accent);
    const picker = $('bgColorPicker');
    if (picker) picker.value = key === 'custom' ? p.bg : (BG_PRESETS[key]?.bg || '#f4f1e8');
    document.querySelectorAll('.bg-swatch').forEach(btn => {
      btn.setAttribute('aria-checked', String(btn.dataset.bgTheme === key));
    });
  }
  let animatedPly = -1;
  let aiTimer = null;

  // Study mode state
  let activeStudy = null;
  let studyMoves = [];
  let studyPly = 0;
  let studyAutoTimer = null;
  let studyGuess = false;
  let studyTakeoverBackup = null;
  let studyCat = 'all';

  // Setup mode state
  let setupState = null;

  // Online P2P state
  let p2pSession = null;
  let p2pRole = null; // 'host' | 'guest' | 'spectator'
  let p2pRoomCode = '';
  let p2pHostSide = Engine.FIRST;
  let p2pMatchId = '';
  let p2pSpectators = 0;
  let p2pDisconnected = false;
  let p2pPendingAssist = null;
  let p2pPendingUndo = null;
  let p2pResignedWinner = 0;
  let newGameConfirmTimer = null;
  let resignConfirmTimer = null;

  // Localization helper
  function getLang() {
    const sel = $('language');
    const v = sel ? sel.value : 'auto';
    if (v && v !== 'auto' && MSGS[v]) return v;
    return DETECT_LANG ? DETECT_LANG(navigator.languages, navigator.language) : 'en';
  }

  function t(key) {
    const lang = getLang();
    const pack = (MSGS && (MSGS[lang] || MSGS.en)) || {};
    return pack[key] || (MSGS && MSGS.en && MSGS.en[key]) || key;
  }

  function sideName(side) {
    return side === Engine.FIRST ? t('firstPlayer') : t('secondPlayer');
  }

  function sideInitial(side) {
    const lang = getLang();
    if (lang === 'zh-TW' || lang === 'zh-CN') return side === Engine.FIRST ? '先' : '後';
    return side === Engine.FIRST ? '1' : '2';
  }

  function showToast(msg, anchorEl) {
    const toast = $('appToast');
    if (!toast) return;
    toast.classList.remove('fading');
    toast.textContent = msg;
    try {
      if (toast.matches(':popover-open')) toast.hidePopover();
      toast.showPopover();
    } catch {
      toast.hidden = false;
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = Math.round((vw - toast.offsetWidth) / 2);
    let top = Math.round(vh - toast.offsetHeight - 28);
    if (anchorEl && anchorEl.getBoundingClientRect) {
      const r = anchorEl.getBoundingClientRect();
      left = Math.max(12, Math.min(vw - toast.offsetWidth - 12, Math.round(r.left + r.width / 2 - toast.offsetWidth / 2)));
      top = Math.max(12, Math.round(r.top - toast.offsetHeight - 8));
      if (top < 12) top = Math.min(vh - toast.offsetHeight - 12, Math.round(r.bottom + 8));
    }
    toast.style.left = left + 'px';
    toast.style.top = top + 'px';
    clearTimeout(toast._tid);
    clearTimeout(toast._fadeTid);
    toast._fadeTid = setTimeout(() => toast.classList.add('fading'), Math.max(0, TOAST_MS - 280));
    toast._tid = setTimeout(() => {
      try { toast.hidePopover(); } catch { toast.hidden = true; }
      toast.classList.remove('fading');
    }, TOAST_MS);
  }

  function copyText(text, anchorEl) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text)
        .then(() => showToast(t('copied'), anchorEl))
        .catch(() => fallbackCopy(text, anchorEl));
    } else {
      fallbackCopy(text, anchorEl);
    }
  }

  function fallbackCopy(text, anchorEl) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(t('copied'), anchorEl); } catch {}
    ta.remove();
  }

  function renderQR(container, text) {
    if (!container) return;
    container.innerHTML = '';
    if (typeof QR_FN !== 'function') return;
    try {
      const svg = QR_FN(text, 'svg', { ecc: 'medium', border: 2 });
      if (typeof svg === 'string' && svg.includes('<svg')) {
        container.innerHTML = svg;
      }
    } catch {}
  }

  // Persistence
  function saveLocal() {
    if (mode === 'p2p') return;
    try {
      const payload = {
        schemaVersion: SCHEMA_VERSION,
        rules,
        mode: mode === 'study' || mode === 'setup' ? 'ai' : mode,
        level,
        evalStrength,
        humanSide,
        aiStyle,
        brilliantMode,
        ghostPlies,
        sparringAlert,
        assistMode,
        boardTheme,
        bgTheme,
        bgCustom,
        animOn,
        startFen: startState ? Engine.encodePosition(startState) : null,
        moves: state.history.map(h => h.move)
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {}
  }

  function loadLocal() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!d || typeof d !== 'object' || Array.isArray(d)) {
        try { localStorage.removeItem(STORAGE_KEY); } catch {}
        return false;
      }
      const ver = Number(d.schemaVersion || 0);
      if (!Number.isFinite(ver) || ver < 0) {
        try { localStorage.removeItem(STORAGE_KEY); } catch {}
        return false;
      }
      rules = Engine.normalizeRules(d.rules && typeof d.rules === 'object' ? d.rules : Engine.DEFAULT_RULES);
      level = Math.max(1, Math.min(6, Number(d.level) || 4));
      evalStrength = Math.max(4, Math.min(6, Number(d.evalStrength) || 6));
      humanSide = d.humanSide === Engine.SECOND ? Engine.SECOND : Engine.FIRST;
      if (['normal', 'magician', 'sparring'].includes(d.aiStyle)) aiStyle = d.aiStyle;
      if (['off', 'prefer', 'active', 'romantic'].includes(d.brilliantMode)) brilliantMode = d.brilliantMode;
      if ([0, 2, 4].includes(Number(d.ghostPlies))) ghostPlies = Number(d.ghostPlies);
      if (typeof d.sparringAlert === 'boolean') sparringAlert = d.sparringAlert;
      assistMode = P2P.VALID_ASSIST.includes(d.assistMode) ? d.assistMode : 'off';
      if (['paper', 'sage', 'slate'].includes(d.boardTheme)) boardTheme = d.boardTheme;
      if (['warm', 'parchment', 'sage', 'slate', 'walnut', 'charcoal', 'custom'].includes(d.bgTheme)) bgTheme = d.bgTheme;
      if (typeof d.bgCustom === 'string' && /^#[0-9a-f]{6}$/i.test(d.bgCustom)) bgCustom = d.bgCustom;
      if (typeof d.animOn === 'boolean') animOn = d.animOn;
      mode = d.mode === 'local' ? 'local' : 'ai';
      startState = typeof d.startFen === 'string' && d.startFen ? Engine.decodePosition(d.startFen) : null;
      const moves = Array.isArray(d.moves) ? d.moves : [];
      const replayed = Engine.replayMoves(moves, rules, startState);
      if (replayed) {
        state = replayed;
        rules = replayed.rules;
      } else {
        state = Engine.createInitialState(rules);
        startState = null;
      }
      return true;
    } catch {
      try { localStorage.removeItem(STORAGE_KEY); } catch {}
      rules = Engine.normalizeRules(Engine.DEFAULT_RULES);
      startState = null;
      state = Engine.createInitialState(rules);
      return false;
    }
  }

  function readSavedLang() {
    try {
      return localStorage.getItem(LANG_STORAGE_KEY);
    } catch {
      return null;
    }
  }

  function writeSavedLang(val) {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, val);
    } catch {}
  }

  function clearSavedSettings() {
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
    try { localStorage.removeItem(LANG_STORAGE_KEY); } catch {}
  }

  let escapeShown = false;
  function showErrorEscape() {
    if (escapeShown) return;
    escapeShown = true;
    const box = $('errorEscape');
    if (box) box.hidden = false;
  }

  function cancelAi() {
    if (aiTimer) {
      clearTimeout(aiTimer);
      aiTimer = null;
    }
  }

  function stopStudyAuto() {
    if (studyAutoTimer) {
      clearInterval(studyAutoTimer);
      studyAutoTimer = null;
      updateControls();
    }
  }

  function ruleSummaryText(r) {
    const parts = [`${r.size}×${r.size}`];
    if (r.opening === 'icelandic') parts.push(t('shortIcelandic'));
    else if (r.opening === 'cross') parts.push(t('shortCross'));
    if (!r.extraTurn) parts.push(t('shortAlt'));
    if (r.misere) parts.push(t('shortMisere'));
    if (r.pieRule) parts.push('Pie');
    if (parts.length === 1) parts.push(t('shortStandard'));
    return parts.join(' · ');
  }

  function assistLabelText(m) {
    if (m === 'both') return t('assistBoth');
    if (m === 'first') return t('assistFirst');
    if (m === 'second') return t('assistSecond');
    return t('assistOff');
  }

  function canUseEvalNow() {
    if (mode === 'local' || mode === 'p2p') {
      if (assistMode === 'off') return false;
      if (mode === 'p2p' && p2pRole === 'spectator') return true;
      const mySide = mode === 'p2p'
        ? (p2pRole === 'host' ? p2pHostSide : Engine.otherPlayer(p2pHostSide))
        : state.turn;
      if (assistMode === 'first' && mySide !== Engine.FIRST) return false;
      if (assistMode === 'second' && mySide !== Engine.SECOND) return false;
    }
    return true;
  }

  function computeEvalIfNeeded() {
    const activeSt = mode === 'setup' ? setupState : state;
    if (!evalOn || !activeSt || !canUseEvalNow() || (mode === 'study' && studyGuess)) {
      lastEval = null;
      return;
    }
    const useOpp = mode === 'ai' && level < 6;
    lastEval = AI.evaluatePosition(activeSt, {
      evalStrength,
      opponentLevel: useOpp ? level : 6,
      humanSide: useOpp ? humanSide : null,
      brilliantMode,
      ghostPlies
    });
  }

  function tacticLabel(tag) {
    if (!tag) return '';
    const map = {
      double_cross_brilliant: 'tacticDoubleCross',
      loop_handout_brilliant: 'tacticLoopHandout',
      double_box_brilliant: 'tacticDoubleBox',
      parity_sacrifice_brilliant: 'tacticParitySacrifice',
      only_defense_brilliant: 'tacticChainTrap',
      tactical_setup: 'tacticChainTrap',
      romantic_risk: 'tacticParitySacrifice'
    };
    return map[tag] ? t(map[tag]) : tag;
  }

  function populateSetupPresets() {
    const sel = $('setupPresetSelect');
    if (!sel || !Brilliant || !Array.isArray(Brilliant.BRILLIANT_SETUPS)) return;
    const lang = getLang();
    const prev = sel.value;
    sel.innerHTML = '';
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = t('setupPresetPlaceholder');
    sel.appendChild(placeholder);
    Brilliant.BRILLIANT_SETUPS.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = `✦ ${(p.title && (p.title[lang] || p.title.en)) || p.id}`;
      sel.appendChild(opt);
    });
    if (prev) sel.value = prev;
  }

  // Format exact diff label: e.g. 勝+5 / 和0 / 負3
  function formatExactOutcome(advFirst) {
    const lang = getLang();
    const isZh = lang === 'zh-TW' || lang === 'zh-CN';
    if (advFirst === 0) return isZh ? (lang === 'zh-CN' ? '和0' : '和0') : 'D0';
    if (advFirst > 0) return (isZh ? (lang === 'zh-CN' ? '先胜+' : '先勝+') : '1st W+') + advFirst;
    return (isZh ? (lang === 'zh-CN' ? '后胜+' : '後勝+') : '2nd W+') + Math.abs(advFirst);
  }

  function formatExactForMove(advFirst, side) {
    const lang = getLang();
    const isZh = lang === 'zh-TW' || lang === 'zh-CN';
    const advSide = side === Engine.FIRST ? advFirst : -advFirst;
    if (advSide === 0) return isZh ? '和0' : 'D0';
    if (advSide > 0) return (isZh ? (lang === 'zh-CN' ? '胜+' : '勝+') : 'W+') + advSide;
    return (isZh ? (lang === 'zh-CN' ? '负' : '負') : 'L') + Math.abs(advSide);
  }

  // Render SVG Board with Voronoi non-overlapping diamond hit regions
  function renderBoard() {
    const svg = $('boardSvg');
    const wrap = $('boardWrap');
    if (!svg || !wrap) return;

    wrap.className = `board-wrap theme-${boardTheme}${animOn ? '' : ' no-anim'}`;

    const activeSt = mode === 'setup' ? setupState : state;
    const N = activeSt.size;
    const g = Engine.getGeometry(N);

    const VB = 560;
    const pad = 48;
    const cell = (VB - pad * 2) / N;
    const strokeW = N <= 3 ? 11 : N === 4 ? 9.5 : N === 5 ? 8.5 : 7.2;
    const dotR = N <= 3 ? 9 : N === 4 ? 8 : N === 5 ? 7 : 6;
    const half = Math.min(cell * 0.44, pad * 0.85);
    const eps = Math.min(dotR * 0.55, cell * 0.06);

    const dotX = c => pad + c * cell;
    const dotY = r => pad + r * cell;

    const interactive = canHumanClickBoard();
    const previewColor = activeSt.turn === Engine.FIRST ? 'var(--first)' : 'var(--second)';
    const lastEdge = activeSt.lastMove && !activeSt.lastMove.isSwap ? activeSt.lastMove.move : -1;
    const lastBoxes = new Set((activeSt.lastMove && activeSt.lastMove.scoredBoxes) || []);
    const isFreshAnim = animOn && activeSt.ply === animatedPly;

    // Eval badges map (top 3 moves) — hidden during Study Guess Mode
    const evalMap = new Map();
    const showEvalOverlay = evalOn && lastEval && lastEval.topMoves && !activeSt.finished && !(mode === 'study' && studyGuess);
    if (showEvalOverlay) {
      lastEval.topMoves.slice(0, 3).forEach((m, idx) => {
        if (m.move !== Engine.SWAP_MOVE) evalMap.set(m.move, { rank: idx + 1, item: m });
      });
    }

    const frag = document.createDocumentFragment();
    const mk = (tag, attrs) => {
      const el = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
      return el;
    };

    // 1. Coordinate labels (A..G top, 1..7 left)
    for (let c = 0; c <= N; c++) {
      const txt = mk('text', { x: dotX(c), y: 18, class: 'coord-label' });
      txt.textContent = Engine.COLS[c];
      frag.appendChild(txt);
    }
    for (let r = 0; r <= N; r++) {
      const txt = mk('text', { x: 18, y: dotY(r), class: 'coord-label' });
      txt.textContent = String(r + 1);
      frag.appendChild(txt);
    }

    // 2. Boxes layer
    const boxLayer = mk('g', { class: 'layer-boxes' });
    for (let br = 0; br < N; br++) {
      for (let bc = 0; bc < N; bc++) {
        const b = br * N + bc;
        const owner = activeSt.boxes[b];
        const x = dotX(bc) + strokeW * 0.45;
        const y = dotY(br) + strokeW * 0.45;
        const w = cell - strokeW * 0.9;
        const fill = owner === Engine.FIRST ? 'var(--first-soft)'
          : owner === Engine.SECOND ? 'var(--second-soft)'
            : 'transparent';
        const be = g.boxEdges[b];
        const isFull = Boolean(activeSt.edges[be[0]] && activeSt.edges[be[1]] && activeSt.edges[be[2]] && activeSt.edges[be[3]]);
        const rect = mk('rect', {
          x, y, width: w, height: w, rx: 8,
          fill,
          class: `box-fill${mode === 'setup' && isFull ? ' clickable-setup' : ''}${isFreshAnim && lastBoxes.has(b) ? ' anim-pop' : ''}`,
          'data-box': b
        });
        if (mode === 'setup' && isFull) {
          rect.addEventListener('click', () => onSetupBoxClick(b));
        }
        boxLayer.appendChild(rect);

        if (owner === Engine.FIRST || owner === Engine.SECOND) {
          const lbl = mk('text', {
            x: dotX(bc) + cell / 2,
            y: dotY(br) + cell / 2,
            class: 'box-owner-text',
            fill: owner === Engine.FIRST ? 'var(--first)' : 'var(--second)',
            'font-size': Math.round(cell * 0.34)
          });
          lbl.textContent = sideInitial(owner);
          boxLayer.appendChild(lbl);
        }
      }
    }
    frag.appendChild(boxLayer);

    // 3. Edges layer (ghost guides + drawn edges + Voronoi diamond hit targets)
    const edgeLayer = mk('g', { class: 'layer-edges' });
    for (let e = 0; e < g.numEdges; e++) {
      const info = g.edgeInfo[e];
      const x1 = dotX(info.c1);
      const y1 = dotY(info.r1);
      const x2 = dotX(info.c2);
      const y2 = dotY(info.r2);
      const val = activeSt.edges[e];

      const grp = mk('g', { class: 'edge-group', 'data-edge': e });

      if (val === 0) {
        // Subtle dashed guide line
        grp.appendChild(mk('line', {
          x1, y1, x2, y2,
          'stroke-width': Math.max(2, strokeW * 0.25),
          class: 'edge-ghost'
        }));
        // Hover preview line
        grp.appendChild(mk('line', {
          x1, y1, x2, y2,
          stroke: previewColor,
          'stroke-width': strokeW,
          'stroke-dasharray': `${strokeW} ${strokeW * 0.9}`,
          class: 'edge-preview'
        }));
      } else {
        if (e === lastEdge && mode !== 'setup') {
          grp.appendChild(mk('line', {
            x1, y1, x2, y2,
            'stroke-width': strokeW + 7,
            class: 'edge-last-halo'
          }));
        }
        const cls = val === Engine.FIRST ? 'first' : val === Engine.SECOND ? 'second' : 'neutral';
        grp.appendChild(mk('line', {
          x1, y1, x2, y2,
          'stroke-width': strokeW,
          class: `edge-line ${cls}${e === lastEdge && mode !== 'setup' ? ' last-move' : ''}${isFreshAnim && e === lastEdge ? ' anim-pop' : ''}`
        }));
      }

      // Voronoi non-overlapping diamond hit area
      const canClickEdge = mode === 'setup' || (interactive && val === 0);
      if (canClickEdge) {
        let pts;
        if (info.dir === 'H') {
          const mx = (x1 + x2) / 2;
          pts = `${x1 + eps},${y1} ${mx},${y1 - half} ${x2 - eps},${y2} ${mx},${y1 + half}`;
        } else {
          const my = (y1 + y2) / 2;
          pts = `${x1},${y1 + eps} ${x1 + half},${my} ${x2},${y2 - eps} ${x1 - half},${my}`;
        }
        const hit = mk('polygon', {
          points: pts,
          class: 'edge-hit',
          role: 'button',
          tabindex: '0',
          'aria-label': info.notation,
          'data-edge': e
        });
        hit.addEventListener('click', () => onEdgeClick(e));
        hit.addEventListener('keydown', ev => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            onEdgeClick(e);
          }
        });
        grp.appendChild(hit);
      }

      edgeLayer.appendChild(grp);
    }
    frag.appendChild(edgeLayer);

    // 4. Dots layer (always crisp on top of edges)
    const dotLayer = mk('g', { class: 'layer-dots' });
    for (let r = 0; r <= N; r++) {
      for (let c = 0; c <= N; c++) {
        dotLayer.appendChild(mk('circle', {
          cx: dotX(c),
          cy: dotY(r),
          r: dotR,
          class: 'grid-dot'
        }));
      }
    }
    frag.appendChild(dotLayer);

    // 5. Translucent multi-ply ghost preview layer (for Brilliant / top candidate)
    const ghostFutureEdges = new Set();
    if (showEvalOverlay && ghostPlies > 0 && lastEval.topMoves.length > 0) {
      const topItem = lastEval.topMoves[0];
      const gp = topItem && topItem.brilliant && Array.isArray(topItem.brilliant.ghostPath)
        ? topItem.brilliant.ghostPath
        : [];
      if (gp.length >= 1) {
        const ghostLayer = mk('g', { class: 'layer-ghost', 'data-share-omit': '1' });
        const limit = Math.min(gp.length, ghostPlies);
        for (let i = 0; i < limit; i++) {
          const step = gp[i];
          if (step.move === Engine.SWAP_MOVE || step.move < 0 || step.move >= g.numEdges) continue;
          const info = g.edgeInfo[step.move];
          const x1 = dotX(info.c1);
          const y1 = dotY(info.r1);
          const x2 = dotX(info.c2);
          const y2 = dotY(info.r2);
          const mx = (x1 + x2) / 2;
          const my = (y1 + y2) / 2;
          if (i === 0) {
            if (topItem.brilliant && topItem.brilliant.isBrilliant) {
              ghostLayer.appendChild(mk('line', {
                x1, y1, x2, y2,
                'stroke-width': strokeW + 8,
                class: 'edge-brilliant-glow'
              }));
            }
          } else {
            ghostFutureEdges.add(step.move);
            ghostLayer.appendChild(mk('line', {
              x1, y1, x2, y2,
              'stroke-width': Math.max(4, strokeW * 0.72),
              'stroke-dasharray': `${strokeW * 0.8} ${strokeW * 0.65}`,
              class: 'edge-ghost-brilliant'
            }));
            ghostLayer.appendChild(mk('circle', {
              cx: mx, cy: my, r: 10,
              class: 'ghost-step-bg'
            }));
            const numTxt = mk('text', { x: mx, y: my, class: 'ghost-step-text' });
            numTxt.textContent = GHOST_NUMS[i] || String(i + 1);
            ghostLayer.appendChild(numTxt);
          }
        }
        frag.appendChild(ghostLayer);
      }
    }

    // 6. Eval top-move badges overlay (skip #2/#3 pills that would occlude ghost-path steps)
    if (evalMap.size > 0) {
      const evalLayer = mk('g', { class: 'layer-eval', 'data-share-omit': '1' });
      for (const [e, meta] of evalMap.entries()) {
        if (meta.rank > 1 && ghostFutureEdges.has(e)) continue;
        const info = g.edgeInfo[e];
        const mx = (dotX(info.c1) + dotX(info.c2)) / 2;
        const my = (dotY(info.r1) + dotY(info.r2)) / 2;
        const isBr = Boolean(meta.item && meta.item.brilliant && meta.item.brilliant.isBrilliant);
        const label = isBr ? '!!' : (meta.rank === 1 ? '★' : `#${meta.rank}`);
        const bgColor = isBr ? '#0ea5a4' : (meta.rank === 1 ? '#2f6f4e' : '#576574');
        evalLayer.appendChild(mk('rect', {
          x: mx - 13, y: my - 10, width: 26, height: 20,
          fill: bgColor,
          class: 'edge-eval-badge-bg'
        }));
        const txt = mk('text', { x: mx, y: my, class: 'edge-eval-badge-text' });
        txt.textContent = label;
        evalLayer.appendChild(txt);
      }
      frag.appendChild(evalLayer);
    }

    svg.innerHTML = '';
    svg.appendChild(frag);
    animatedPly = -1;
  }

  function canHumanClickBoard() {
    if (mode === 'setup') return true;
    if (mode === 'study') return studyGuess && studyPly < studyMoves.length;
    if (state.finished) return false;
    if (mode === 'ai') return state.turn === humanSide && !aiTimer;
    if (mode === 'local') return true;
    if (mode === 'p2p') {
      if (p2pRole === 'spectator' || !p2pSession || !p2pSession.isOpen() || p2pDisconnected) return false;
      const mySide = p2pRole === 'host' ? p2pHostSide : Engine.otherPlayer(p2pHostSide);
      return state.turn === mySide;
    }
    return false;
  }

  function renderStatus() {
    const activeSt = mode === 'setup' ? setupState : state;
    $('firstScore').textContent = String(activeSt.scores[Engine.FIRST]);
    $('secondScore').textContent = String(activeSt.scores[Engine.SECOND]);
    $('rulePill').textContent = ruleSummaryText(activeSt.rules);

    // Mode badge
    const badge = $('modeBadge');
    if (mode === 'ai') badge.textContent = t('modeAi');
    else if (mode === 'local') badge.textContent = t('modeLocal');
    else if (mode === 'study') badge.textContent = t('modeStudy');
    else if (mode === 'setup') badge.textContent = t('modeSetup');
    else if (mode === 'p2p') badge.textContent = p2pRole === 'spectator' ? t('modeSpectator') : t('modeOnline');

    // Turn status
    const ts = $('turnStatus');
    if (mode === 'setup') {
      ts.textContent = `${t('setupTurnPrefix')}: ${sideName(setupState.turn)}`;
      $('setupTurnBtn').textContent = `${t('setupTurnPrefix')}: ${sideName(setupState.turn)}`;
      $('setupEdgesCount').textContent = String(setupState.edgesRemaining);
    } else if (p2pResignedWinner) {
      ts.textContent = `${sideName(p2pResignedWinner)} ${t('winsByResign')}`;
    } else if (activeSt.finished) {
      if (activeSt.winner === 0) ts.textContent = t('drawResult');
      else ts.textContent = `${sideName(activeSt.winner)} ${t('winsResult')}`;
    } else {
      const extra = activeSt.lastMove && activeSt.lastMove.extraTurn && activeSt.lastMove.player === activeSt.turn
        ? ` (${t('extraTurnTag')})`
        : '';
      ts.textContent = `${sideName(activeSt.turn)} ${t('toMove')}${extra}`;
    }

    // Pie bar
    const pieBar = $('pieBar');
    const showPie = mode !== 'setup' && mode !== 'study' && Engine.canPieSwap(state) && canHumanClickBoard();
    pieBar.hidden = !showPie;
    if (showPie && evalOn && lastEval) {
      const swapCand = lastEval.topMoves.find(m => m.move === Engine.SWAP_MOVE);
      $('pieEvalTag').textContent = swapCand ? `${t('evalSwapHint')}: ${Math.round((1 - swapCand.winRateFirst) * 100)}%` : '';
    } else if ($('pieEvalTag')) {
      $('pieEvalTag').textContent = '';
    }

    // Exact banner
    const exactBanner = $('exactBanner');
    exactBanner.hidden = !(evalOn && lastEval && lastEval.exact && !activeSt.finished);

    // Eval summary card
    const es = $('evalSummary');
    if (evalOn && lastEval) {
      es.hidden = false;
      const pct1 = Math.round(lastEval.winRateFirst * 100);
      const pct2 = 100 - pct1;
      const isOppAdj = mode === 'ai' && level < 6 && !(lastEval.exact && activeSt.edgesRemaining <= 6);
      const headline = lastEval.exact
        ? `${t('exactTag')}: ${formatExactOutcome(lastEval.exactAdvantageFirst)}`
        : `${sideName(Engine.FIRST)} ${pct1}% · ${sideName(Engine.SECOND)} ${pct2}%${isOppAdj ? ` (${t('opponentLevel').replace('{lv}', String(level))})` : ''}`;
      const topRow = document.createElement('div');
      topRow.className = 'eval-top-row';
      const headSpan = document.createElement('span');
      headSpan.textContent = headline;
      topRow.appendChild(headSpan);
      const bar = document.createElement('div');
      bar.className = 'eval-bar';
      const barFill = document.createElement('div');
      barFill.className = 'eval-bar-fill';
      barFill.style.width = `${pct1}%`;
      bar.appendChild(barFill);
      const movesRow = document.createElement('div');
      movesRow.className = 'eval-moves-row';
      (lastEval.topMoves || []).slice(0, 4).forEach((m, idx) => {
        const advVal = m.exactAdvantageFirst !== undefined && m.exactAdvantageFirst !== null
          ? m.exactAdvantageFirst
          : (m.exactDiffFirst !== null && m.exactDiffFirst !== undefined
            ? m.exactDiffFirst * (activeSt.rules.misere ? -1 : 1)
            : 0);
        const valStr = lastEval.exact
          ? formatExactForMove(advVal, activeSt.turn)
          : `${Math.round((activeSt.turn === Engine.FIRST ? m.winRateFirst : 1 - m.winRateFirst) * 100)}%`;
        const isBr = Boolean(m.brilliant && m.brilliant.isBrilliant);
        const chip = document.createElement('span');
        chip.className = `eval-chip${isBr ? ' is-brilliant' : ''}`;
        const prefix = isBr ? '!! ' : (idx === 0 ? '★ ' : '');
        const tag = isBr && m.brilliant.tag ? ` · ${tacticLabel(m.brilliant.tag)}` : '';
        chip.textContent = `${prefix}${m.notation} (${valStr})${tag}`;
        movesRow.appendChild(chip);
      });
      const nodes = [topRow, bar, movesRow];
      const topItem = lastEval.topMoves && lastEval.topMoves[0];
      const topGhost = topItem && topItem.brilliant && Array.isArray(topItem.brilliant.ghostPath)
        ? topItem.brilliant.ghostPath
        : [];
      if (topGhost.length > 1 && ghostPlies > 0) {
        const gNote = document.createElement('div');
        gNote.className = 'eval-ghost-note';
        const seq = topGhost.slice(0, ghostPlies).map((s, i) => `${GHOST_NUMS[i] || (i + 1)}${s.notation}`).join(' → ');
        gNote.textContent = `${t('ghostLinePrefix')}: ${seq}`;
        nodes.push(gNote);
      }
      es.replaceChildren(...nodes);
    } else {
      es.hidden = true;
    }

    // Sparring Hint button visibility
    const hintBtn = $('sparringHintBtn');
    if (hintBtn) {
      hintBtn.hidden = !(mode === 'ai' && aiStyle === 'sparring' && !state.finished && state.turn === humanSide);
    }

    // Result share button (R053 high-motivation placement at match end)
    const rsw = $('resultShareWrap');
    if (rsw) {
      rsw.hidden = !(mode !== 'setup' && mode !== 'study' && (activeSt.finished || Boolean(p2pResignedWinner)));
    }

    // Setup / Study / Return bars
    $('setupBar').hidden = mode !== 'setup';
    if (mode === 'setup' && setupState && $('setupResetStdBtn')) {
      $('setupResetStdBtn').hidden = setupState.rules.opening === 'standard';
    }
    $('studyBar').hidden = mode !== 'study';
    $('returnStudyWrap').hidden = !(mode !== 'study' && studyTakeoverBackup);

    if (mode === 'study' && activeStudy) {
      const lang = getLang();
      $('studyTitle').textContent = Classics.getTitle(activeStudy, lang);
      $('studyProgress').textContent = `${studyPly} / ${studyMoves.length}`;
      const note = Classics.getNote(activeStudy, studyPly, lang);
      $('studySummary').textContent = note || Classics.getSummary(activeStudy, lang);
      $('studyAutoBtn').textContent = studyAutoTimer ? t('studyPause') : t('studyPlay');
      $('studyGuessBtn').classList.toggle('active', studyGuess);
      const jumpBtn = $('studyBrilliantJumpBtn');
      if (jumpBtn) {
        jumpBtn.hidden = !(Array.isArray(activeStudy.brilliantPlies) && activeStudy.brilliantPlies.length > 0);
      }
    }

    // P2P Banner
    const p2pB = $('p2pBanner');
    p2pB.hidden = mode !== 'p2p';
    if (mode === 'p2p') {
      const specBadge = $('p2pSpecBadge');
      if (p2pSpectators > 0) {
        specBadge.hidden = false;
        specBadge.textContent = `${t('spectators')}: ${p2pSpectators}`;
      } else {
        specBadge.hidden = true;
      }
      $('p2pResignBtn').hidden = p2pRole === 'spectator' || state.finished || Boolean(p2pResignedWinner);
    }
  }

  function renderMoveList() {
    const list = $('moveList');
    const badge = $('moveCountBadge');
    if (!list) return;
    const total = state.history.length + redoStack.length;
    badge.textContent = String(state.history.length);

    if (total === 0) {
      const empty = document.createElement('div');
      empty.className = 'muted';
      empty.style.gridColumn = '1 / -1';
      empty.style.padding = '8px';
      empty.style.textAlign = 'center';
      empty.style.fontSize = '0.84rem';
      empty.textContent = t('noMovesYet');
      list.replaceChildren(empty);
      return;
    }

    // Build combined timeline (played + redo future)
    const allRecs = state.history.slice();
    for (let i = redoStack.length - 1; i >= 0; i--) {
      allRecs.push(redoStack[i].rec);
    }

    const frag = document.createDocumentFragment();
    allRecs.forEach((rec, idx) => {
      const ply = idx + 1;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `move-item${ply === state.history.length ? ' active' : ''}`;
      const left = document.createElement('span');
      left.style.display = 'inline-flex';
      left.style.alignItems = 'center';
      left.style.gap = '5px';
      left.style.minWidth = '0';
      const dot = document.createElement('span');
      dot.className = `mv-side ${rec.player === Engine.FIRST ? 'p1' : 'p2'}`;
      const lbl = document.createElement('span');
      lbl.textContent = `${ply}. ${rec.notation}`;
      left.append(dot, lbl);
      const tag = document.createElement('span');
      tag.className = 'mv-tag';
      tag.textContent = rec.scoredBoxes && rec.scoredBoxes.length > 0
        ? `+${rec.scoredBoxes.length}${rec.extraTurn ? '↻' : ''}`
        : '';
      btn.append(left, tag);
      btn.addEventListener('click', () => jumpToPly(ply));
      frag.appendChild(btn);
    });

    list.replaceChildren(frag);
    const activeEl = list.querySelector('.move-item.active');
    if (activeEl) {
      const targetTop = Math.max(0, activeEl.offsetTop - list.offsetTop - list.clientHeight / 2 + activeEl.offsetHeight / 2);
      list.scrollTop = targetTop;
    }
  }

  function updateControls() {
    const inP2p = mode === 'p2p';
    const isSpec = inP2p && p2pRole === 'spectator';
    const p2pReady = inP2p && Boolean(p2pSession && p2pSession.isOpen() && !p2pDisconnected);
    $('undoBtn').disabled = mode === 'setup' || mode === 'study' || isSpec || state.history.length === 0 || (inP2p && !p2pReady);
    $('forwardBtn').disabled = mode === 'setup' || mode === 'study' || inP2p || redoStack.length === 0;
    $('swapBtn').disabled = mode !== 'ai';
    if ($('aiMoveBtn')) {
      $('aiMoveBtn').disabled = mode === 'setup' || mode === 'study' || inP2p || state.finished || Boolean(aiTimer);
    }
    $('newGameBtn').disabled = inP2p && p2pRole !== 'host';
    $('evalBtn').classList.toggle('active', evalOn);
    $('evalBtn').disabled = !canUseEvalNow();
    if ($('evalBrilliantSelect')) {
      $('evalBrilliantSelect').value = brilliantMode;
      $('evalBrilliantSelect').disabled = !canUseEvalNow();
    }
    $('levelSelect').value = String(level);
    $('levelSelect').hidden = mode !== 'ai';
    if ($('animToggleBtn')) {
      $('animToggleBtn').textContent = animOn ? t('animOn') : t('animOff');
    }

    document.querySelectorAll('.theme-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.theme === boardTheme);
    });
  }

  function renderAll() {
    computeEvalIfNeeded();
    renderBoard();
    renderStatus();
    renderMoveList();
    updateControls();
  }

  // Move Execution
  function commitMove(move, fromRemote = false) {
    if (!Engine.isLegalMove(state, move)) return false;
    const prevState = state;
    const prevSeq = state.ply;
    const mover = state.turn;
    const next = Engine.applyMove(state, move);
    if (!next) return false;

    let landedBrilliantTag = '';
    if (Brilliant && mode === 'ai' && mover === humanSide && !fromRemote && move !== Engine.SWAP_MOVE) {
      const tac = Brilliant.analyzeDotsTactics(Engine, prevState, move);
      if (tac && (tac.isDoubleCross || tac.isLoopHandout || tac.isDoubleBox)) {
        landedBrilliantTag = tac.isDoubleCross
          ? 'double_cross_brilliant'
          : (tac.isLoopHandout ? 'loop_handout_brilliant' : 'double_box_brilliant');
        if (aiStyle === 'sparring') sparringLanded = true;
      }
    }

    state = next;
    redoStack = [];
    animatedPly = state.ply;
    sparringHintStage = 0;

    if (mode === 'p2p' && !fromRemote && p2pSession) {
      const pkt = {
        type: 'move',
        seq: prevSeq,
        player: mover,
        move,
        rulesKey: Engine.rulesKey(state.rules),
        matchId: p2pMatchId
      };
      p2pSession.send(pkt);
      if (p2pRole === 'host') p2pSession.sendToSpectators(pkt);
    }

    saveLocal();
    renderAll();
    if (landedBrilliantTag) {
      showToast(`!! ${t('brilliantLandedToast')} (${tacticLabel(landedBrilliantTag)})`, $('boardWrap'));
    } else if (mode === 'ai' && aiStyle === 'sparring' && sparringAlert && state.turn === humanSide && !state.finished && state.ply !== lastSparringAlertPly) {
      const check = AI.evaluatePosition(state, { evalStrength: 5, brilliantMode: 'active', ghostPlies: 2 });
      const hasBr = check && Array.isArray(check.topMoves) && check.topMoves.some(m => m.brilliant && m.brilliant.isBrilliant);
      if (hasBr) {
        lastSparringAlertPly = state.ply;
        showToast(t('sparringAlertToast'), $('boardWrap'));
      }
    }
    maybeScheduleAi();
    return true;
  }

  function onEdgeClick(edge) {
    if (mode === 'setup') {
      onSetupEdgeClick(edge);
      return;
    }
    if (mode === 'study') {
      if (!studyGuess || studyPly >= studyMoves.length) return;
      const expected = studyMoves[studyPly];
      if (edge === expected) {
        stepStudy(1);
        showToast(t('guessCorrect'), $('boardWrap'));
      } else {
        showToast(`${t('guessWrong')} (${Engine.formatMove(state.size, expected)})`, $('boardWrap'));
      }
      return;
    }
    if (!canHumanClickBoard()) return;
    commitMove(edge, false);
  }

  function maybeScheduleAi() {
    cancelAi();
    if (mode !== 'ai' || state.finished) return;
    if (state.turn === humanSide) return;
    const delay = animOn ? 220 : 40;
    aiTimer = setTimeout(() => {
      aiTimer = null;
      if (mode !== 'ai' || state.finished || state.turn === humanSide) return;
      const move = AI.chooseMove(state, level, { aiStyle, sparringLanded });
      if (move !== null && move !== undefined) {
        commitMove(move, false);
      }
    }, delay);
  }

  // Undo / Forward / Jump
  function doUndo() {
    cancelAi();
    if (state.history.length === 0) return;

    if (mode === 'p2p') {
      if (!p2pSession || !p2pSession.isOpen() || p2pDisconnected || p2pRole === 'spectator') return;
      const seq = state.ply;
      const reqId = 'ur_' + Date.now().toString(36);
      p2pSession.send({ type: 'undo_req', seq, reqId, matchId: p2pMatchId });
      const waitDlg = $('undoWaitDialog');
      if (waitDlg && !waitDlg.open) waitDlg.showModal();
      return;
    }

    // In vs AI mode, undo back to human's turn if AI just moved
    const stepBack = () => {
      const rec = state.history[state.history.length - 1];
      const prev = Engine.undoMove(state);
      if (!prev) return false;
      redoStack.push({ move: rec.move, rec });
      state = prev;
      return true;
    };

    stepBack();
    if (mode === 'ai') {
      while (state.history.length > 0 && state.turn !== humanSide) {
        stepBack();
      }
    }
    saveLocal();
    renderAll();
  }

  function doForward() {
    cancelAi();
    if (redoStack.length === 0 || mode === 'p2p') return;
    const item = redoStack.pop();
    const next = Engine.applyMove(state, item.move);
    if (!next) return;
    state = next;
    animatedPly = state.ply;
    saveLocal();
    renderAll();
  }

  function jumpToPly(targetPly) {
    if (mode === 'p2p' || mode === 'setup') return;
    if (mode === 'study') {
      setStudyPly(targetPly);
      return;
    }
    cancelAi();
    while (state.history.length > targetPly) {
      const rec = state.history[state.history.length - 1];
      const prev = Engine.undoMove(state);
      if (!prev) break;
      redoStack.push({ move: rec.move, rec });
      state = prev;
    }
    while (state.history.length < targetPly && redoStack.length > 0) {
      const item = redoStack.pop();
      const next = Engine.applyMove(state, item.move);
      if (!next) break;
      state = next;
    }
    saveLocal();
    renderAll();
  }

  function triggerAiMoveOnce() {
    if (state.finished || mode === 'p2p' || mode === 'setup' || mode === 'study') return;
    cancelAi();
    const lv = mode === 'ai' ? level : evalStrength;
    const move = AI.chooseMove(state, lv, { aiStyle });
    if (move !== null && move !== undefined) {
      commitMove(move, false);
    }
  }

  function disarmDestructiveConfirms() {
    if (newGameConfirmTimer) {
      clearTimeout(newGameConfirmTimer);
      newGameConfirmTimer = null;
    }
    if (resignConfirmTimer) {
      clearTimeout(resignConfirmTimer);
      resignConfirmTimer = null;
    }
    const ng = $('newGameBtn');
    if (ng) ng.classList.remove('confirm-armed');
    const rb = $('p2pResignBtn');
    if (rb) rb.classList.remove('confirm-armed');
  }

  // New Game
  function startNewGame(customStart = null) {
    if (mode === 'p2p' && p2pRole !== 'host') {
      showToast(t('hostOnlyNewGame'), $('newGameBtn'));
      return;
    }
    disarmDestructiveConfirms();
    cancelAi();
    stopStudyAuto();
    p2pResignedWinner = 0;
    startState = customStart ? Engine.cloneState(customStart) : null;
    if (startState) rules = Engine.normalizeRules(startState.rules);
    state = startState ? Engine.cloneState(startState) : Engine.createInitialState(rules);
    redoStack = [];
    animatedPly = -1;
    sparringLanded = false;
    sparringHintStage = 0;
    lastSparringAlertPly = -1;

    if (mode === 'p2p' && p2pSession && p2pRole === 'host') {
      p2pMatchId = 'm_' + Date.now().toString(36);
      const pkt = {
        type: 'newGame',
        hostSide: p2pHostSide,
        rules,
        startFen: startState ? Engine.encodePosition(startState) : null,
        assistMode,
        matchId: p2pMatchId
      };
      p2pSession.send(pkt);
      p2pSession.sendToSpectators(pkt);
    }

    saveLocal();
    renderAll();
    maybeScheduleAi();
  }

  // Setup Mode
  function enterSetupMode() {
    cancelAi();
    stopStudyAuto();
    closeP2pIfActive();
    mode = 'setup';
    setupState = Engine.cloneState(state);
    setupState.history = [];
    setupState.lastMove = null;
    populateSetupPresets();
    if ($('setupPresetSelect')) $('setupPresetSelect').value = '';
    renderAll();
  }

  function recomputeSetupBoxes(st) {
    const g = Engine.getGeometry(st.size);
    let rem = 0;
    for (let e = 0; e < g.numEdges; e++) if (st.edges[e] === 0) rem++;
    st.edgesRemaining = rem;
    st.scores = [0, 0, 0];
    for (let b = 0; b < g.numBoxes; b++) {
      const be = g.boxEdges[b];
      const full = Boolean(st.edges[be[0]] && st.edges[be[1]] && st.edges[be[2]] && st.edges[be[3]]);
      if (!full) {
        st.boxes[b] = 0;
      } else {
        if (st.boxes[b] !== Engine.FIRST && st.boxes[b] !== Engine.SECOND) {
          st.boxes[b] = st.turn;
        }
        st.scores[st.boxes[b]] += 1;
      }
    }
    st.finished = rem === 0;
    st.winner = st.finished ? Engine.computeWinner(st.scores, st.rules) : 0;
  }

  function onSetupEdgeClick(e) {
    if (!setupState) return;
    setupState.edges[e] = setupState.edges[e] === 0 ? 3 : 0;
    recomputeSetupBoxes(setupState);
    renderAll();
  }

  function onSetupBoxClick(b) {
    if (!setupState) return;
    const g = Engine.getGeometry(setupState.size);
    const be = g.boxEdges[b];
    if (!(setupState.edges[be[0]] && setupState.edges[be[1]] && setupState.edges[be[2]] && setupState.edges[be[3]])) return;
    setupState.boxes[b] = setupState.boxes[b] === Engine.FIRST ? Engine.SECOND : Engine.FIRST;
    recomputeSetupBoxes(setupState);
    renderAll();
  }

  // Study Mode
  function openStudyDialog() {
    renderStudyList();
    $('studyDialog').showModal();
  }

  function renderStudyList() {
    const q = ($('studySearch').value || '').trim().toLowerCase();
    const lang = getLang();
    const list = $('studyList');
    list.innerHTML = '';

    Classics.STUDIES.forEach(s => {
      if (studyCat === 'brilliant') {
        const hasBr = s.category === 'brilliant' || (Array.isArray(s.brilliantPlies) && s.brilliantPlies.length > 0);
        if (!hasBr) return;
      } else if (studyCat !== 'all' && s.category !== studyCat) {
        return;
      }
      const title = Classics.getTitle(s, lang);
      const summary = Classics.getSummary(s, lang);
      if (q && !title.toLowerCase().includes(q) && !summary.toLowerCase().includes(q)) return;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'study-card';
      const strong = document.createElement('strong');
      strong.textContent = title;
      const span = document.createElement('span');
      span.textContent = summary;
      card.append(strong, span);
      card.addEventListener('click', () => {
        $('studyDialog').close();
        loadStudy(s);
      });
      list.appendChild(card);
    });
  }

  function loadStudy(study) {
    cancelAi();
    stopStudyAuto();
    closeP2pIfActive();
    activeStudy = study;
    rules = Engine.normalizeRules(study.rules);
    studyMoves = study.moves.map(tok => Engine.parseMove(rules.size, tok)).filter(m => m !== null);
    studyPly = 0;
    studyGuess = false;
    studyTakeoverBackup = null;
    mode = 'study';
    startState = null;
    state = Engine.createInitialState(rules);
    redoStack = [];
    renderAll();
  }

  function setStudyPly(target) {
    if (!activeStudy) return;
    studyPly = Math.max(0, Math.min(studyMoves.length, target));
    const sliced = studyMoves.slice(0, studyPly);
    state = Engine.replayMoves(sliced, rules, null) || Engine.createInitialState(rules);
    redoStack = [];
    animatedPly = state.ply;
    renderAll();
  }

  function stepStudy(delta) {
    setStudyPly(studyPly + delta);
    if (studyPly >= studyMoves.length) stopStudyAuto();
  }

  function takeoverFromStudy() {
    if (!activeStudy) return;
    stopStudyAuto();
    studyTakeoverBackup = { study: activeStudy, ply: studyPly };
    mode = 'ai';
    humanSide = state.turn;
    startState = null;
    redoStack = [];
    renderAll();
    showToast(t('studyTakeoverToast'), $('boardWrap'));
  }

  function returnToStudy() {
    if (!studyTakeoverBackup) return;
    const { study, ply } = studyTakeoverBackup;
    loadStudy(study);
    setStudyPly(ply);
  }

  // Share & Save/Load
  function getShareBaseUrl() {
    const proto = window.location.protocol;
    const origin = window.location.origin;
    if (proto === 'file:' || !origin || origin === 'null') return CANONICAL_URL;
    return origin + window.location.pathname;
  }

  function buildShareUrl(forSetup = false) {
    const base = getShareBaseUrl();
    if (mode === 'p2p' && p2pRoomCode) {
      return `${base}?room=${encodeURIComponent(p2pRoomCode)}`;
    }
    const target = forSetup && setupState ? setupState : state;
    const code = Engine.encodePosition(target);
    const param = forSetup ? 'setup' : 'pos';
    return `${base}?${param}=${encodeURIComponent(code)}`;
  }

  function shareSummaryText() {
    const activeSt = mode === 'setup' ? setupState : state;
    const base = `${t('title')} (${ruleSummaryText(activeSt.rules)})`;
    if (activeSt.finished || p2pResignedWinner) {
      return `${base} — ${sideName(Engine.FIRST)} ${activeSt.scores[Engine.FIRST]} : ${activeSt.scores[Engine.SECOND]} ${sideName(Engine.SECOND)}`;
    }
    return base;
  }

  function shareNative(anchorEl, forSetup = false) {
    const url = buildShareUrl(forSetup);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      navigator.share({ title: t('title'), text: shareSummaryText(), url })
        .catch(err => {
          if (err && err.name === 'AbortError') return;
          copyText(url, anchorEl);
        });
      return;
    }
    copyText(url, anchorEl);
  }

  function openShareDialog(forSetup = false) {
    const url = buildShareUrl(forSetup);
    $('shareUrlInput').value = url;
    renderQR($('shareQrSvg'), url);
    $('shareDialog').showModal();
  }

  function openIoDialog() {
    const activeSt = mode === 'setup' ? setupState : state;
    $('ioPosOutput').value = Engine.encodePosition(activeSt);
    $('ioRecOutput').value = Engine.exportTranscript(activeSt, startState);
    $('ioImportInput').value = '';
    $('ioDialog').showModal();
  }

  function downloadRecordTxt() {
    const activeSt = mode === 'setup' ? setupState : state;
    const text = Engine.exportTranscript(activeSt, startState);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', `dots-and-boxes-brilliant-${Engine.rulesKey(activeSt.rules)}.txt`);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(t('downloaded'), $('ioDownloadBtn'));
  }

  function handleImport() {
    const raw = $('ioImportInput').value;
    const parsed = Engine.importTranscript(raw, rules);
    if (!parsed) {
      showToast(t('importError'), $('ioImportBtn'));
      return;
    }
    cancelAi();
    stopStudyAuto();
    closeP2pIfActive();
    rules = Engine.normalizeRules(parsed.rules);
    startState = parsed.startState ? Engine.cloneState(parsed.startState) : null;
    state = parsed.state;
    redoStack = [];
    if (mode === 'setup' || mode === 'study') mode = 'ai';
    $('ioDialog').close();
    saveLocal();
    renderAll();
    maybeScheduleAi();
    showToast(t('importSuccess'), $('ioBtn'));
  }

  // Online P2P
  function closeP2pIfActive() {
    if (p2pSession) {
      p2pSession.close();
      p2pSession = null;
    }
    p2pRole = null;
    p2pRoomCode = '';
    p2pSpectators = 0;
    p2pDisconnected = false;
    p2pPendingAssist = null;
    p2pPendingUndo = null;
    p2pResignedWinner = 0;
    disarmDestructiveConfirms();
  }

  function syncStateToPeer(sendFn, asSpectator = false) {
    sendFn({
      type: 'sync',
      hostSide: p2pHostSide,
      rules,
      startFen: startState ? Engine.encodePosition(startState) : null,
      moves: state.history.map(h => h.move),
      spectator: asSpectator,
      assistMode,
      matchId: p2pMatchId
    });
  }

  function startHostRoom(customStart = null) {
    if (!P2P.createRoom) {
      showToast(t('roomError'), $('createRoomBtn'));
      return;
    }
    cancelAi();
    stopStudyAuto();
    closeP2pIfActive();

    p2pRoomCode = P2P.generateRoomCode();
    p2pRole = 'host';
    p2pHostSide = Engine.FIRST;
    p2pMatchId = 'm_' + Date.now().toString(36);
    mode = 'p2p';
    startState = customStart ? Engine.cloneState(customStart) : null;
    if (startState) rules = Engine.normalizeRules(startState.rules);
    state = startState ? Engine.cloneState(startState) : Engine.createInitialState(rules);
    redoStack = [];

    $('roomCodeDisplay').textContent = p2pRoomCode;
    $('roomQrWrap').hidden = false;
    renderQR($('roomQrSvg'), buildShareUrl(false));
    $('p2pStatusText').textContent = `${t('roomWaiting')} #${p2pRoomCode}`;

    p2pSession = P2P.createRoom(GAME_ID, p2pRoomCode, {
      onStatus: (st, detail) => onP2pStatus(st, detail),
      onMessage: pkt => onP2pMessage(pkt),
      onSpectator: (ev, count, sendOne) => {
        p2pSpectators = count;
        if (ev === 'joined' && sendOne) syncStateToPeer(sendOne, true);
        renderStatus();
      }
    });
    renderAll();
  }

  function joinRemoteRoom(rawCode) {
    if (!P2P.joinRoom) {
      showToast(t('roomError'), $('joinRoomBtn'));
      return;
    }
    const code = P2P.sanitizeRoomCode(rawCode);
    if (code.length < 4) {
      showToast(t('invalidRoomCode'), $('joinRoomBtn'));
      return;
    }
    cancelAi();
    stopStudyAuto();
    closeP2pIfActive();

    p2pRoomCode = code;
    p2pRole = 'guest';
    mode = 'p2p';
    $('modeDialog').close();
    $('p2pStatusText').textContent = `${t('roomConnecting')} #${code}...`;

    p2pSession = P2P.joinRoom(GAME_ID, code, {
      onStatus: (st, detail) => onP2pStatus(st, detail),
      onMessage: pkt => onP2pMessage(pkt)
    });
    renderAll();
  }

  function onP2pStatus(status, detail) {
    const el = $('p2pStatusText');
    if (status === 'waiting') {
      el.textContent = `${t('roomWaiting')} #${p2pRoomCode}`;
    } else if (status === 'connecting' || status === 'signaling') {
      el.textContent = `${t('roomConnecting')} #${p2pRoomCode}...`;
    } else if (status === 'connected') {
      p2pDisconnected = false;
      el.textContent = `${t('roomConnected')} #${p2pRoomCode}`;
      if (p2pRole === 'host' && p2pSession) {
        syncStateToPeer(obj => p2pSession.send(obj), false);
      }
    } else if (status === 'disconnected') {
      p2pDisconnected = true;
      el.textContent = navigator.onLine === false ? t('localDisconnected') : t('opponentDisconnected');
    } else if (status === 'error') {
      el.textContent = `${t('roomError')}: ${detail || ''}`;
    }
    renderStatus();
    updateControls();
  }

  function onP2pMessage(pkt) {
    const expectedRemote = p2pRole === 'host'
      ? Engine.otherPlayer(p2pHostSide)
      : (p2pRole === 'guest' ? p2pHostSide : null);

    const res = P2P.validatePacket(state, pkt, {
      fromSpectator: false,
      matchId: p2pMatchId,
      expectedRemotePlayer: expectedRemote
    }, Engine);

    if (!res.ok) return;

    if (res.kind === 'sync' || res.kind === 'newGame') {
      rules = res.rules;
      startState = res.startState;
      state = res.state;
      redoStack = [];
      p2pHostSide = res.hostSide;
      if (res.matchId) p2pMatchId = res.matchId;
      if (res.assistMode !== undefined) assistMode = res.assistMode;
      if (res.spectator) p2pRole = 'spectator';
      p2pResignedWinner = 0;
      renderAll();
    } else if (res.kind === 'move') {
      state = res.state;
      redoStack = [];
      animatedPly = state.ply;
      if (p2pRole === 'host' && p2pSession) p2pSession.sendToSpectators(pkt);
      renderAll();
    } else if (res.kind === 'undo') {
      state = res.state;
      redoStack = [];
      if (p2pRole === 'host' && p2pSession) p2pSession.sendToSpectators(pkt);
      renderAll();
    } else if (res.kind === 'undo_req') {
      p2pPendingUndo = { seq: res.seq, reqId: res.reqId };
      const reqDlg = $('undoReqDialog');
      if (reqDlg && !reqDlg.open) reqDlg.showModal();
    } else if (res.kind === 'undo_res') {
      const waitDlg = $('undoWaitDialog');
      if (waitDlg && waitDlg.open) waitDlg.close();
      if (res.accept && res.state) {
        state = res.state;
        redoStack = [];
        if (p2pRole === 'host' && p2pSession) {
          p2pSession.sendToSpectators({ type: 'undo', seq: res.seq, matchId: p2pMatchId });
        }
        showToast(t('undoAccepted'), $('undoBtn'));
        renderAll();
      } else {
        showToast(t('undoDeclined'), $('undoBtn'));
      }
    } else if (res.kind === 'resign') {
      p2pResignedWinner = res.winner;
      if (p2pRole === 'host' && p2pSession) p2pSession.sendToSpectators(pkt);
      renderAll();
    } else if (res.kind === 'assist_req') {
      p2pPendingAssist = { assistMode: res.assistMode, reqId: res.reqId };
      $('assistReqTarget').textContent = assistLabelText(res.assistMode);
      $('assistReqDialog').showModal();
    } else if (res.kind === 'assist_res') {
      const waitDlg = $('assistWaitDialog');
      if (waitDlg && waitDlg.open) waitDlg.close();
      if (res.accept) {
        assistMode = res.assistMode;
        $('optAssist').value = assistMode;
        if (!canUseEvalNow()) evalOn = false;
        showToast(t('assistAccepted'), $('modeBtn'));
      } else {
        $('optAssist').value = assistMode;
        showToast(t('assistDeclined'), $('modeBtn'));
      }
      renderAll();
    }
  }

  function requestAssistChange(newMode) {
    if (mode !== 'p2p') {
      assistMode = newMode;
      if (!canUseEvalNow()) evalOn = false;
      saveLocal();
      renderAll();
      return;
    }
    if (!p2pSession || !p2pSession.isOpen() || p2pRole === 'spectator') {
      $('optAssist').value = assistMode;
      return;
    }
    const reqId = 'ar_' + Date.now().toString(36);
    p2pSession.send({ type: 'assist_req', assistMode: newMode, reqId, matchId: p2pMatchId });
    $('assistWaitDialog').showModal();
  }

  // Populate Mode Dialog form from current rules
  function syncModeDialogForm() {
    $('optSize').value = String(rules.size);
    $('optOpening').value = rules.opening;
    $('optExtraTurn').value = rules.extraTurn ? '1' : '0';
    $('optMisere').value = rules.misere ? '1' : '0';
    $('optPie').value = rules.pieRule ? '1' : '0';
    $('optAssist').value = assistMode;
    if ($('aiStyleSelect')) $('aiStyleSelect').value = aiStyle;
    if ($('ghostPliesSelect')) $('ghostPliesSelect').value = String(ghostPlies);
    if ($('sparringAlertSelect')) $('sparringAlertSelect').value = sparringAlert ? '1' : '0';

    const presetId = Engine.detectPreset(rules);
    document.querySelectorAll('.preset-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.preset === presetId);
    });
    document.querySelectorAll('.mode-opt').forEach(b => {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
  }

  function renderHelpRules() {
    const el = $('helpRulesContent');
    if (!el) return;
    const pairs = [
      [t('helpRulesHeading'), [t('helpRulesBody1'), t('helpRulesBody2')]],
      [t('helpVariantsHeading'), [t('helpVariantsBody')]],
      [t('helpEvalHeading'), [t('helpEvalBody')]]
    ];
    const frag = document.createDocumentFragment();
    for (const [heading, bodies] of pairs) {
      const h = document.createElement('h3');
      h.textContent = heading;
      frag.appendChild(h);
      for (const body of bodies) {
        const p = document.createElement('p');
        p.textContent = body;
        frag.appendChild(p);
      }
    }
    el.replaceChildren(frag);
  }

  function applyTranslations() {
    document.querySelectorAll('[data-text]').forEach(el => {
      const key = el.getAttribute('data-text');
      if (key) el.textContent = t(key);
    });
    const verEl = $('version');
    if (verEl && typeof RELEASE === 'string' && RELEASE) verEl.textContent = RELEASE;
    const shareBtn = $('shareBtn');
    if (shareBtn) {
      shareBtn.setAttribute('aria-label', t('shareNative'));
      shareBtn.setAttribute('title', t('shareNative'));
    }
    const helpBtn = $('helpBtn');
    if (helpBtn) {
      helpBtn.setAttribute('aria-label', t('help'));
      helpBtn.setAttribute('title', t('help'));
    }
    document.querySelectorAll('.close-dialog').forEach(btn => {
      btn.setAttribute('aria-label', t('close'));
      btn.setAttribute('title', t('close'));
    });
    const titleText = t('title');
    if (titleText) document.title = titleText;
    const otherLink = $('moreApps');
    if (otherLink) {
      otherLink.setAttribute('href', 'https://peterkuo.github.io/webApps/');
    }
    populateSetupPresets();
    const swatchNames = { warm: 'bgWarm', parchment: 'bgParchment', sage: 'bgSage', slate: 'bgSlate', walnut: 'bgWalnut', charcoal: 'bgCharcoal' };
    document.querySelectorAll('.bg-swatch').forEach(btn => {
      const lbl = t(swatchNames[btn.dataset.bgTheme]);
      if (lbl) { btn.title = lbl; btn.setAttribute('aria-label', lbl); }
    });
    const picker = $('bgColorPicker');
    if (picker) picker.setAttribute('aria-label', t('bgCustom'));
    applyBgTheme(bgTheme, bgCustom);
    renderHelpRules();
    renderAll();
  }

  function populateLanguageSelect() {
    const sel = $('language');
    if (!sel || !MSGS) return;
    sel.innerHTML = '';
    const autoOpt = document.createElement('option');
    autoOpt.value = 'auto';
    autoOpt.textContent = t('autoDetect');
    sel.appendChild(autoOpt);
    for (const [code, pack] of Object.entries(MSGS)) {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = pack.languageName || code;
      sel.appendChild(opt);
    }
    const saved = readSavedLang();
    sel.value = matchLanguage(new URLSearchParams(location.search).get('lang')) || (saved && Object.hasOwn(MSGS, saved) ? saved : 'auto');
    autoOpt.textContent = t('autoDetect');
    sel.addEventListener('change', () => {
      writeSavedLang(sel.value);
      const firstOpt = sel.querySelector('option[value="auto"]');
      if (firstOpt) firstOpt.textContent = t('autoDetect');
      document.documentElement.lang = getLang();
      document.documentElement.dir = getLang() === 'ar' ? 'rtl' : 'ltr';
      applyTranslations();
    });
    document.documentElement.lang = getLang();
    document.documentElement.dir = getLang() === 'ar' ? 'rtl' : 'ltr';
  }

  function handleUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    const setup = params.get('setup');
    const pos = params.get('pos');

    if (room) {
      joinRemoteRoom(room);
      return true;
    }
    if (setup || pos) {
      const decoded = Engine.decodePosition(setup || pos);
      if (decoded) {
        rules = decoded.rules;
        startState = Engine.cloneState(decoded);
        state = Engine.cloneState(decoded);
        redoStack = [];
        mode = 'ai';
        humanSide = state.turn;
        return true;
      }
    }
    return false;
  }

  function bindEvents() {
    // Close dialog buttons
    document.querySelectorAll('.close-dialog').forEach(btn => {
      btn.addEventListener('click', () => {
        const dlg = btn.closest('dialog');
        if (dlg && dlg.open) dlg.close();
      });
    });

    $('levelSelect').addEventListener('change', e => {
      level = Math.max(1, Math.min(6, Number(e.target.value) || 4));
      saveLocal();
      renderAll();
    });

    $('shareBtn').addEventListener('click', () => openShareDialog(mode === 'setup'));
    $('helpBtn').addEventListener('click', () => $('helpDialog').showModal());

    $('undoBtn').addEventListener('click', doUndo);
    $('forwardBtn').addEventListener('click', doForward);
    $('swapBtn').addEventListener('click', () => {
      if (mode !== 'ai') return;
      humanSide = Engine.otherPlayer(humanSide);
      saveLocal();
      renderAll();
      maybeScheduleAi();
    });

    $('evalBtn').addEventListener('click', () => {
      if (!canUseEvalNow()) return;
      evalOn = !evalOn;
      renderAll();
    });

    if ($('evalBrilliantSelect')) {
      $('evalBrilliantSelect').addEventListener('change', e => {
        const v = e.target.value;
        if (['off', 'prefer', 'active', 'romantic'].includes(v)) {
          brilliantMode = v;
          saveLocal();
          renderAll();
        }
      });
    }

    if ($('aiStyleSelect')) {
      $('aiStyleSelect').addEventListener('change', e => {
        const v = e.target.value;
        if (['normal', 'magician', 'sparring'].includes(v)) {
          aiStyle = v;
          sparringLanded = false;
          sparringHintStage = 0;
          saveLocal();
          renderAll();
        }
      });
    }

    if ($('ghostPliesSelect')) {
      $('ghostPliesSelect').addEventListener('change', e => {
        const n = Number(e.target.value);
        if ([0, 2, 4].includes(n)) {
          ghostPlies = n;
          saveLocal();
          renderAll();
        }
      });
    }

    if ($('sparringAlertSelect')) {
      $('sparringAlertSelect').addEventListener('change', e => {
        sparringAlert = e.target.value === '1';
        saveLocal();
      });
    }

    if ($('sparringHintBtn')) {
      $('sparringHintBtn').addEventListener('click', () => {
        if (mode !== 'ai' || state.finished || state.turn !== humanSide) return;
        const ev = AI.evaluatePosition(state, { evalStrength: 5, brilliantMode: 'active', ghostPlies });
        const bestBr = ev && ev.topMoves ? ev.topMoves.find(m => m.brilliant && m.brilliant.isBrilliant) : null;
        if (!bestBr) {
          showToast(t('sparringNoBrilliant'), $('sparringHintBtn'));
          return;
        }
        sparringHintStage = Math.min(2, sparringHintStage + 1);
        if (sparringHintStage === 1) {
          showToast(`💡 ${t('sparringHintStage1')}: ${tacticLabel(bestBr.brilliant.tag)}`, $('sparringHintBtn'));
        } else {
          showToast(`!! ${t('sparringHintStage2')}: ${bestBr.notation}`, $('sparringHintBtn'));
        }
      });
    }

    if ($('setupPresetSelect')) {
      $('setupPresetSelect').addEventListener('change', e => {
        const id = e.target.value;
        if (!id || !Brilliant) return;
        const preset = Brilliant.BRILLIANT_SETUPS.find(p => p.id === id);
        if (!preset) return;
        const built = Brilliant.buildSetupState(Engine, preset);
        if (!built) return;
        rules = Engine.normalizeRules(built.rules);
        setupState = built;
        renderAll();
        const lang = getLang();
        const note = (preset.summary && (preset.summary[lang] || preset.summary.en)) || '';
        if (note) showToast(note, $('setupPresetSelect'));
      });
    }

    if ($('studyBrilliantJumpBtn')) {
      $('studyBrilliantJumpBtn').addEventListener('click', () => {
        if (mode !== 'study' || !activeStudy || !Array.isArray(activeStudy.brilliantPlies) || !activeStudy.brilliantPlies.length) return;
        stopStudyAuto();
        const nextPly = activeStudy.brilliantPlies.find(p => p > studyPly) ?? activeStudy.brilliantPlies[0];
        setStudyPly(nextPly);
      });
    }

    $('newGameBtn').addEventListener('click', () => {
      if (mode === 'p2p' && p2pRole !== 'host') {
        showToast(t('hostOnlyNewGame'), $('newGameBtn'));
        return;
      }
      const needsConfirm = mode !== 'study' && mode !== 'setup' && !state.finished && state.history.length > 0;
      if (needsConfirm && !newGameConfirmTimer) {
        $('newGameBtn').classList.add('confirm-armed');
        showToast(t('confirmNewGame'), $('newGameBtn'));
        newGameConfirmTimer = setTimeout(() => {
          newGameConfirmTimer = null;
          $('newGameBtn').classList.remove('confirm-armed');
        }, 3500);
        return;
      }
      disarmDestructiveConfirms();
      if (mode === 'study' || mode === 'setup') mode = 'ai';
      studyTakeoverBackup = null;
      startNewGame(null);
    });

    $('modeBtn').addEventListener('click', () => {
      syncModeDialogForm();
      $('modeDialog').showModal();
    });

    $('rulePill').addEventListener('click', () => {
      syncModeDialogForm();
      $('modeDialog').showModal();
    });

    if ($('aiMoveBtn')) {
      $('aiMoveBtn').addEventListener('click', () => {
        const dlg = $('modeDialog');
        if (dlg && dlg.open) dlg.close();
        triggerAiMoveOnce();
      });
    }
    $('studyBtn').addEventListener('click', openStudyDialog);
    $('setupBtn').addEventListener('click', enterSetupMode);
    $('ioBtn').addEventListener('click', openIoDialog);

    $('pieSwapBtn').addEventListener('click', () => {
      if (Engine.canPieSwap(state) && canHumanClickBoard()) {
        commitMove(Engine.SWAP_MOVE, false);
      }
    });

    $('animToggleBtn').addEventListener('click', () => {
      animOn = !animOn;
      saveLocal();
      renderAll();
    });

    document.querySelectorAll('.theme-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        boardTheme = btn.dataset.theme || 'paper';
        saveLocal();
        renderAll();
      });
    });
    document.querySelectorAll('.bg-swatch').forEach(btn => {
      btn.addEventListener('click', () => {
        bgTheme = btn.dataset.bgTheme || 'warm';
        applyBgTheme(bgTheme, bgCustom);
        saveLocal();
      });
    });
    if ($('bgColorPicker')) {
      $('bgColorPicker').addEventListener('input', ev => {
        bgCustom = ev.target.value;
        bgTheme = 'custom';
        applyBgTheme(bgTheme, bgCustom);
        saveLocal();
      });
    }

    // Mode options
    document.querySelectorAll('.mode-opt').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.mode;
        $('modeDialog').close();
        if (nextMode === 'study') {
          openStudyDialog();
        } else if (nextMode === 'setup') {
          enterSetupMode();
        } else {
          closeP2pIfActive();
          studyTakeoverBackup = null;
          mode = nextMode;
          startNewGame(null);
        }
      });
    });

    // Quick Rule Presets
    document.querySelectorAll('.preset-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const preset = Engine.RULE_PRESETS[btn.dataset.preset];
        if (!preset) return;
        rules = Engine.normalizeRules(preset);
        syncModeDialogForm();
        $('modeDialog').close();
        if (mode === 'setup') {
          setupState = Engine.createInitialState(rules);
          renderAll();
        } else {
          if (mode === 'study') mode = 'ai';
          startNewGame(null);
        }
      });
    });

    $('applyRulesBtn').addEventListener('click', () => {
      rules = Engine.normalizeRules({
        size: Number($('optSize').value),
        opening: $('optOpening').value,
        extraTurn: $('optExtraTurn').value === '1',
        misere: $('optMisere').value === '1',
        pieRule: $('optPie').value === '1'
      });
      const reqAssist = $('optAssist').value;
      $('modeDialog').close();
      if (reqAssist !== assistMode) requestAssistChange(reqAssist);
      if (mode === 'setup') {
        setupState = Engine.createInitialState(rules);
        renderAll();
      } else {
        if (mode === 'study') mode = 'ai';
        startNewGame(null);
      }
    });

    $('optAssist').addEventListener('change', e => {
      if (mode === 'p2p') {
        requestAssistChange(e.target.value);
      } else {
        assistMode = e.target.value;
        if (!canUseEvalNow()) evalOn = false;
        saveLocal();
        renderAll();
      }
    });

    // Setup Bar controls
    $('setupResetStdBtn').addEventListener('click', () => {
      setupState = Engine.createInitialState(rules);
      renderAll();
    });
    $('setupClearBtn').addEventListener('click', () => {
      setupState = Engine.createInitialState({ ...rules, opening: 'standard' });
      setupState.rules = Engine.normalizeRules(rules);
      renderAll();
    });
    $('setupTurnBtn').addEventListener('click', () => {
      if (!setupState) return;
      setupState.turn = Engine.otherPlayer(setupState.turn);
      renderAll();
    });
    $('setupStartBtn').addEventListener('click', () => {
      if (!setupState || setupState.edgesRemaining === 0) {
        showToast(t('setupEmptyErr'), $('setupStartBtn'));
        return;
      }
      mode = 'ai';
      humanSide = setupState.turn;
      startNewGame(setupState);
    });
    if ($('setupStartLocalBtn')) {
      $('setupStartLocalBtn').addEventListener('click', () => {
        if (!setupState || setupState.edgesRemaining === 0) {
          showToast(t('setupEmptyErr'), $('setupStartLocalBtn'));
          return;
        }
        mode = 'local';
        startNewGame(setupState);
      });
    }
    if ($('setupStartP2pBtn')) {
      $('setupStartP2pBtn').addEventListener('click', () => {
        if (!setupState || setupState.edgesRemaining === 0) {
          showToast(t('setupEmptyErr'), $('setupStartP2pBtn'));
          return;
        }
        const custom = Engine.cloneState(setupState);
        startHostRoom(custom);
        syncModeDialogForm();
        $('modeDialog').showModal();
      });
    }
    $('setupShareBtn').addEventListener('click', () => openShareDialog(true));

    // Study Bar controls
    $('studySearch').addEventListener('input', renderStudyList);
    document.querySelectorAll('.cat-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        studyCat = btn.dataset.cat || 'all';
        document.querySelectorAll('.cat-btn').forEach(b => b.classList.toggle('active', b === btn));
        renderStudyList();
      });
    });
    $('studyFirstBtn').addEventListener('click', () => { stopStudyAuto(); setStudyPly(0); });
    $('studyPrevBtn').addEventListener('click', () => { stopStudyAuto(); stepStudy(-1); });
    $('studyNextBtn').addEventListener('click', () => { stopStudyAuto(); stepStudy(1); });
    $('studyLastBtn').addEventListener('click', () => { stopStudyAuto(); setStudyPly(studyMoves.length); });
    $('studyAutoBtn').addEventListener('click', () => {
      if (studyAutoTimer) {
        stopStudyAuto();
      } else {
        if (studyPly >= studyMoves.length) setStudyPly(0);
        studyAutoTimer = setInterval(() => stepStudy(1), 900);
        updateControls();
        renderStatus();
      }
    });
    $('studyGuessBtn').addEventListener('click', () => {
      studyGuess = !studyGuess;
      renderAll();
    });
    $('studyTakeoverBtn').addEventListener('click', takeoverFromStudy);
    $('returnStudyBtn').addEventListener('click', returnToStudy);

    // Save / Load Dialog
    $('ioCopyPosBtn').addEventListener('click', () => copyText($('ioPosOutput').value, $('ioCopyPosBtn')));
    $('ioCopyRecBtn').addEventListener('click', () => copyText($('ioRecOutput').value, $('ioCopyRecBtn')));
    $('ioDownloadBtn').addEventListener('click', downloadRecordTxt);
    $('ioImportBtn').addEventListener('click', handleImport);

    // Share Dialog & Result Share
    $('shareNativeBtn').addEventListener('click', () => shareNative($('shareNativeBtn'), mode === 'setup'));
    $('resultShareBtn').addEventListener('click', () => shareNative($('resultShareBtn'), false));
    $('shareCopyLinkBtn').addEventListener('click', () => copyText($('shareUrlInput').value, $('shareCopyLinkBtn')));
    $('shareCopyRecBtn').addEventListener('click', () => {
      const activeSt = mode === 'setup' ? setupState : state;
      copyText(Engine.exportTranscript(activeSt, startState), $('shareCopyRecBtn'));
    });

    // Global Error Escape Hatch buttons
    const resetBtn = $('errorResetBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        clearSavedSettings();
        try { window.location.replace(window.location.href); } catch {
          const box = $('errorEscape');
          if (box) box.hidden = true;
          escapeShown = false;
          startNewGame(null);
        }
      });
    }
    const reloadBtn = $('errorReloadBtn');
    if (reloadBtn) {
      reloadBtn.addEventListener('click', () => {
        try { window.location.replace(window.location.href); } catch {
          const box = $('errorEscape');
          if (box) box.hidden = true;
          escapeShown = false;
        }
      });
    }

    // Backdrop click-to-close on non-consent dialogs
    ['modeDialog', 'studyDialog', 'ioDialog', 'shareDialog', 'helpDialog'].forEach(id => {
      const dlg = $(id);
      if (!dlg) return;
      dlg.addEventListener('click', ev => {
        if (ev.target !== dlg) return;
        const r = dlg.getBoundingClientRect();
        const inside = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
        if (!inside && dlg.open) dlg.close();
      });
    });

    // Unified keyboard shortcuts (? opens help, Esc closes error banner when no dialog open)
    document.addEventListener('keydown', ev => {
      if (ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (ev.key === 'Escape') {
        const box = $('errorEscape');
        if (box && !box.hidden && ![...document.querySelectorAll('dialog')].some(d => d.open)) {
          box.hidden = true;
          escapeShown = false;
        }
        return;
      }
      const active = document.activeElement;
      const tag = active && active.tagName ? active.tagName.toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (active && active.isContentEditable)) return;
      if ([...document.querySelectorAll('dialog')].some(d => d.open)) return;

      if (ev.key === '?') {
        ev.preventDefault();
        $('helpDialog').showModal();
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        if (mode === 'study') { stopStudyAuto(); stepStudy(-1); }
        else if (!$('undoBtn').disabled) doUndo();
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        if (mode === 'study') { stopStudyAuto(); stepStudy(1); }
        else if (!$('forwardBtn').disabled) doForward();
      } else if (ev.key === 'e' || ev.key === 'E') {
        if (canUseEvalNow()) {
          ev.preventDefault();
          evalOn = !evalOn;
          renderAll();
        }
      }
    });

    // Online P2P
    $('createRoomBtn').addEventListener('click', () => startHostRoom(null));
    if ($('roomShareBtn')) {
      $('roomShareBtn').addEventListener('click', () => shareNative($('roomShareBtn'), false));
    }
    if ($('roomCopyLinkBtn')) {
      $('roomCopyLinkBtn').addEventListener('click', () => copyText(buildShareUrl(false), $('roomCopyLinkBtn')));
    }
    $('joinRoomBtn').addEventListener('click', () => joinRemoteRoom($('roomCodeInput').value));
    $('p2pLeaveBtn').addEventListener('click', () => {
      closeP2pIfActive();
      mode = 'ai';
      startNewGame(null);
    });
    $('p2pResignBtn').addEventListener('click', () => {
      if (mode !== 'p2p' || !p2pSession || p2pRole === 'spectator' || state.finished) return;
      if (!resignConfirmTimer) {
        $('p2pResignBtn').classList.add('confirm-armed');
        showToast(t('confirmResign'), $('p2pResignBtn'));
        resignConfirmTimer = setTimeout(() => {
          resignConfirmTimer = null;
          $('p2pResignBtn').classList.remove('confirm-armed');
        }, 3500);
        return;
      }
      disarmDestructiveConfirms();
      const mySide = p2pRole === 'host' ? p2pHostSide : Engine.otherPlayer(p2pHostSide);
      const pkt = { type: 'resign', player: mySide, matchId: p2pMatchId };
      p2pSession.send(pkt);
      if (p2pRole === 'host') p2pSession.sendToSpectators(pkt);
      p2pResignedWinner = Engine.otherPlayer(mySide);
      renderAll();
    });

    // Online Undo Consent
    if ($('undoAcceptBtn')) {
      $('undoAcceptBtn').addEventListener('click', () => {
        $('undoReqDialog').close();
        if (!p2pPendingUndo || !p2pSession) return;
        const { seq, reqId } = p2pPendingUndo;
        p2pPendingUndo = null;
        if (state.ply !== seq) return;
        const prev = Engine.undoMove(state);
        if (!prev) return;
        state = prev;
        redoStack = [];
        p2pSession.send({ type: 'undo_res', accept: true, seq, reqId, matchId: p2pMatchId });
        if (p2pRole === 'host') {
          p2pSession.sendToSpectators({ type: 'undo', seq, matchId: p2pMatchId });
        }
        renderAll();
      });
    }
    if ($('undoDeclineBtn')) {
      $('undoDeclineBtn').addEventListener('click', () => {
        $('undoReqDialog').close();
        if (!p2pPendingUndo || !p2pSession) return;
        const { seq, reqId } = p2pPendingUndo;
        p2pPendingUndo = null;
        p2pSession.send({ type: 'undo_res', accept: false, seq, reqId, matchId: p2pMatchId });
      });
    }

    // Online Assist Consent
    $('assistAcceptBtn').addEventListener('click', () => {
      $('assistReqDialog').close();
      if (!p2pPendingAssist || !p2pSession) return;
      assistMode = p2pPendingAssist.assistMode;
      $('optAssist').value = assistMode;
      if (!canUseEvalNow()) evalOn = false;
      p2pSession.send({
        type: 'assist_res',
        accept: true,
        assistMode,
        reqId: p2pPendingAssist.reqId,
        matchId: p2pMatchId
      });
      p2pPendingAssist = null;
      renderAll();
    });

    $('assistDeclineBtn').addEventListener('click', () => {
      $('assistReqDialog').close();
      if (!p2pPendingAssist || !p2pSession) return;
      p2pSession.send({
        type: 'assist_res',
        accept: false,
        assistMode: p2pPendingAssist.assistMode,
        reqId: p2pPendingAssist.reqId,
        matchId: p2pMatchId
      });
      p2pPendingAssist = null;
    });
  }

  // Global error escape hatch
  window.addEventListener('error', () => showErrorEscape());
  window.addEventListener('unhandledrejection', () => showErrorEscape());

  // Boot
  window.addEventListener('DOMContentLoaded', () => {
    populateLanguageSelect();
    if (!handleUrlParams()) {
      loadLocal();
    }
    bindEvents();
    applyTranslations();
    maybeScheduleAi();
  });
})();
