// ALIZÉS v7.0 — entry point. Owns the loop, input, screen state machine,
// campaign flow, camera, BVH/RT wiring and the frame composition.
import { LEVELS, levelAt, createField, ensureField, pruneField } from './core/levels.js';
import { createState, nearestRing, step, autopilot } from './core/physics.js';
import { createCampaign, snapState, finishRun, applyTransition, objectiveProgress } from './core/campaign.js';
import { clamp, lerp, noise1 } from './core/mathx.js';
import { Renderer, IDENT } from './gfx/renderer.js';
import { RayTracePass } from './gfx/rt.js';
import { buildScenery, buildDynamic, buildJet, buildFlame, hexRGB } from './gfx/mesh.js';
import { buildBVH, createScene, pushTri } from './gfx/bvh.js';
import { mat4Multiply, mat4Perspective } from './gfx/glutil.js';
import {
  drawFinale, drawHud, drawPause, drawResults, drawTitle, drawTransition, computeResults,
} from './ui.js';
import { AudioEngine } from './audio.js';

const W = 1280;
const H = 720;
const FIXED = 1 / 120;
const BEST_KEY = 'alizes.v7.bests';
const SETTINGS_KEY = 'alizes.v7.settings';

const glCanvas = document.getElementById('gl');
const gpuCanvas = document.getElementById('gpu');
const hudCanvas = document.getElementById('hud');
const ctx = hudCanvas.getContext('2d', { alpha: true });

const renderer = new Renderer(glCanvas);
renderer.buildSceneryFn = buildScenery;
const rt = new RayTracePass();

const app = {
  screen: 'title',
  levelIndex: 0,
  level: LEVELS[0],
  field: null,
  state: null,
  time: 0,
  muted: false,
  audio: new AudioEngine(),
  bests: loadJSON(BEST_KEY, {}),
  results: null,
  campaign: null,
  practice: false,
  fade: 0,
  endTimer: 0,
  demoT: 0,
  tier: 2,
  quality: 'high',
  view: 0,
  rtStatus: { ok: false, reason: 'pending' },
  transition: null,
  popups: [],
  bursts: [],
  shake: 0,
  viewPopupT: 0,
};

function loadJSON(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') || fallback; } catch { return fallback; }
}
function saveJSON(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* private mode */ }
}

// --- quality tiers ------------------------------------------------------------
const TIERS = ['low', 'medium', 'high'];
const TIER_RES = [0.5, 0.78, 1];
const TIER_DPR = [1, 1, 1.75];
const TIER_SSR = [0, 14, 26];
let renderScale = 1;
let resOverride = 1;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, TIER_DPR[app.tier]);
  renderScale = dpr * TIER_RES[app.tier] * resOverride;
  const w = Math.max(2, Math.round(W * renderScale));
  const h = Math.max(2, Math.round(H * renderScale));
  renderer.resize(w, h);
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  for (const c of [glCanvas, gpuCanvas, hudCanvas]) {
    c.style.width = `${Math.floor(W * scale)}px`;
    c.style.height = `${Math.floor(H * scale)}px`;
  }
  hudCanvas.width = W;
  hudCanvas.height = H;
  if (app.rtStatus.ok) {
    gpuCanvas.width = w;
    gpuCanvas.height = h;
  }
}
window.addEventListener('resize', resize);

function applyTier() {
  app.quality = TIERS[app.tier];
  resize();
}

// --- camera -------------------------------------------------------------------
// World: plane flies +Z. Camera trails the flight line (camX/camY) at eye height.
const camera = { eye: [0, 0, 0], look: [0, 0, 40], up: [0, 1, 0], focal: 900, roll: 0, pitch: 0 };

function syncCamera(dt, exact = false) {
  const s = app.state;
  if (!s) return;
  const k = exact ? 1 : 1 - Math.exp(-dt * 8.5);
  camera.roll = lerp(camera.roll, s.roll, k);
  camera.pitch = lerp(camera.pitch, s.pitch, k);
  const back = app.view === 1 ? 16 : app.view === 2 ? 2.5 : 8.5;
  const height = app.view === 2 ? 0.15 : app.view === 1 ? 3.4 : 1.35;
  const eyeX = lerp(camera.eye[0] || s.camX, s.camX * 0.96, k);
  const eyeY = lerp(camera.eye[1] || s.camY, s.camY * 0.8 + height, k);
  const eyeZ = lerp(camera.eye[2] || s.dist, s.dist - back, k);
  camera.eye = [eyeX, eyeY, eyeZ];
  const lookX = lerp(camera.look[0] || s.camX, s.camX + camera.roll * 1.6, k);
  const lookY = lerp(camera.look[1] || s.camY, s.camY + camera.pitch * 4.5, k);
  const lookZ = lerp(camera.look[2] || s.dist + 40, s.dist + 44, k);
  camera.look = [lookX, lookY, lookZ];
  camera.up = [Math.sin(camera.roll * 0.55), Math.cos(camera.roll * 0.55), 0];
  const over = Math.max(0, s.speed / s.cruise - 1);
  const vf = app.view === 1 ? 0.8 : app.view === 2 ? 1.22 : 1;
  const targetFocal = 900 * vf * (1 - (s.boosting ? 0.115 : 0) - over * 0.055);
  camera.focal = lerp(camera.focal, targetFocal, k);
}

function projection() {
  const fovY = 2 * Math.atan(H / 2 / camera.focal);
  return mat4Perspective(fovY, W / H, 0.1, 900);
}

// --- run setup ----------------------------------------------------------------
function startRun(index, opts = {}) {
  app.levelIndex = clamp(index, 0, LEVELS.length - 1);
  app.level = LEVELS[app.levelIndex];
  renderer.setLevel(app.level);

  let state;
  let field;
  if (opts.carry) {
    // campaign transition: keep counters, shift the field ahead of current dist
    state = applyTransition(opts.carry, app.level);
    field = createField(app.level);
    field.nextZ = state.dist + 62;
    field.nextStarZ = state.dist + 80;
    field.nextGateZ = state.dist + 160;
    field.nextTrafficZ = state.dist + 120;
    app.campaign = opts.campaign;
    app.campaign.sector = app.levelIndex;
    app.campaign.snap = snapState(state);
  } else {
    field = ensureField(createField(app.level), app.level, 1500);
    state = createState(app.level, field);
    if (opts.campaign) {
      app.campaign = opts.campaign;
      app.campaign.snap = snapState(state);
      app.campaign.sector = app.levelIndex;
    } else {
      app.campaign = null;
    }
  }
  app.practice = !opts.campaign;
  app.runSnap = snapState(state); // per-sector stats even without a campaign
  ensureField(field, app.level, state.dist + 1600);

  app.field = field;
  app.state = state;
  app.popups = [];
  app.bursts = [];
  app.screen = 'play';
  app.fade = 0.55;
  app.endTimer = 0;
  app.results = null;
  app.transition = null;
  camera.eye = [state.camX, state.camY + 1.35, state.dist - 8.5];
  camera.look = [state.camX, state.camY, state.dist + 44];
  camera.focal = 900;
  camera.roll = 0;
  camera.pitch = 0;
  syncCamera(1, true);
  if (!opts.silent) app.audio.ui(true);
}

function simulate(state, field, seconds, until) {
  let s = state;
  const frames = Math.round(seconds / FIXED);
  for (let i = 0; i < frames; i += 1) {
    ensureField(field, app.level, s.dist + 1600);
    if (i % 40 === 0) pruneField(field, s.dist);
    s = step(s, autopilot(s, field), FIXED, app.level, field).state;
    if (until && until(s, field)) break;
    if (s.over) break;
  }
  Object.assign(state, s);
  return state;
}

// --- input --------------------------------------------------------------------
const keys = new Set();
const pointer = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
let input = { x: 0, y: 0, boost: false, brake: false, roll: false };
let rollQueued = false;

function keyDown(e) {
  const k = e.key;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Enter'].includes(k)) e.preventDefault();
  keys.add(k.toLowerCase());
  app.audio.start();
  app.audio.resume();
  if (k === 'm' || k === 'M') {
    app.muted = !app.muted;
    app.audio.setMuted(app.muted);
    saveJSON(SETTINGS_KEY, { muted: app.muted, tier: app.tier });
  }
  if (k === 'f' || k === 'F') toggleFullscreen();
  if (k === 'b' || k === 'B') rollQueued = true;

  if (app.screen === 'title') {
    if (k === ' ' || k === 'Enter') {
      startRun(0, { campaign: createCampaign(0) });
      app.audio.ui(true);
    } else if (/^[1-9]$/.test(k) && Number(k) <= LEVELS.length) {
      startRun(Number(k) - 1);
      app.audio.ui(true);
    }
  } else if (app.screen === 'play') {
    if (k === 'Escape') { app.screen = 'pause'; app.audio.ui(false); }
    else if (k === 'v' || k === 'V') cycleView();
  } else if (app.screen === 'pause') {
    if (k === 'Escape' || k === 'Enter') { app.screen = 'play'; app.audio.ui(true); }
    else if (k === 'v' || k === 'V') cycleView();
    else if (k === 'r' || k === 'R') startRun(app.levelIndex, app.campaign ? { campaign: app.campaign } : {});
    else if (k === 'q' || k === 'Q') { app.screen = 'title'; resetDemo(); }
  } else if (app.screen === 'results') {
    if (k === 'Enter') nextAfterResults();
    else if (k === 'r' || k === 'R') startRun(app.levelIndex, app.campaign ? { campaign: app.campaign } : {});
    else if (k === 'q' || k === 'Q') { app.screen = 'title'; resetDemo(); }
  } else if (app.screen === 'finale') {
    if (k === 'Enter' || k === ' ') { app.screen = 'title'; resetDemo(); }
  } else if (app.screen === 'transition') {
    // auto-advances; Enter skips the wait
    if (k === 'Enter') app.transition && (app.transition.t = 0.01);
  }
}
window.addEventListener('keydown', keyDown);
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

function toggleFullscreen() {
  const el = document.documentElement;
  if (!document.fullscreenElement) el.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.().catch(() => {});
}

const VIEW_NAMES = ['Poursuite', 'Plan large', 'Cockpit'];
function cycleView() {
  app.view = (app.view + 1) % 3;
  addPopup(VIEW_NAMES[app.view].toUpperCase(), W / 2, H * 0.2, { color: '#eafffb', size: 18 });
  app.audio.ui(true);
}

function toLocal(e) {
  const r = hudCanvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
}

hudCanvas.style.pointerEvents = 'auto';
hudCanvas.addEventListener('pointerdown', (e) => {
  app.audio.start();
  app.audio.resume();
  const p = toLocal(e);
  if (app.screen === 'title') {
    startRun(0, { campaign: createCampaign(0) });
    app.audio.ui(true);
    return;
  }
  if (app.screen === 'play') {
    pointer.active = true;
    pointer.id = e.pointerId;
    pointer.ox = p.x; pointer.oy = p.y; pointer.x = p.x; pointer.y = p.y;
    hudCanvas.setPointerCapture?.(e.pointerId);
  } else if (app.screen === 'pause') {
    app.screen = 'play';
  } else if (app.screen === 'results') {
    nextAfterResults();
  } else if (app.screen === 'finale') {
    app.screen = 'title'; resetDemo();
  }
});
hudCanvas.addEventListener('pointermove', (e) => {
  if (!pointer.active || e.pointerId !== pointer.id) return;
  const p = toLocal(e);
  pointer.x = p.x; pointer.y = p.y;
});
function endPointer(e) {
  if (e.pointerId === pointer.id) { pointer.active = false; pointer.id = null; }
}
hudCanvas.addEventListener('pointerup', endPointer);
hudCanvas.addEventListener('pointercancel', endPointer);

function readInput() {
  const k = keys;
  let x = 0, y = 0;
  if (k.has('arrowleft') || k.has('a') || k.has('q')) x -= 1;
  if (k.has('arrowright') || k.has('d')) x += 1;
  if (k.has('arrowup') || k.has('w') || k.has('z')) y += 1;
  if (k.has('arrowdown') || k.has('s')) y -= 1;
  if (pointer.active) {
    x += clamp((pointer.x - pointer.ox) / 150, -1, 1);
    y += clamp(-(pointer.y - pointer.oy) / 150, -1, 1);
  }
  let boost = k.has('shift') || k.has(' ');
  let brake = k.has('control') || k.has('x');
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const gp of pads) {
    if (!gp) continue;
    const gx = gp.axes[0] || 0, gy = gp.axes[1] || 0;
    if (Math.abs(gx) > 0.14) x += gx;
    if (Math.abs(gy) > 0.14) y -= gy;
    if ((gp.buttons[7] && gp.buttons[7].value > 0.3) || (gp.buttons[0] && gp.buttons[0].pressed)) boost = true;
    if ((gp.buttons[6] && gp.buttons[6].value > 0.3) || (gp.buttons[1] && gp.buttons[1].pressed)) brake = true;
    if (gp.buttons[2] && gp.buttons[2].pressed) rollQueued = true;
    break;
  }
  const roll = rollQueued;
  rollQueued = false;
  return { x: clamp(x, -1, 1), y: clamp(y, -1, 1), boost, brake, roll };
}

// --- popups / bursts (HUD overlay FX) -----------------------------------------
function addPopup(text, x, y, { color = '#fff', size = 22, life = 1 } = {}) {
  app.popups.push({ text, x, y, color, size, life, max: life });
}
function addBurst(x, y, { color = 'rgba(190,255,246,1)', r0 = 40, r1 = 240, width = 6, life = 0.5 } = {}) {
  app.bursts.push({ x, y, color, r0, r1, width, life, max: life });
}
function updateFx(dt) {
  for (const p of app.popups) { p.life -= dt; p.y -= dt * 26; }
  app.popups = app.popups.filter((p) => p.life > 0);
  for (const b of app.bursts) b.life -= dt;
  app.bursts = app.bursts.filter((b) => b.life > 0);
}
function drawFx(c) {
  for (const b of app.bursts) {
    const t = 1 - b.life / b.max;
    c.save();
    c.globalAlpha = (1 - t) * 0.9;
    c.strokeStyle = b.color;
    c.lineWidth = b.width * (1 - t * 0.6);
    c.beginPath();
    c.arc(b.x, b.y, b.r0 + (b.r1 - b.r0) * t, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }
  for (const p of app.popups) {
    const a = clamp(p.life / p.max * 1.6, 0, 1);
    c.save();
    c.globalAlpha = a;
    c.font = `800 ${p.size}px "Inter", system-ui, sans-serif`;
    c.fillStyle = p.color;
    c.textAlign = 'center';
    c.shadowColor = 'rgba(0,0,0,0.6)';
    c.shadowBlur = 8;
    c.fillText(p.text, p.x, p.y);
    c.restore();
  }
}

// --- demo flight behind the title ---------------------------------------------
function resetDemo() {
  app.demoField = ensureField(createField(app.level), app.level, 1200);
  app.demoState = createState(app.level, app.demoField);
  app.demoT = 0;
}
function updateDemo(dt) {
  if (!app.demoState) resetDemo();
  const s = app.demoState;
  ensureField(app.demoField, app.level, s.dist + 1400);
  app.demoState = step(s, autopilot(s, app.demoField), dt, app.level, app.demoField).state;
  if (app.demoState.dist > 5000) resetDemo();
  app.state = app.demoState;
  app.field = app.demoField;
  syncCamera(dt, false);
}

// --- events -------------------------------------------------------------------
function handleEvents(events) {
  const s = app.state;
  for (const e of events) {
    if (e.type === 'thread') {
      const px = W / 2 + (e.ring.ox - s.camX) * 30;
      const py = H * 0.46 - (e.ring.oy - s.camY) * 26;
      addPopup(`+${e.total}`, px, py, { color: e.gold ? '#ffe89a' : '#eafffb', size: e.gold ? 34 : 26 });
      if (e.gold) addPopup('ANNEAU D’OR', px, py - 34, { color: '#ffd45c', size: 15 });
      if (e.perfect) addPopup('PLEIN AXE', px, py - (e.gold ? 54 : 32), { color: '#9ff5e8', size: 14 });
      app.audio.ring(e.gold);
      if (e.gold && navigator.vibrate) navigator.vibrate(14);
      s.shake = Math.min(1, s.shake + (e.gold ? 0.35 : 0.14));
      addBurst(W / 2, H * 0.47, { color: e.gold ? 'rgba(255,220,120,1)' : 'rgba(190,255,246,1)', r1: e.gold ? 320 : 230 });
    } else if (e.type === 'graze') {
      addPopup(`FRÔLÉ +${e.points}`, W / 2 + (e.ring.ox - s.camX) * 30, H * 0.43, { color: '#9ff5e8', size: 17 });
      app.audio.graze();
    } else if (e.type === 'miss') {
      addPopup('RATÉ', W / 2 + (e.ring.ox - s.camX) * 26, H * 0.42, { color: '#ff9a8f', size: 20 });
    } else if (e.type === 'chainLost') {
      addPopup(`CHAÎNE PERDUE · ${e.combo}`, W / 2, H * 0.34, { color: '#ffb3a6', size: 16 });
    } else if (e.type === 'star') {
      addPopup(`ÉNERGIE +${e.points}`, W / 2 + (e.star.ox - s.camX) * 30, H * 0.44, { color: '#9ff5e8', size: 20 });
      app.audio.star();
      addBurst(W / 2 + (e.star.ox - s.camX) * 30, H * 0.45, { color: 'rgba(159,245,232,1)', r1: 150, width: 4 });
    } else if (e.type === 'gate') {
      addPopup(`PORTE +${e.points}`, W / 2 + (e.gate.ox - s.camX) * 28, H * 0.45, { color: app.level.ring.lit, size: 26 });
      addPopup('+4,5 s', W / 2 + (e.gate.ox - s.camX) * 28, H * 0.45 - 30, { color: '#eafffb', size: 16 });
      app.audio.gate();
      addBurst(W / 2, H * 0.47, { color: app.level.ring.light, r1: 280 });
    } else if (e.type === 'gateMiss') {
      addPopup('PORTE RATÉE', W / 2, H * 0.4, { color: '#ff9a8f', size: 17 });
    } else if (e.type === 'barrel') {
      addPopup('TONNEAU +75', W / 2, H * 0.38, { color: '#9ff5e8', size: 18 });
      app.audio.barrel();
    } else if (e.type === 'hit') {
      addPopup(`−${Math.round(e.penalty)} s`, W / 2, H * 0.45, { color: '#ff7b6b', size: 32 });
      if (e.hull <= 1) addPopup('COQUE CRITIQUE', W / 2, H * 0.45 - 40, { color: '#ff5f6d', size: 16 });
      if (e.hull <= 0) addPopup('COQUE PERDUE', W / 2, H * 0.4, { color: '#ff5f6d', size: 30 });
      app.audio.hull();
      if (navigator.vibrate) navigator.vibrate(60);
      addBurst(W / 2, H * 0.56, { color: 'rgba(255,120,90,1)', r1: 260 });
    }
  }
  if (events.some((e) => e.type === 'thread' || e.type === 'gate')) app.audio.resume();
}

// --- run end / campaign -------------------------------------------------------
function nextAfterResults() {
  if (app.results && app.results.won && !app.practice && app.campaign && app.campaign.transition > 0) {
    // transition pending: Enter skips to it handled by transition timer; fall through
  }
  if (app.results && app.results.action === 'transition') {
    const t = app.results;
    startRun(t.next, { carry: t.carry, campaign: app.campaign });
    return;
  }
  app.screen = 'title';
  resetDemo();
}

function finishRunFlow() {
  const state = app.state;
  const camp = app.campaign;
  // practice runs (no campaign) still need a snapshot for the stats panel
  const source = camp || Object.assign(createCampaign(app.levelIndex), { snap: app.runSnap });
  const out = finishRun(source, state, app.levelIndex, { practice: app.practice || !camp });
  // computed after finishRun so the sector objective bonus is inside the score
  const res = computeResults(state, app.levelIndex);

  // record
  const key = app.level.id;
  const prev = app.bests[key] || 0;
  res.record = res.score > prev;
  if (res.record) { app.bests[key] = res.score; saveJSON(BEST_KEY, app.bests); }

  res.stats = out.stats;
  res.objectiveMet = out.objectiveMet;
  res.objective = out.objective;
  res.action = out.action;
  res.won = out.action === 'transition' || out.action === 'finale' ? true : res.won;

  if (out.action === 'transition') {
    res.next = out.next;
    res.carry = state;
    app.results = res;
    app.transition = {
      t: 1.7, from: app.level, to: levelAt(out.next),
      stats: out.stats, objectiveMet: out.objectiveMet, met: out.objectiveMet,
    };
    app.screen = 'transition';
    app.audio.objective();
    return;
  }
  if (out.action === 'finale') {
    app.results = { ...res, total: out.total, rank: out.rank };
    app.screen = 'finale';
    app.audio.fanfare();
    return;
  }
  app.results = res;
  app.screen = 'results';
  app.audio.fanfare();
}

// --- update -------------------------------------------------------------------
function update(dt) {
  app.time += dt;
  if (app.frozen) return;

  if (app.screen === 'title') {
    updateDemo(dt);
    app.audio.setIdle();
    updateFx(dt);
    return;
  }
  if (app.screen === 'pause' || app.screen === 'results' || app.screen === 'finale') return;

  if (app.screen === 'transition') {
    app.transition.t -= dt;
    updateFx(dt);
    if (app.transition.t <= 0) {
      const t = app.transition;
      app.transition = null;
      startRun(t.from === t.to ? app.levelIndex + 1 : LEVELS.indexOf(t.to), {
        carry: app.results.carry, campaign: app.campaign,
      });
    }
    return;
  }

  // play
  input = readInput();
  const s = app.state;
  const field = app.field;
  ensureField(field, app.level, s.dist + 1600);

  const steps = Math.min(5, Math.max(1, Math.round(dt / FIXED)));
  const sub = dt / steps;
  const events = [];
  let cur = s;
  for (let i = 0; i < steps; i += 1) {
    const res = step(cur, input, sub, app.level, field);
    cur = res.state;
    events.push(...res.events);
    if (cur.over) break;
  }
  app.state = cur;
  handleEvents(events);
  pruneField(field, cur.dist);
  syncCamera(dt);
  updateFx(dt);
  app.audio.setFlight(cur.speed / cur.cruise, cur.boosting);
  app.shake = cur.shake;

  if (cur.over) {
    app.endTimer += dt;
    if (app.endTimer > 1.15) finishRunFlow();
  }
}

// --- BVH (static scene for the WebGPU RT pass) --------------------------------
let lastBvhVersion = -1;
let bvhData = null;
renderer.onSceneryRebuild = (parts) => {
  // built lazily in render when version changed
};
function buildBVHForScenery() {
  const entry = [...renderer.meshCache.values()].sort((a, b) => Math.abs(a.z0 - (app.state ? app.state.dist : 0)) - Math.abs(b.z0 - (app.state ? app.state.dist : 0)))[0];
  if (!entry) return;
  const scene = createScene();
  for (const part of [entry.parts.main, entry.parts.ground, entry.parts.river]) {
    if (!part || !part.indices) continue;
    const v = part.v;
    const idx = part.i;
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 9, b = idx[i + 1] * 9, c = idx[i + 2] * 9;
      pushTri(
        scene,
        [v[a], v[a + 1], v[a + 2]],
        [v[b], v[b + 1], v[b + 2]],
        [v[c], v[c + 1], v[c + 2]],
        [v[a + 6], v[a + 7], v[a + 8]],
        [v[b + 6], v[b + 7], v[b + 8]],
        [v[c + 6], v[c + 7], v[c + 8]],
      );
    }
  }
  bvhData = buildBVH(scene);
  if (rt.ok) rt.setBVH(bvhData);
}

/** Ring sphere-chains for the RT reflection pass (rings reflect in water). */
function ringSpheres() {
  const out = new Float32Array(512 * 4);
  let n = 0;
  const s = app.state;
  const field = app.field;
  if (!s || !field) { out[3] = 0; return out; }
  for (const r of field.rings) {
    if (n + 10 > 511) break;
    if (r.judged && r.result === 'thread') continue;
    const rel = r.z - s.dist;
    if (rel < -10 || rel > 380) continue;
    const spheres = 8;
    for (let i = 0; i < spheres; i += 1) {
      const a = (i / spheres) * Math.PI * 2;
      out[n * 4] = r.ox + Math.cos(a) * r.r;
      out[n * 4 + 1] = r.oy + Math.sin(a) * r.r;
      out[n * 4 + 2] = r.z;
      out[n * 4 + 3] = 0.34;
      n += 1;
    }
  }
  if (n < 512) out[n * 4 + 3] = 0; // terminator (w = 0)
  return out;
}

// --- render -------------------------------------------------------------------
function render() {
  const s = app.state;
  ctx.clearRect(0, 0, W, H);
  if (!s || !app.field) return;

  const level = app.level;
  const tier = app.tier;
  const showJet = app.view !== 2 && (app.screen === 'play' || app.screen === 'pause' || app.screen === 'transition');

  // lighting from the level palette
  const sun = level.sun;
  const sunDir = norm([
    (sun.x - 0.5) * 2.2,
    Math.max(0.14, sun.y) + 0.35,
    -0.55,
  ]);
  const sunCore = hexRGB(sun.core);
  const sunHalo = hexRGB(sun.halo);
  const sunColor = mixv(sunCore, sunHalo, 0.4).map((c) => c * 1.25);
  const ambSky = hexRGB(level.haze).map((c) => c * 0.42);
  const ambGround = hexRGB(level.floor[1]).map((c) => c * 0.3);
  const fogColor = hexRGB(level.fog);
  const hazeColor = hexRGB(level.haze);

  // dynamic mesh
  const dynMesh = buildDynamic(level, app.field, s, app.time);
  const dynamicGl = renderer.updateDynamic(dynMesh);

  // jet model: T * Rz(roll) * Rx(pitch)
  const jetPos = [s.camX, s.camY - 0.45, s.dist + 9.5];
  const jetModel = trs(jetPos[0], jetPos[1], jetPos[2], s.roll, s.pitch);

  const rtActive = rt.ok && tier >= 2 && !app.frozen;

  renderer.render({
    eye: camera.eye,
    look: camera.look,
    up: camera.up,
    proj: projection(),
    time: app.time,
    field: app.field,
    state: s,
    tier,
    sunDir,
    sunColor,
    sunCore: sunCore.map((c) => c * 1.4),
    sunHalo,
    sunR: sun.r,
    ambSky,
    ambGround,
    fogColor,
    hazeColor,
    fogDensity: 0.0062,
    stars: level.stars || 0,
    aurora: level.aurora ? 1 : 0,
    clouds: (level.clouds || 0) * (tier >= 2 ? 1 : 0.6),
    groundReflect: level.reflective === 'floor' ? 0.96 : 0,
    groundMode: level.reflective === 'floor' ? 2 : 0,
    riverReflect: level.noRiver ? 0 : 0.85,
    riverMode: level.noRiver ? 0 : 1,
    dynamicGl,
    jetGl: app.jetGl,
    jetModel,
    showJet,
    flameGl: app.flameGl,
    flameModel: jetModel,
    boosting: s.boosting && showJet,
    ssrSteps: rtActive ? 0 : TIER_SSR[tier], // RT overlay replaces SSR when active
    bloomThreshold: 0.72,
    bloomAmt: tier >= 1 ? 0.55 : 0.3,
    exposure: 1.06,
    flash: s.flash * 0.5,
    hitFlash: s.hitFlash,
    fade: clamp(app.fade, 0, 1),
    speedFx: clamp((s.speed / s.cruise - 0.55) * 1.15, 0, 1) * (level.speedSense || 1) * (tier >= 1 ? 1 : 0.4),
    rtActive,
  });

  // WebGPU ray-traced reflections overlay
  if (rtActive) {
    if (renderer.bvhVersion !== lastBvhVersion) {
      lastBvhVersion = renderer.bvhVersion;
      buildBVHForScenery();
    }
    if (bvhData || rt.triCount) {
      rt.setRings(ringSpheres());
      rt.render({
        invVP: invert(multiply(projection(), lookAt(camera.eye, camera.look, camera.up))),
        camPos: camera.eye,
        sunDir,
        sunCore: sunCore.map((c) => c * 1.4),
        sunHalo,
        skyStops: level.sky,
        sunR: sun.r,
        stars: level.stars || 0,
        riverOn: level.noRiver ? 0 : 1,
        groundY: -4.2,
        riverY: -4.02,
        floorReflect: level.reflective === 'floor' ? 1 : 0,
        time: app.time,
        exposure: 1.0,
        blendPrev: 0.3,
        jetBox: [jetPos[0], jetPos[1], jetPos[2], 2.6],
      });
    }
  }

  // --- HUD overlay -----------------------------------------------------------
  const obj = objectiveProgress(level, s, app.campaign ? app.campaign.snap : app.runSnap);
  // radar sources
  s.radarRings = app.field.rings;
  s.radarGates = app.field.gates;
  s.radarStars = app.field.stars;

  if (app.screen === 'play' || app.screen === 'pause' || app.screen === 'transition') {
    drawHud(ctx, { state: s, level, campaign: app.campaign, time: app.time, W, H, objective: obj });
  }
  drawFx(ctx);

  if (app.screen === 'title') drawTitle(ctx, app, W, H);
  else if (app.screen === 'pause') drawPause(ctx, app, W, H, level);
  else if (app.screen === 'results' && app.results) {
    drawResults(ctx, app, W, H, {
      results: app.results,
      level,
      nextLabel: app.results.action === 'transition' ? 'SECTEUR SUIVANT' : 'RETOUR AU MENU',
    });
  } else if (app.screen === 'transition' && app.transition) {
    drawTransition(ctx, app, W, H, app.transition);
  } else if (app.screen === 'finale' && app.results) {
    drawFinale(ctx, app, W, H, {
      total: app.results.total,
      rank: app.results.rank,
      sectorScores: app.campaign ? app.campaign.sectorScores : [],
      objectives: app.campaign ? app.campaign.objectives : [],
    });
  }
}

// --- small matrix helpers (camera only) ---------------------------------------
function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function mixv(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
function multiply(a, b) { return mat4Multiply(a, b); }
function invert(m) {
  // local invert (glutil export exists but keep import list tight)
  return invertMat4(m);
}
function lookAt(eye, center, up) {
  return lookAtMat4(eye, center, up);
}
function trs(x, y, z, roll, pitch) {
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  // Rz(roll) * Rx(pitch), then translation
  const m = new Float32Array(16);
  m[0] = cr; m[1] = sr; m[2] = 0;
  m[4] = -sr * cp; m[5] = cr * cp; m[6] = sp;
  m[8] = sr * sp; m[9] = -cr * sp; m[10] = cp;
  m[12] = x; m[13] = y; m[14] = z; m[15] = 1;
  return m;
}
function invertMat4(m) {
  const inv = new Float32Array(16);
  const [a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15] = m;
  inv[0] = a5 * a10 * a15 - a5 * a11 * a14 - a9 * a6 * a15 + a9 * a7 * a14 + a13 * a6 * a11 - a13 * a7 * a10;
  inv[4] = -a4 * a10 * a15 + a4 * a11 * a14 + a8 * a6 * a15 - a8 * a7 * a14 - a12 * a6 * a11 + a12 * a7 * a10;
  inv[8] = a4 * a9 * a15 - a4 * a11 * a13 - a8 * a5 * a15 + a8 * a7 * a13 + a12 * a5 * a11 - a12 * a7 * a9;
  inv[12] = -a4 * a9 * a14 + a4 * a10 * a13 + a8 * a5 * a14 - a8 * a6 * a13 - a12 * a5 * a10 + a12 * a6 * a9;
  inv[1] = -a1 * a10 * a15 + a1 * a11 * a14 + a9 * a2 * a15 - a9 * a3 * a14 - a13 * a2 * a11 + a13 * a3 * a10;
  inv[5] = a0 * a10 * a15 - a0 * a11 * a14 - a8 * a2 * a15 + a8 * a3 * a14 + a12 * a2 * a11 - a12 * a3 * a10;
  inv[9] = -a0 * a9 * a15 + a0 * a11 * a13 + a8 * a1 * a15 - a8 * a3 * a13 - a12 * a1 * a11 + a12 * a3 * a9;
  inv[13] = a0 * a9 * a14 - a0 * a10 * a13 - a8 * a1 * a14 + a8 * a2 * a13 + a12 * a1 * a10 - a12 * a2 * a9;
  inv[2] = a1 * a6 * a15 - a1 * a7 * a14 - a5 * a2 * a15 + a5 * a3 * a14 + a13 * a2 * a7 - a13 * a3 * a6;
  inv[6] = -a0 * a6 * a15 + a0 * a7 * a14 + a4 * a2 * a15 - a4 * a3 * a14 - a12 * a2 * a7 + a12 * a3 * a6;
  inv[10] = a0 * a5 * a15 - a0 * a7 * a13 - a4 * a1 * a15 + a4 * a3 * a13 + a12 * a1 * a7 - a12 * a3 * a5;
  inv[14] = -a0 * a5 * a14 + a0 * a6 * a13 + a4 * a1 * a14 - a4 * a2 * a13 - a12 * a1 * a6 + a12 * a2 * a5;
  inv[3] = -a1 * a6 * a11 + a1 * a7 * a10 + a5 * a2 * a11 - a5 * a3 * a10 - a9 * a2 * a7 + a9 * a3 * a6;
  inv[7] = a0 * a6 * a11 - a0 * a7 * a10 - a4 * a2 * a11 + a4 * a3 * a10 + a8 * a2 * a7 - a8 * a3 * a6;
  inv[11] = -a0 * a5 * a11 + a0 * a7 * a9 + a4 * a1 * a11 - a4 * a3 * a9 - a8 * a1 * a7 + a8 * a3 * a5;
  inv[15] = a0 * a5 * a10 - a0 * a6 * a9 - a4 * a1 * a10 + a4 * a2 * a9 + a8 * a1 * a6 - a8 * a2 * a5;
  let det = a0 * inv[0] + a1 * inv[4] + a2 * inv[8] + a3 * inv[12];
  if (!det) return IDENT;
  det = 1 / det;
  for (let i = 0; i < 16; i += 1) inv[i] *= det;
  return inv;
}
function lookAtMat4(eye, center, up) {
  let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  const o = new Float32Array(16);
  o[0] = xx; o[1] = yx; o[2] = zx;
  o[4] = xy; o[5] = yy; o[6] = zy;
  o[8] = xz; o[9] = yz; o[10] = zz;
  o[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  o[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  o[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  o[15] = 1;
  return o;
}

// --- adaptive quality ----------------------------------------------------------
const AUTO = { ema: 0, frames: 0, good: 0, cap: 2, manual: false };
function autoQuality(rawDt) {
  if (app.frozen || AUTO.manual) return;
  if (!(rawDt > 0) || rawDt > 0.5) { AUTO.frames = 0; return; }
  AUTO.ema = AUTO.ema ? AUTO.ema * 0.84 + rawDt * 0.16 : rawDt;
  AUTO.frames += 1;
  if (AUTO.frames < 12) return;
  const ms = AUTO.ema * 1000;
  if (ms <= 60 && AUTO.frames < 24) return;
  AUTO.frames = 0;
  if (ms > 24 && app.tier > 0) {
    AUTO.cap = Math.max(0, app.tier - (ms > 55 ? 2 : 1));
    AUTO.good = 0;
    app.tier = AUTO.cap;
    applyTier();
  } else if (ms < 18.5 && app.tier < AUTO.cap) {
    AUTO.good += 1;
    if (AUTO.good >= 9) { app.tier += 1; applyTier(); AUTO.good = 0; }
  } else {
    AUTO.good = 0;
  }
}

// --- loop ----------------------------------------------------------------------
let last = 0;
function frame(now) {
  if (!last) last = now;
  let dt = (now - last) / 1000;
  last = now;
  const rawDt = dt;
  dt = Math.min(dt, 0.05);
  if (app.fade > 0) app.fade = Math.max(0, app.fade - dt * 1.6);
  autoQuality(rawDt);
  update(dt);
  render();
  requestAnimationFrame(frame);
}

// --- QA shot hooks (?shot=...) -------------------------------------------------
function setupShots() {
  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  if (!shot) return false;
  app.frozen = true;
  app.fade = 0;
  app.time = 11.4;
  const lvl = clamp(Number(params.get('level') || 0), 0, 3);
  const forcedTier = params.get('quality');
  if (forcedTier && TIERS.includes(forcedTier)) {
    app.tier = TIERS.indexOf(forcedTier);
    AUTO.manual = true;
    applyTier();
  }
  if (shot === 'title') {
    resetDemo();
    simulate(app.demoState, app.demoField, 18);
    app.state = app.demoState;
    app.field = app.demoField;
    app.screen = 'title';
    syncCamera(1, true);
  } else if (shot === 'play' || shot === 'bank' || shot === 'ring') {
    startRun(lvl, { silent: true });
    if (shot === 'ring') {
      simulate(app.state, app.field, 90, (st) => {
        const r = nearestRing(app.field, st.dist, 60);
        return !!r && r.z - st.dist < 12 && r.z - st.dist > 9 && Math.abs(r.ox - st.camX) < 0.7;
      });
    } else {
      simulate(app.state, app.field, 26);
    }
    if (shot === 'bank') { app.state.roll = -0.58; camera.roll = -0.58; }
    syncCamera(1, true);
  } else if (shot === 'end') {
    startRun(lvl, { silent: true });
    simulate(app.state, app.field, 140);
    app.state.over = true;
    app.state.crashed = false;
    app.state.dist = Math.max(app.state.dist, app.state.goal);
    finishRunFlow();
    app.transition = null;
    if (app.screen === 'transition') app.screen = 'results';
    syncCamera(1, true);
  } else if (shot === 'transition') {
    startRun(0, { campaign: createCampaign(0), silent: true });
    simulate(app.state, app.field, 140);
    app.state.over = true;
    app.state.crashed = false;
    app.state.dist = Math.max(app.state.dist, app.state.goal);
    finishRunFlow(); // won sector → interstitial screen
    syncCamera(1, true);
  } else if (shot === 'finale') {
    const camp = createCampaign(0);
    // three sectors already banked; sector 4's score is pushed live by finishRun
    camp.sectorScores = [41000, 68000, 102000];
    camp.objectives = [{ met: true }, { met: true }, { met: false }];
    startRun(3, { silent: true });
    simulate(app.state, app.field, 150);
    app.state.over = true;
    app.state.crashed = false;
    app.state.dist = Math.max(app.state.dist, app.state.goal);
    app.campaign = camp;
    app.campaign.snap = app.runSnap;
    app.practice = false;
    finishRunFlow();
    syncCamera(1, true);
  } else {
    return false;
  }
  app.fade = 0;
  return true;
}

// --- boot ----------------------------------------------------------------------
async function boot() {
  const params = new URLSearchParams(location.search);
  resOverride = clamp(Number(params.get('res')) || 1, 0.3, 1);
  const saved = loadJSON(SETTINGS_KEY, {});
  if (Number.isInteger(saved.tier)) app.tier = clamp(saved.tier, 0, 2);
  const forced = params.get('quality');
  if (forced && TIERS.includes(forced)) {
    app.tier = TIERS.indexOf(forced);
    AUTO.cap = app.tier;
    AUTO.manual = true;
  }
  app.muted = !!saved.muted;
  app.audio.setMuted(app.muted);
  applyTier();

  // static meshes (jet + flame)
  app.jetGl = renderer.uploadStatic(buildJet('#ff5fa8'));
  app.flameGl = renderer.uploadStatic(buildFlame());

  app.level = LEVELS[app.levelIndex];
  renderer.setLevel(app.level);
  resetDemo();
  const shot = setupShots();
  if (!shot) { app.screen = 'title'; app.time = 0; }

  // WebGPU ray-tracing overlay (hybrid path); silently keeps WebGL2 on failure
  if (params.get('rt') !== 'off') {
    const status = await rt.init(glCanvas, gpuCanvas);
    app.rtStatus = { ok: rt.ok, reason: rt.reason };
    if (rt.ok) {
      gpuCanvas.style.display = 'block';
      glCanvas.classList.add('rtosource');
      resize();
    }
  } else {
    app.rtStatus = { ok: false, reason: 'disabled-by-url' };
  }

  requestAnimationFrame(frame);
}

boot();

// Test hook for automated checks.
window.__alizes = app;
window.__alizesRT = () => ({ ok: rt.ok, reason: rt.reason, triCount: rt.triCount || 0 });
