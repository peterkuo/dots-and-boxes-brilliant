import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const DotsEngine = require(path.join(ROOT, 'engine.js'));
global.DotsEngine = DotsEngine;
const DotsBrilliant = require(path.join(ROOT, 'brilliant.js'));
global.DotsBrilliant = DotsBrilliant;
const DotsAI = require(path.join(ROOT, 'ai.js'));
const DotsClassics = require(path.join(ROOT, 'classics.js'));

test('zero residual parent slug in identity, config, analytics, and downloads', () => {
  const files = [
    'site.js',
    'versions.js',
    'sw.js',
    'manifest.webmanifest',
    'sitemap.xml',
    '.webapp-kit',
    'index.html',
    'app.js',
    'tools/history.mjs',
    'tools/directory-names.mjs',
    'tools/verify.mjs'
  ];
  for (const rel of files) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const badMatches = content.match(/dots-and-boxes(?!-brilliant)/g) || [];
    assert.equal(
      badMatches.length,
      0,
      `${rel} contains residual parent slug "dots-and-boxes": ${badMatches.join(', ')}`
    );
  }
});

test('curated BRILLIANT_SETUPS are all valid, legal, and non-finished', () => {
  assert.ok(Array.isArray(DotsBrilliant.BRILLIANT_SETUPS));
  assert.ok(DotsBrilliant.BRILLIANT_SETUPS.length >= 6);
  for (const preset of DotsBrilliant.BRILLIANT_SETUPS) {
    const st = DotsBrilliant.buildSetupState(DotsEngine, preset);
    assert.ok(st, `Preset ${preset.id} failed to build`);
    assert.equal(st.finished, false, `Preset ${preset.id} should not already be finished`);
    assert.ok(st.edgesRemaining >= 2, `Preset ${preset.id} should have remaining edges`);
  }
});

test('Double-Cross (Hard-Hearted Handout) is detected as brilliant on 3x3 preset', () => {
  const preset = DotsBrilliant.BRILLIANT_SETUPS.find(p => p.id === 'setup-3x3-double-cross');
  assert.ok(preset, 'setup-3x3-double-cross preset exists');
  const st = DotsBrilliant.buildSetupState(DotsEngine, preset);
  const evalRes = DotsAI.evaluatePosition(st, { evalStrength: 6, brilliantMode: 'active', ghostPlies: 4 });
  assert.ok(evalRes && Array.isArray(evalRes.topMoves) && evalRes.topMoves.length > 0);
  const hasDoubleCross = evalRes.topMoves.some(
    m => m.brilliant && m.brilliant.isBrilliant && m.brilliant.tag === 'double_cross_brilliant'
  );
  assert.equal(hasDoubleCross, true, 'Expected a double_cross_brilliant candidate');
  assert.ok(
    Array.isArray(evalRes.topMoves[0].brilliant.ghostPath) && evalRes.topMoves[0].brilliant.ghostPath.length >= 2,
    'Expected multi-ply ghostPath on top candidate'
  );
});

test('Double-Box Sweep is detected as brilliant on 3x3 double-box preset', () => {
  const preset = DotsBrilliant.BRILLIANT_SETUPS.find(p => p.id === 'setup-3x3-double-box');
  assert.ok(preset, 'setup-3x3-double-box preset exists');
  const st = DotsBrilliant.buildSetupState(DotsEngine, preset);
  const evalRes = DotsAI.evaluatePosition(st, { evalStrength: 6, brilliantMode: 'active', ghostPlies: 4 });
  const hasDoubleBox = evalRes.topMoves.some(
    m => m.brilliant && m.brilliant.isBrilliant && m.brilliant.tag === 'double_box_brilliant'
  );
  assert.equal(hasDoubleBox, true, 'Expected a double_box_brilliant candidate');
});

test('AI styles (normal, magician, sparring) all return legal moves', () => {
  const preset = DotsBrilliant.BRILLIANT_SETUPS[0];
  const st = DotsBrilliant.buildSetupState(DotsEngine, preset);
  for (const aiStyle of ['normal', 'magician', 'sparring']) {
    const mv = DotsAI.chooseMove(st, 4, { aiStyle });
    assert.equal(DotsEngine.isLegalMove(st, mv), true, `AI style ${aiStyle} must return a legal move`);
  }
});

test('Classics library includes brilliant studies with brilliantPlies', () => {
  const brStudies = DotsClassics.STUDIES.filter(
    s => s.category === 'brilliant' || (Array.isArray(s.brilliantPlies) && s.brilliantPlies.length > 0)
  );
  assert.ok(brStudies.length >= 3, 'Expected at least 3 studies with brilliantPlies');
  for (const s of brStudies) {
    const r = DotsEngine.normalizeRules(s.rules);
    const parsed = s.moves.map(tok => DotsEngine.parseMove(r.size, tok));
    assert.ok(parsed.every(m => m !== null), `Study ${s.id} has invalid move token`);
    const end = DotsEngine.replayMoves(parsed, r, null);
    assert.ok(end, `Study ${s.id} failed to replay`);
  }
});
