import { SECTORS, WORLD_LENGTH, clamp, lerp, formatHeading } from './world.js';
import { LEVELS } from './campaign.js';
import { formatRunTime } from './records.js';

const ink = '#e9f0ef';
const coral = '#f0a45c';
const mint = '#8ec9c3';
const cream = '#f3e5c8';

function text(ctx, value, x, y, size, color = ink, align = 'left', weight = 600, spacing = 0) {
  ctx.save();
  ctx.font = `${weight} ${size}px "Avenir Next", "Segoe UI", sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  if (spacing) ctx.letterSpacing = `${spacing}px`;
  ctx.fillText(value, x, y);
  ctx.restore();
}

function rule(ctx, x, y, w, color = 'rgba(246,236,213,.22)') {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, 1);
}

function panel(ctx, x, y, w, h, radius = 9) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = 'rgba(5,12,17,.52)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(166,196,194,.23)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(240,164,92,.72)';
  ctx.fillRect(x + radius, y, Math.min(34, w * .18), 1);
}

function drawMedal(ctx, medal, x, y, scale = 1) {
  if (!medal) return;
  const tones = {
    OR: ['#f5d47a', '#a9782e', 'rgba(245,212,122,.28)'],
    ARGENT: ['#d7e2e3', '#71868b', 'rgba(215,226,227,.2)'],
    BRONZE: ['#cf9568', '#71462f', 'rgba(207,149,104,.18)'],
  };
  const [face, edge, glow] = tones[medal] ?? tones.BRONZE;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.arc(0, 0, 29, 0, Math.PI * 2);
  ctx.fillStyle = glow;
  ctx.fill();
  // ribbon
  ctx.beginPath();
  ctx.moveTo(-15, -19); ctx.lineTo(-27, -46); ctx.lineTo(-8, -38); ctx.lineTo(0, -21); ctx.closePath();
  ctx.fillStyle = coral; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(15, -19); ctx.lineTo(27, -46); ctx.lineTo(8, -38); ctx.lineTo(0, -21); ctx.closePath();
  ctx.fillStyle = mint; ctx.fill();
  // medallion
  const disc = ctx.createRadialGradient(-7, -9, 2, 0, 0, 24);
  disc.addColorStop(0, '#fff1c7'); disc.addColorStop(.35, face); disc.addColorStop(1, edge);
  ctx.beginPath(); ctx.arc(0, 0, 22, 0, Math.PI * 2); ctx.fillStyle = disc; ctx.fill();
  ctx.strokeStyle = 'rgba(255,247,218,.66)'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 15.5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(28,38,36,.38)'; ctx.lineWidth = 1; ctx.stroke();
  // engraved star
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? 9.5 : 4.2;
    const angle = -Math.PI / 2 + i * Math.PI / 5;
    const px = Math.cos(angle) * radius, py = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fillStyle = 'rgba(45,47,35,.72)'; ctx.fill();
  ctx.restore();
}

export function drawAircraft(ctx, x, y, scale, roll, pitch, damage, time) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(roll * .75);
  ctx.scale(scale, scale);
  const bob = Math.sin(time * 4.1) * 1.2 + pitch * 6;
  ctx.translate(0, bob);
  // shadow under the machine
  ctx.save();
  ctx.translate(0, 31);
  ctx.scale(1, .18);
  ctx.beginPath();
  ctx.arc(0, 0, 81, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(23,20,18,.35)';
  ctx.fill();
  ctx.restore();
  // tail fin
  ctx.beginPath();
  ctx.moveTo(-9, -1); ctx.lineTo(-55, -19); ctx.lineTo(-61, -45); ctx.lineTo(-34, -22); ctx.lineTo(0, -2);
  ctx.closePath(); ctx.fillStyle = '#34484a'; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-14, -9); ctx.lineTo(-38, -18); ctx.lineTo(-33, -30); ctx.lineTo(-4, -14);
  ctx.closePath(); ctx.fillStyle = '#c77e54'; ctx.fill();
  // wings
  ctx.beginPath();
  ctx.moveTo(-78, 4); ctx.quadraticCurveTo(-34, -17, 0, -10); ctx.quadraticCurveTo(38, -16, 80, 5);
  ctx.lineTo(63, 12); ctx.quadraticCurveTo(33, 3, 4, 9); ctx.quadraticCurveTo(-33, 3, -61, 13);
  ctx.closePath(); ctx.fillStyle = '#b88f6e'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,224,176,.44)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-73, 6); ctx.lineTo(-31, -4); ctx.lineTo(-23, 2); ctx.lineTo(-61, 15); ctx.closePath();
  ctx.fillStyle = '#d7a178'; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(72, 6); ctx.lineTo(30, -4); ctx.lineTo(22, 2); ctx.lineTo(61, 15); ctx.closePath();
  ctx.fillStyle = '#a87559'; ctx.fill();
  // fuselage
  const body = ctx.createLinearGradient(0, -20, 0, 20);
  body.addColorStop(0, '#f3ddba'); body.addColorStop(.35, '#c9a582'); body.addColorStop(1, '#835b49');
  ctx.beginPath();
  ctx.ellipse(0, 0, 19, 56, 0, 0, Math.PI * 2); ctx.fillStyle = body; ctx.fill();
  ctx.strokeStyle = 'rgba(255,235,198,.46)'; ctx.lineWidth = 1.2; ctx.stroke();
  // canopy
  ctx.beginPath();
  ctx.ellipse(0, -20, 10, 18, 0, 0, Math.PI * 2); ctx.fillStyle = '#253f43'; ctx.fill();
  ctx.fillStyle = 'rgba(166,220,206,.4)';
  ctx.beginPath(); ctx.ellipse(-2, -25, 4, 7, -.35, 0, Math.PI * 2); ctx.fill();
  // prop blur and warm nav lights
  ctx.globalAlpha = .48;
  ctx.beginPath(); ctx.ellipse(0, -52, 29, 3, 0, 0, Math.PI * 2); ctx.fillStyle = '#f5d7a6'; ctx.fill();
  ctx.globalAlpha = 1;
  ctx.beginPath(); ctx.arc(-73, 5, 2.2, 0, Math.PI * 2); ctx.fillStyle = '#ec8763'; ctx.fill();
  ctx.beginPath(); ctx.arc(73, 5, 2.2, 0, Math.PI * 2); ctx.fillStyle = '#ec8763'; ctx.fill();
  if (damage > .25) {
    ctx.strokeStyle = 'rgba(226,104,65,.85)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-30, -2); ctx.lineTo(-8, 3); ctx.lineTo(-22, 9); ctx.stroke();
  }
  ctx.restore();
}

// ---- HUD pro (6/10) : instruments aviation, lisible en 1280x720 ----
// État d'animation local : lissage des aiguilles, pops combo/dégâts, score roulant.
const hudState = { t: 0, speed: null, alt: null, score: null, combo: 0, comboAt: -9, integrity: null, damageAt: -9, popAt: -9, popCombo: 0 };
const HUD = { bg: 'rgba(4,11,16,.44)', line: 'rgba(148,196,205,.34)', dim: 'rgba(214,230,230,.62)', faint: 'rgba(214,230,230,.34)', cyan: '#7fd4d9', amber: '#f2a65a', red: '#ff6b4a', green: '#8fd6a4', white: '#f4f1e6' };

// Profil d'équilibrage HUD par bande de difficulté (A01 d=0.08 -> A04 d=1.00).
// L'angle de la mission : plus le secteur dur, plus aiguilles plus serrées / alertes
// plus rares (pas de double-message) et plus de repères de tape pour garder la lisibilité.
const DIFF_PROFILES = [
  { max: 0.30, label: 'CALME', alertCap: 3, vsiAmber: 16, tickEvery: 4, barSeg: 10, comboGrowMax: 6, sens: 0.5, critMin: 0.15 },
  { max: 0.70, label: 'STANDARD', alertCap: 2, vsiAmber: 12, tickEvery: 3, barSeg: 12, comboGrowMax: 8, sens: 0.9, critMin: 0.50 },
  { max: Number.POSITIVE_INFINITY, label: 'CRITIQUE', alertCap: 2, vsiAmber: 8, tickEvery: 2, barSeg: 16, comboGrowMax: 10, sens: 1.35 },
];
let HUD_PROFILE = DIFF_PROFILES[0];
const hudStats = { panels: 0, bars: 0, tapes: 0, popPops: 0, bannerRows: 0 };
export function getHudStats() { return { ...hudStats, profile: HUD_PROFILE.label }; }

function diffProfile(diff) {
  for (const p of DIFF_PROFILES) if (diff <= p.max) return p;
  return DIFF_PROFILES[0];
}

// Audit lisibilité 1280x720 : positions des zones instrument, violations de budget.
export function hudLayoutAudit() {
  const W = 1280, H = 720;
  const zones = [
    { name: 'SCORE', x: 18, y: 16, w: 244, h: 106 },
    { name: 'MISSION', x: 382, y: 14, w: 516, h: 94 },
    { name: 'VENT', x: 1018, y: 16, w: 244, h: 126 },
    { name: 'RUBAN VITESSE', x: 18, y: 196, w: 96, h: 308 },
    { name: 'RUBAN ALTITUDE', x: 1166, y: 196, w: 96, h: 308 },
    { name: 'VSI', x: 66, y: 556, w: 66, h: 66 },
    { name: 'INTÉGRITÉ', x: 18, y: 596, w: 304, h: 106 },
    { name: 'PUISSANCE', x: 958, y: 596, w: 304, h: 106 },
    { name: 'COMPASS', x: 440, y: 626, w: 400, h: 76 },
  ];
  const violations = [];
  for (const z of zones) {
    const right = z.x + z.w;
    const bottom = z.y + z.h;
    if (right > W) violations.push(`${z.name}: droite ${right} > ${W}`);
    if (bottom > H) violations.push(`${z.name}: bas ${bottom} > ${H}`);
  }
  return { W, H, zones: zones.length, profile: HUD_PROFILE.label, violations, ok: violations.length === 0 };
}

function num(ctx, value, x, y, size, color = HUD.white, align = 'left', weight = 700) {
  ctx.save();
  ctx.font = `${weight} ${size}px "SF Mono", "Cascadia Mono", Consolas, "DejaVu Sans Mono", monospace`;
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = color;
  ctx.fillText(value, x, y);
  ctx.restore();
}

function glass(ctx, x, y, w, h, accent = HUD.cyan) {
  hudStats.panels++;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 6);
  ctx.fillStyle = HUD.bg; ctx.fill();
  ctx.strokeStyle = HUD.line; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = accent; ctx.globalAlpha = .85; ctx.fillRect(x, y + 8, 2, h - 16); ctx.globalAlpha = 1;
  // corner ticks, instrument bezel feel
  ctx.strokeStyle = 'rgba(244,241,230,.5)'; ctx.lineWidth = 1.4;
  const c = 9;
  ctx.beginPath();
  ctx.moveTo(x, y + c); ctx.lineTo(x, y); ctx.lineTo(x + c, y);
  ctx.moveTo(x + w - c, y + h); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y + h - c);
  ctx.stroke();
  ctx.restore();
}

function bar(ctx, x, y, w, h, frac, color, segments = 0) {
  hudStats.bars++;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,.10)'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color; ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
  if (segments > 1) {
    ctx.fillStyle = 'rgba(4,11,16,.48)';
    for (let i = 1; i < segments; i++) ctx.fillRect(x + (w * i) / segments - .75, y, 1.5, h);
  }
  ctx.restore();
}

// Indicateur de vitesse verticale (VSI) : barre montée/descente codée couleur et aiguille triangulaire.
function drawVSI(ctx, vs, x = 66, y = 556, w = 66, h = 66, prof = HUD_PROFILE) {
  const cy = y + h / 2;
  glass(ctx, x, y, w, h, Math.abs(vs) > prof.vsiAmber ? HUD.amber : HUD.cyan);
  const up = vs >= 0;
  const frac = clamp(Math.abs(vs) / 25, 0, 1);
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,.10)';
  ctx.fillRect(x + 10, cy - 9, w - 20, 18);
  ctx.fillStyle = up ? HUD.green : HUD.red;
  if (up) {
    ctx.fillRect(x + 10, cy - 9, (w - 20) * frac, 18);
  } else {
    ctx.fillRect(x + 10, cy - 18 * frac, w - 20, 18 * frac);
  }
  ctx.beginPath();
  const ty = cy + (up ? -17 : 17);
  ctx.moveTo(x + w / 2 - 7, ty + 6);
  ctx.lineTo(x + w / 2 + 7, ty + 6);
  ctx.lineTo(x + w / 2, ty);
  ctx.closePath();
  ctx.fillStyle = HUD.amber;
  ctx.fill();
  ctx.restore();
  num(ctx, `${up ? '+' : ''}${Math.round(vs)} M/S`, x + w / 2, cy + 20, 11, up ? HUD.green : HUD.red, 'center', 700);
  text(ctx, 'VSI', x + w / 2, y + 11, 8, HUD.dim, 'center', 800, 1.4);
}

function gustForecast(tt, diff, levelWind, amp = 0.5) {
  const band = Math.sin(tt * (.37 + diff * amp) + levelWind * 2.1);
  return band > .66 ? (band - .66) / .34 : 0;
}

function drawForecast(ctx, x, y, w, h, accent, windX, windKt, gust, gustIn, diff, level, sortie, pulse) {
  glass(ctx, x, y, w, h, accent);
  text(ctx, 'VENT LATÉRAL', x + 16, y + 34, 10, HUD.dim, 'left', 800, 2.2);
  const arrow = Math.abs(windX) < .3 ? '·' : windX > 0 ? '→' : '←';
  num(ctx, `${arrow} ${windKt}`, x + 16, y + 64, 34, accent, 'left', 700);
  text(ctx, 'KT', x + 84, y + 68, 11, HUD.dim, 'left', 800, 1.5);
  bar(ctx, x + 16, y + 80, w - 32, 6, clamp(Math.abs(windX) / 9, 0, 1), accent, 12);

  const gx = x + 16, gy = y + 94, gh = h - gy - 6;
  text(ctx, 'PRÉVISION RAFALE 0–4 S', gx, y + 92, 8, HUD.dim, 'left', 800, 1.4);
  const step = (w - 32) / 5;
  ctx.save();
  ctx.strokeStyle = 'rgba(244,241,230,.16)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(gx, gy + gh); ctx.lineTo(gx + w - 32, gy + gh); ctx.stroke();
  for (let i = 0; i <= 4; i++) {
    const g = gustForecast(sortie.elapsed + i, diff, level.wind);
    const fh = clamp(g, 0, 1) * (gh - 4);
    const col = g > .6 ? HUD.red : g > .35 ? HUD.amber : HUD.cyan;
    ctx.fillStyle = col;
    ctx.fillRect(gx + i * step + 3, gy + gh - fh, step - 6, fh);
    num(ctx, `${i}S`, gx + i * step + step / 2, gy + gh + 3, 7, HUD.faint, 'center', 600);
  }
  ctx.restore();
  const note = gust > .45 ? 'EN COURS' : gustIn !== null ? `DANS ~${Math.ceil(gustIn)} S` : 'AIR STABLE';
  text(ctx, note, x + 16, y + h - 12, 10, accent, 'left', 800, 1.2);
}

function drawComboRing(ctx, cx, cy, r, frac, age, pulse) {
  ctx.save();
  const period = 1.7;
  const offset = ((age % period) / period) * Math.PI * 2;
  const dash = 4 + 6 * (1 - frac);
  ctx.setLineDash([dash, dash * 0.7]);
  ctx.lineDashOffset = -offset;
  ctx.beginPath();
  ctx.arc(cx, cy, r, -Math.PI / 2, Math.PI * 1.55);
  ctx.strokeStyle = HUD.amber;
  ctx.globalAlpha = 0.55 + 0.45 * pulse;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(cx, cy, r - 2.5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(242,166,90,.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

// Ruban vertical défilant (vitesse / altitude), valeur courante encadrée au centre.
function tape(ctx, x, y, w, h, value, step, pxPerUnit, label, unit, accent, dangerBelow = null, bug = null) {
  hudStats.tapes++;
  glass(ctx, x, y, w, h, accent);
  const cy = y + h / 2;
  ctx.save();
  ctx.beginPath(); ctx.rect(x + 2, y + 26, w - 4, h - 52); ctx.clip();
  const first = Math.floor((value - (h / 2) / pxPerUnit) / step) * step;
  for (let v = first; v < value + (h / 2) / pxPerUnit + step; v += step) {
    if (v < 0) continue;
    const yy = cy + (value - v) * pxPerUnit;
    const tickEvery = HUD_PROFILE?.tickEvery ?? 2;
    const major = Math.round(v / step) % tickEvery === 0;
    ctx.fillStyle = dangerBelow !== null && v < dangerBelow ? HUD.red : HUD.faint;
    ctx.fillRect(x + w - (major ? 16 : 9), yy, major ? 14 : 7, 1.4);
    if (major && Math.abs(yy - cy) > 26) num(ctx, String(Math.round(v)), x + 8, yy, 11, HUD.dim, 'left', 600);
  }
  // marqueur d'instrument BUG placé à la valeur demandée (ex. vitesse de transition)
  if (bug !== null) {
    const by = cy + (value - bug) * pxPerUnit;
    if (by > y + 26 && by < y + h - 26) {
      ctx.fillStyle = 'rgba(255,255,255,.95)';
      ctx.beginPath();
      ctx.moveTo(x + w - 20, by - 5);
      ctx.lineTo(x + w - 28, by - 11);
      ctx.lineTo(x + w - 12, by - 11);
      ctx.closePath();
      ctx.fill();
      text(ctx, 'BUG', x + w - 26, by + 4, 7, HUD.red, 'left', 800, 1.1);
    }
  }
  ctx.restore();
  // centre box + pointer
  ctx.fillStyle = 'rgba(4,11,16,.52)'; ctx.fillRect(x + 4, cy - 21, w - 8, 42);
  ctx.strokeStyle = accent; ctx.lineWidth = 1.4; ctx.strokeRect(x + 4, cy - 21, w - 8, 42);
  ctx.beginPath();
  ctx.moveTo(x + w - 1, cy - 7); ctx.lineTo(x + w + 8, cy); ctx.lineTo(x + w - 1, cy + 7); ctx.closePath();
  ctx.fillStyle = accent; ctx.fill();
  num(ctx, String(Math.round(value)), x + w / 2, cy - 4, 27, HUD.white, 'center', 700);
  text(ctx, unit, x + w / 2, cy + 14, 9, accent, 'center', 800, 2);
  text(ctx, label, x + w / 2, y + 14, 10, HUD.dim, 'center', 800, 2.2);
}

export function drawHud(ctx, sortie, options = {}) {
  const W = 1280, H = 720;
  const a = sortie.air;
  const mission = sortie.mission;
  const level = mission?.level ?? LEVELS[0];
  const baseDiff = sortie.difficulty ?? level.difficulty ?? 0;
  HUD_PROFILE = diffProfile(baseDiff);
  const profile = HUD_PROFILE;
  const rings = mission?.rings ?? [];
  const gate = rings[rings.length - 1];
  const nextRing = mission?.gateUnlocked && gate && !gate.collected
    ? gate
    : rings.find((ring) => !ring.collected && !ring.miss);
  const t = sortie.telemetry();
  const now = (globalThis.performance?.now?.() ?? 0) / 1000 || sortie.elapsed || 0;
  const dt = clamp(now - hudState.t, 0, .05);
  hudState.t = now;
  const ease = 1 - Math.exp(-dt * 9);
  if (hudState.speed === null || Math.abs(hudState.speed - t.speed) > 160) { hudState.speed = t.speed; hudState.alt = t.alt; hudState.score = sortie.score; }
  hudState.speed = lerp(hudState.speed, t.speed, ease || 1);
  hudState.alt = lerp(hudState.alt, t.alt, ease || 1);
  hudState.score = Math.abs(sortie.score - hudState.score) < 1 ? sortie.score : lerp(hudState.score, sortie.score, 1 - Math.exp(-dt * 6) || 1);
  if (t.combo > hudState.combo) hudState.comboAt = now;
  hudState.combo = t.combo;
  if (hudState.integrity !== null && a.integrity < hudState.integrity - .5) hudState.damageAt = now;
  hudState.integrity = a.integrity;
  const damageAge = now - hudState.damageAt;
  const comboAge = now - hudState.comboAt;
  const pulse = .5 + .5 * Math.sin(now * 6);
  const windX = sortie.windX ?? 0, gust = sortie.gust ?? 0;

  ctx.save();
  const s = Math.min(ctx.canvas.width / W, ctx.canvas.height / H);
  ctx.translate((ctx.canvas.width - W * s) / 2, (ctx.canvas.height - H * s) / 2);
  ctx.scale(s, s);
  if (damageAge < .35) { const k = (1 - damageAge / .35) * 3; ctx.translate(Math.sin(now * 90) * k, Math.cos(now * 77) * k * .6); }

  // vignette + damage / low-structure edge warning (never a full-screen wash)
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * .34, W / 2, H / 2, H * .82);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(2,8,11,.40)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  const edge = Math.max(damageAge < .6 ? (1 - damageAge / .6) * .55 : 0, a.integrity <= 35 ? .16 + .14 * pulse : 0);
  if (edge > 0) {
    const eg = ctx.createRadialGradient(W / 2, H / 2, H * .30, W / 2, H / 2, H * .78);
    eg.addColorStop(0, 'rgba(255,60,30,0)'); eg.addColorStop(1, `rgba(255,60,30,${edge})`);
    ctx.fillStyle = eg; ctx.fillRect(0, 0, W, H);
  }

  // ---- centre : indicateur d'attitude complet (ladder de tangage + barre d'horizon + cote de bord) ----
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(clamp(a.roll ?? 0, -.85, .85) * .9);
  const pitchPx = clamp((a.pitch ?? 0) * 240, -90, 90);
  // ladder de tangage -30 / +30 deg
  for (let p = -30; p <= 30; p += 5) {
    const y = pitchPx - p * 4.2;
    const major = p % 10 === 0;
    const len = major ? 48 : 26;
    ctx.beginPath();
    ctx.moveTo(-len, y); ctx.lineTo(len, y);
    ctx.strokeStyle = major ? 'rgba(127,212,217,.8)' : 'rgba(127,212,217,.28)';
    ctx.lineWidth = major ? 1.8 : 1;
    ctx.stroke();
    if (major) num(ctx, `${p > 0 ? '+' : ''}${p}°`, -56, y, 9, HUD.dim, 'right', 600);
  }
  // barre d'horizon
  ctx.strokeStyle = '#f4f1e6'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-150, pitchPx); ctx.lineTo(150, pitchPx); ctx.stroke();
  // aiguille du fuselage (point de virage)
  ctx.strokeStyle = HUD.amber; ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, pitchPx - 18); ctx.lineTo(-12, pitchPx + 8); ctx.lineTo(0, pitchPx); ctx.lineTo(12, pitchPx + 8); ctx.closePath();
  ctx.stroke();
  ctx.restore();

  // cote de bord (bank indicator)
  ctx.save();
  ctx.translate(W / 2, H / 2 + 46);
  const R = 34;
  ctx.beginPath(); ctx.arc(0, 0, R, Math.PI * 1.06, Math.PI * 1.94);
  ctx.strokeStyle = 'rgba(127,212,217,.26)'; ctx.lineWidth = 1.5; ctx.stroke();
  for (let b = -30; b <= 30; b += 5) {
    const ang = Math.PI + b * Math.PI / 180;
    const r0 = b % 10 === 0 ? R - 8 : R - 3;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
    ctx.lineTo(Math.cos(ang) * R, Math.sin(ang) * R);
    ctx.strokeStyle = b === 0 ? HUD.amber : 'rgba(244,241,230,.4)';
    ctx.lineWidth = b % 10 === 0 ? 1.6 : 1;
    ctx.stroke();
  }
  ctx.save(); ctx.rotate(clamp(a.roll ?? 0, -.75, .75));
  ctx.beginPath(); ctx.moveTo(0, -R - 12); ctx.lineTo(-5, -R + 3); ctx.lineTo(0, -R + 10); ctx.lineTo(5, -R + 3); ctx.closePath();
  ctx.fillStyle = HUD.amber; ctx.fill();
  ctx.restore();
  ctx.restore();

  text(ctx, `PIGE ${Math.round(a.pitch ?? 0)}°`, W / 2 + 122, H / 2 - 40, 11, HUD.cyan, 'left', 800, 1);
  num(ctx, `CÔTÉ ${Math.round((a.roll ?? 0) * 57)}°`, W / 2 + 122, H / 2 - 24, 11, HUD.cyan, 'left', 700);

  // cible : caret + distance, anneau suivant ou porte
  if (nextRing && sortie.mode === 'flying') {
    const dx = nextRing.x - a.x, dz = nextRing.z - a.z;
    const angle = Math.atan2(dx, dz) - a.heading;
    const rel = Math.atan2(Math.sin(angle), Math.cos(angle));
    const cx = W / 2 + clamp(rel / (Math.PI * .75), -1, 1) * W * .31;
    const cy = H * .30 + clamp(-(nextRing.y - a.y) * .35, -46, 46);
    const dist = Math.max(0, Math.round(Math.hypot(dx, dz)));
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(rel);
    const pop = 1 + .12 * Math.sin(now * 5);
    ctx.scale(pop, pop);
    ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(-9, 8); ctx.lineTo(0, 4); ctx.lineTo(9, 8); ctx.closePath();
    ctx.fillStyle = nextRing.finish ? HUD.green : HUD.amber; ctx.fill();
    ctx.strokeStyle = 'rgba(4,11,16,.8)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
    const label = nextRing.finish ? 'PORTE' : `ANNEAU ${String(nextRing.number).padStart(2, '0')}`;
    text(ctx, label, cx, cy + 24, 10, HUD.white, 'center', 800, 1.6);
    num(ctx, `${dist} M`, cx, cy + 40, 12, HUD.cyan, 'center', 700);
  }

  // ---- haut gauche : score + combo ----
  glass(ctx, 18, 16, 244, 106, HUD.amber);
  text(ctx, 'SCORE', 34, 34, 10, HUD.dim, 'left', 800, 2.4);
  num(ctx, String(Math.round(hudState.score)).padStart(6, '0'), 32, 64, 36, HUD.white, 'left', 700);
  // feedback joueur immédiat : chaque incrément de combo déclenche un flash radial + pop de taille
  const comboGrew = t.combo > hudState.combo;
  if (comboGrew) { hudState.popCombo = t.combo; hudState.popAt = now; hudStats.popPops++; }
  const popAge = now - hudState.popAt;
  const popFlash = hudState.popCombo ? Math.max(0, 1 - popAge / 0.45) : 0;
  if (hudState.popCombo && popFlash > 0 && t.combo >= 2) {
    ctx.save();
    ctx.globalAlpha = popFlash * .55;
    ctx.strokeStyle = HUD.amber; ctx.lineWidth = 2 + popFlash * 2;
    ctx.beginPath(); ctx.arc(36, 100, comboRingR + 8 + (1 - popFlash) * 16, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  const comboScale = t.combo ? 1 + .5 * Math.exp(-comboAge * 5) + (comboGrew ? 0.4 : 0) : 1;
  const comboSize = t.combo ? 15 + (comboGrew ? 6 : 0) : 15;
  ctx.save(); ctx.translate(36, 100); ctx.scale(comboScale, comboScale);
  text(ctx, t.combo ? `COMBO ×${t.combo}` : 'COMBO —', 0, 0, comboSize, t.combo ? HUD.amber : HUD.faint, 'left', 800, 1.4);
  if (comboGrew && t.combo >= 10) {
    text(ctx, `STREAK ×${t.combo} — PUISSANCE CRITIQUE`, 36, 124, 9, HUD.amber, 'left', 800, 1.6);
  }
  ctx.restore();
  text(ctx, `PRÉCIS ${t.precision}`, 248, 34, 10, HUD.dim, 'right', 700, .8);
  text(ctx, `MAX ×${t.bestCombo}`, 248, 100, 11, HUD.dim, 'right', 700, .8);
  if (t.combo >= 2) bar(ctx, 34, 112, 212, 3, clamp(1 - comboAge / 4, 0, 1), HUD.amber);

  // ---- haut centre : mission, anneaux, timer ----
  glass(ctx, 382, 14, 516, 94, HUD.cyan);
  text(ctx, `${level.code} · SECTEUR 0${level.sector + 1}`, 402, 33, 10, HUD.cyan, 'left', 800, 2);
  text(ctx, level.name, 402, 57, 20, HUD.white, 'left', 700, 1.2);
  // pips anneaux requis
  for (let i = 0; i < t.total; i++) {
    const px = 404 + i * 22, done = i < t.ringsRequired;
    ctx.beginPath(); ctx.arc(px, 88, 6.5, 0, Math.PI * 2);
    if (done) { ctx.fillStyle = HUD.amber; ctx.fill(); }
    ctx.strokeStyle = done ? HUD.amber : HUD.faint; ctx.lineWidth = 1.6; ctx.stroke();
  }
  text(ctx, `${Math.min(t.ringsRequired, t.total)}/${t.total}${t.bonus ? ` +${t.bonus} BONUS` : ''}`, 404 + t.total * 22 + 4, 88, 11, HUD.dim, 'left', 800, 1);
  const timeFrac = clamp(t.time / (level.seconds || 1), 0, 1);
  const urgent = t.time <= 15;
  const mm = Math.floor(t.time / 60), ss = Math.floor(t.time % 60);
  const timeStr = urgent ? `${mm}:${String(ss).padStart(2, '0')}.${Math.floor((t.time % 1) * 10)}` : `${mm}:${String(ss).padStart(2, '0')}`;
  text(ctx, 'TEMPS RESTANT', 878, 33, 10, urgent ? HUD.red : HUD.dim, 'right', 800, 2);
  ctx.save();
  if (urgent) ctx.globalAlpha = .72 + .28 * pulse;
  num(ctx, timeStr, 878, 62, 38, urgent ? HUD.red : HUD.white, 'right', 700);
  ctx.restore();
  bar(ctx, 760, 88, 118, 5, timeFrac, urgent ? HUD.red : HUD.cyan, profile.barSeg);

  // ---- haut droite : vent annoncé (actuel + rafale prédite) ----
  const diff = sortie.difficulty ?? level.difficulty ?? 0;
  let gustIn = null;
  for (let d = .25; d <= 4; d += .25) {
    const g = gustForecast(sortie.elapsed + d, diff, level.wind, profile.sens);
    if (g > .45 && g > gust + .15) { gustIn = d; break; }
  }
  const windKt = Math.round(Math.abs(windX) * 4);
  const windAccent = gust > .45 ? HUD.red : gustIn !== null ? HUD.amber : HUD.cyan;
  drawForecast(ctx, 1018, 16, 244, 126, windAccent, windX, windKt, gust, gustIn, diff, level, sortie, pulse);

  // ---- rubans latéraux : vitesse / altitude + VSI ----
  tape(ctx, 18, 196, 96, 308, hudState.speed, 20, 1.15, 'VITESSE', 'KTS', hudState.speed < 86 ? HUD.red : HUD.cyan, 86, 120);
  tape(ctx, 1166, 196, 96, 308, hudState.alt, 20, 1.5, 'ALTITUDE', 'MÈTRES', hudState.alt < 18 ? HUD.red : HUD.cyan, 18, null);
  drawVSI(ctx, Math.round(a.vertical ?? 0), 66, 556, 66, 66, HUD_PROFILE);
  const vsRaw = a.vertical ?? 0;
  text(ctx, `VARIO ${vsRaw >= 0 ? '+' : ''}${Math.round(vsRaw)} M/S`, 1214, 522, 11, Math.abs(vsRaw) > 14 ? HUD.amber : HUD.dim, 'center', 800, .8);
  text(ctx, `CAP ${String(t.heading).padStart(3, '0')}°`, 66, 522, 11, HUD.dim, 'center', 800, 1);

  // ---- bas gauche : dégâts / intégrité + souffle ----
  const integ = clamp(a.integrity, 0, 100);
  const integColor = integ <= 35 ? HUD.red : integ <= 65 ? HUD.amber : HUD.green;
  glass(ctx, 18, 596, 304, 106, integColor);
  text(ctx, 'INTÉGRITÉ CELLULE', 34, 616, 10, HUD.dim, 'left', 800, 2);
  num(ctx, `${Math.round(integ)}%`, 306, 616, 20, integColor, 'right', 700);
  bar(ctx, 34, 632, 272, 12, integ / 100, integColor, 10);
  text(ctx, integ <= 35 ? '⚠ STRUCTURE CRITIQUE' : `DÉGÂTS ${Math.round(100 - integ)}%${sortie.wallHits ? ` · IMPACTS ${sortie.wallHits}/3` : ''}`,
    34, 658, 11, integ <= 35 ? HUD.red : HUD.dim, 'left', 800, 1);
  text(ctx, 'SOUFFLE', 34, 682, 10, HUD.dim, 'left', 800, 2);
  bar(ctx, 118, 677, 150, 9, a.energy / 100, a.energy < 20 ? HUD.red : HUD.cyan, 8);
  num(ctx, String(Math.round(a.energy)), 306, 682, 14, a.energy < 20 ? HUD.red : HUD.white, 'right', 700);

  // ---- bas droite : puissance / boost ----
  glass(ctx, 958, 596, 304, 106, a.boost > .1 ? HUD.amber : HUD.cyan);
  text(ctx, 'PUISSANCE', 974, 616, 10, HUD.dim, 'left', 800, 2);
  num(ctx, `${Math.round(clamp(a.throttle, 0, 1) * 100)}%`, 1246, 616, 20, HUD.white, 'right', 700);
  bar(ctx, 974, 632, 272, 12, a.throttle, a.boost > .1 ? HUD.amber : HUD.cyan, 10);
  if (a.boost > .1) {
    ctx.save(); ctx.globalAlpha = .65 + .35 * pulse;
    text(ctx, '▲ POST-COMBUSTION', 974, 660, 13, HUD.amber, 'left', 800, 1.4);
    ctx.restore();
  } else {
    text(ctx, a.energy < 20 ? 'SOUFFLE FAIBLE — ANNEAU REQUIS' : 'BOOST PRÊT · ESPACE', 974, 660, 11, a.energy < 20 ? HUD.red : HUD.dim, 'left', 700, 1);
  }
  text(ctx, `DISTANCE ${Math.round((a.distance ?? 0) / 10) / 100} KM`, 974, 686, 10, HUD.faint, 'left', 700, 1.2);

  // ---- bas centre : compas défilant ----
  glass(ctx, 440, 626, 400, 76, HUD.cyan);
  ctx.save();
  ctx.beginPath(); ctx.rect(452, 632, 376, 42); ctx.clip();
  const pxDeg = 2.4, cardinals = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SO', 270: 'O', 315: 'NO' };
  for (let abs = Math.ceil((t.heading - 90) / 5) * 5; abs <= t.heading + 90; abs += 5) {
    const headingDeg = ((abs % 360) + 360) % 360;
    const x = W / 2 + (abs - t.heading) * pxDeg;
    const major = headingDeg % 15 === 0;
    ctx.fillStyle = headingDeg === 0 ? HUD.amber : HUD.faint;
    ctx.fillRect(x, 640, 1.4, major ? 13 : 7);
    if (cardinals[headingDeg]) text(ctx, cardinals[headingDeg], x, 664, 12, headingDeg === 0 ? HUD.amber : HUD.dim, 'center', 800, .5);
    else if (headingDeg % 30 === 0) num(ctx, String(headingDeg / 10).padStart(2, '0'), x, 664, 10, HUD.faint, 'center', 600);
  }
  ctx.restore();
  ctx.beginPath(); ctx.moveTo(W / 2 - 7, 630); ctx.lineTo(W / 2 + 7, 630); ctx.lineTo(W / 2, 640); ctx.closePath();
  ctx.fillStyle = HUD.amber; ctx.fill();
  num(ctx, `${String(t.heading).padStart(3, '0')}°`, W / 2, 690, 16, HUD.white, 'center', 700);

  // ---- alertes prioritaires + message ----
  const alerts = [];
  if (a.integrity <= 35) alerts.push(['⚠ STRUCTURE CRITIQUE', HUD.red, Math.round(a.integrity)]);
  if ((a.stall ?? 0) > .35) alerts.push(['⚠ DÉCROCHAGE — PIQUE POUR REPRENDRE', HUD.red, Math.round((a.stall ?? 0) * 100)]);
  if (t.time <= 10 && sortie.mode === 'flying') alerts.push(['⚠ TEMPS CRITIQUE', HUD.red, Math.round(t.time)]);
  if (hudState.alt < 14 && sortie.mode === 'flying') alerts.push(['⚠ SOL — REMONTE', HUD.amber, Math.round(hudState.alt)]);
  if (a.energy < 15) alerts.push(['SOUFFLE ÉPUISÉ', HUD.amber, Math.round(a.energy)]);
  if (mission?.gateUnlocked && gate && !gate.collected) alerts.push(['PORTE OUVERTE — FONCE', HUD.green, 1]);
  let bannerY = 132;
  const shown = alerts.slice(0, profile.alertCap);
  hudStats.bannerRows += shown.length;
  if (shown.length) {
    for (const [msg, color, val] of shown) {
      ctx.save(); ctx.globalAlpha = .8 + .2 * pulse;
      glass(ctx, W / 2 - 205, bannerY - 15, 410, 30, color);
      text(ctx, msg, W / 2, bannerY, 13, color, 'center', 800, 1.6);
      if (val !== 1) num(ctx, String(val), W / 2 + 186, bannerY, 10, color, 'right', 700);
      ctx.restore();
      bannerY += 38;
    }
  }
  if (sortie.message && sortie.messageAge < 3.2) {
    const fade = clamp(3.2 - sortie.messageAge, 0, 1);
    const rise = (1 - clamp(sortie.messageAge * 3, 0, 1)) * 8;
    ctx.save(); ctx.globalAlpha = fade;
    text(ctx, sortie.message, W / 2, bannerY + 6 - rise, 14, HUD.white, 'center', 800, 1.6);
    ctx.restore();
  }
  if (sortie.respawnFlash > 0) {
    const veil = clamp(sortie.respawnFlash / 1.15, 0, 1);
    ctx.fillStyle = `rgba(246,225,185,${.16 * veil})`; ctx.fillRect(0, 0, W, H);
    text(ctx, 'REPRISE DE VOL · −3 S', W / 2, H * .62, 16, `rgba(248,229,189,${.95 * veil})`, 'center', 800, 2.4);
  }
  ctx.restore();
}


export function drawPlaneOverlay(ctx, sortie, time) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const a = sortie.air;
  const scale = Math.min(w / 1280, h / 720);
  drawAircraft(ctx, w * .5, h * .64 + Math.sin(time * 4) * 1.5, scale * .78, a.roll, a.pitch, (100 - a.integrity) / 100, time);
  // v8: layered wingtip vapour and a warm exhaust ribbon read as speed at a glance.
  ctx.save();
  const pulse = .5 + .5 * Math.sin(time * (5.3 + a.boost * 6));
  const wings = [[w * .36, w * .2], [w * .64, w * .8]];
  for (const [sx, ex] of wings) {
    const grad = ctx.createLinearGradient(sx, h * .69, ex, h * .76);
    grad.addColorStop(0, `rgba(248,214,159,${.3 + pulse * .12 + a.boost * .22})`);
    grad.addColorStop(1, 'rgba(248,214,159,0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.2 - pulse * .6;
    ctx.beginPath(); ctx.moveTo(sx, h * .69); ctx.quadraticCurveTo((sx + ex) / 2, h * .68, ex, h * .76); ctx.stroke();
    ctx.strokeStyle = `rgba(240,246,231,${.1 + pulse * .06})`;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sx, h * .695); ctx.quadraticCurveTo((sx + ex) / 2, h * .7, ex, h * .755); ctx.stroke();
  }
  const exhaust = ctx.createRadialGradient(w * .5, h * .72, 2, w * .5, h * .72, 42);
  exhaust.addColorStop(0, `rgba(255,224,171,${.2 + a.boost * .3})`);
  exhaust.addColorStop(1, 'rgba(255,224,171,0)');
  ctx.fillStyle = exhaust;
  ctx.fillRect(w * .5 - 42, h * .72 - 42, 84, 84);
  ctx.restore();
}

export function drawTitle(ctx, options) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  cvignette(ctx, w, h);
  const titleShade = ctx.createLinearGradient(0, 0, w, 0);
  titleShade.addColorStop(0, 'rgba(3,9,14,.58)');
  titleShade.addColorStop(.52, 'rgba(3,9,14,.2)');
  titleShade.addColorStop(1, 'rgba(3,9,14,.42)');
  ctx.fillStyle = titleShade;
  ctx.fillRect(0, 0, w, h);
  const left = 72, top = 74;
  text(ctx, 'ALPINE FLIGHT · FRANCE', left, top, 10, coral, 'left', 700, 2.7);
  text(ctx, 'ALIZÉS', left - 4, top + 77, 76, cream, 'left', 700, 7);
  text(ctx, 'LA TRAVERSÉE', left + 2, top + 126, 14, mint, 'left', 700, 4.5);
  rule(ctx, left, top + 151, 392, 'rgba(182,205,199,.32)');
  text(ctx, 'QUATRE SECTEURS. TRENTE-QUATRE ANNEAUX.', left, top + 180, 12, 'rgba(233,240,239,.88)', 'left', 650, .9);
  text(ctx, 'Le vent porte. La roche ne pardonne pas.', left, top + 203, 12, 'rgba(197,210,208,.68)', 'left', 500, .2);
  const bt = options.time * 1.5;
  ctx.globalAlpha = .65 + .35 * Math.sin(bt);
  text(ctx, 'ENTRÉE / ESPACE — DÉCOLLER', left, top + 268, 14, cream, 'left', 700, 1.9);
  ctx.globalAlpha = 1;
  text(ctx, '↑↓ ←→ / SOURIS · POUSSÉE : MOLETTE OU SHIFT · P : PAUSE', left, top + 300, 9, 'rgba(197,210,208,.64)', 'left', 600, 1.1);
  // mini mission board
  const bx = w - 354, by = 93;
  panel(ctx, bx, by, 282, 190, 7);
  text(ctx, 'PLAN DE VOL', bx + 18, by + 24, 9, mint, 'left', 700, 2);
  for (let i = 0; i < LEVELS.length; i++) {
    const yy = by + 51 + i * 31;
    const current = i === Math.floor(options.levelIndex);
    ctx.fillStyle = current ? coral : 'rgba(246,236,213,.16)';
    ctx.fillRect(bx + 18, yy - 4, 2, 18);
    text(ctx, LEVELS[i].code, bx + 31, yy + 4, 10, current ? cream : 'rgba(246,236,213,.55)', 'left', 700, 1.1);
    text(ctx, LEVELS[i].name, bx + 72, yy + 4, 12, current ? cream : 'rgba(246,236,213,.48)', 'left', 500);
  }
  text(ctx, 'M — SON · R — RELANCER · N — SUIVANT', left, h - 38, 8, 'rgba(197,210,208,.5)', 'left', 600, 1.2);
  // A compact instrument preview makes the title read as a flight game, not a menu.
  const px = w - 354, py = 304;
  panel(ctx, px, py, 282, 166, 7);
  text(ctx, 'DONNÉES DE VOL', px + 18, py + 22, 9, mint, 'left', 700, 2);
  const lvl = LEVELS[Math.floor(options.levelIndex) % LEVELS.length];
  text(ctx, lvl.code, px + 18, py + 51, 12, coral, 'left', 700, 1.4);
  text(ctx, lvl.name, px + 62, py + 51, 12, cream, 'left', 600, .8);
  text(ctx, `${lvl.target} ANNEAUX · ${Math.round(lvl.seconds)} S`, px + 18, py + 72, 9, 'rgba(246,236,213,.6)', 'left', 600, .9);
  const tape = (label, value, unit, x) => {
    text(ctx, label, x, py + 94, 7, 'rgba(246,236,213,.5)', 'left', 700, 1.2);
    text(ctx, String(value), x, py + 113, 19, cream, 'left', 500, .6);
    text(ctx, unit, x + 46, py + 116, 7, mint, 'left', 700, .8);
  };
  tape('VITESSE', '144', 'KTS', px + 18);
  tape('ALT', '0064', 'M', px + 106);
  tape('CAP', '000°', 'N', px + 194);
  const best = options.records?.[lvl.code];
  const recordLine = best
    ? `RECORD ${formatRunTime(best.time)} · ${String(best.score).padStart(5, '0')} PTS`
    : 'PREMIER VOL · ÉTABLIS LE RECORD';
  text(ctx, recordLine, px + 18, py + 133, 8, best ? cream : 'rgba(246,236,213,.5)', 'left', 700, .9);
  text(ctx, 'ENTRÉE → DÉCOLLER · N → SECTEUR SUIVANT', px + 18, py + 153, 7, 'rgba(246,236,213,.4)', 'left', 600, .7);
}

export function drawPause(ctx, sortie) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.fillStyle = 'rgba(4,13,16,.68)'; ctx.fillRect(0, 0, w, h);
  text(ctx, 'PAUSE', w / 2, h * .39, 42, cream, 'center', 700, 5);
  text(ctx, 'P / ÉCHAP — REPRENDRE', w / 2, h * .5, 13, mint, 'center', 700, 1.8);
  text(ctx, 'R — RECOMMENCER LE SECTEUR', w / 2, h * .55, 12, 'rgba(246,236,213,.62)', 'center', 600, 1.2);
  text(ctx, sortie.mission.level.name, w / 2, h * .66, 11, coral, 'center', 700, 2.1);
}

export function drawCampaignComplete(ctx, options) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const records = options.records ?? {};
  cvignette(ctx, w, h);
  ctx.fillStyle = 'rgba(4,13,16,.52)'; ctx.fillRect(0, 0, w, h);

  text(ctx, 'CAMPAGNE TERMINÉE', w / 2, h * .16, 11, mint, 'center', 700, 3);
  text(ctx, 'TRAVERSÉE ACCOMPLIE', w / 2, h * .24, 46, cream, 'center', 700, 3.8);
  text(ctx, 'Quatre gorges. Une ligne tenue jusqu’à la lumière.', w / 2, h * .31, 13, 'rgba(246,236,213,.66)', 'center', 500, .7);

  const cardW = 250, gap = 14, totalW = LEVELS.length * cardW + (LEVELS.length - 1) * gap;
  const x0 = (w - totalW) / 2, y0 = h * .39;
  let bestScore = 0, bestTime = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    const lvl = LEVELS[i], rec = records[lvl.code];
    const x = x0 + i * (cardW + gap);
    panel(ctx, x, y0, cardW, 158, 10);
    text(ctx, lvl.code, x + 16, y0 + 25, 10, coral, 'left', 700, 1.6);
    text(ctx, lvl.name, x + 16, y0 + 47, 12, cream, 'left', 650, .7);
    rule(ctx, x + 16, y0 + 61, cardW - 32, 'rgba(246,236,213,.18)');
    text(ctx, 'MEILLEUR TEMPS', x + 16, y0 + 82, 7, 'rgba(246,236,213,.48)', 'left', 700, 1.2);
    text(ctx, rec ? formatRunTime(rec.time) : '--:--', x + cardW - 16, y0 + 82, 15, rec ? cream : 'rgba(246,236,213,.35)', 'right', 650, .7);
    text(ctx, 'MEILLEUR SCORE', x + 16, y0 + 105, 7, 'rgba(246,236,213,.48)', 'left', 700, 1.2);
    text(ctx, rec ? String(rec.score).padStart(5, '0') : '-----', x + cardW - 16, y0 + 105, 15, rec ? coral : 'rgba(246,236,213,.35)', 'right', 650, .7);
    text(ctx, rec ? `${rec.precision ?? 0} PRÉCIS · ${rec.bonus ?? 0} BONUS` : 'SECTEUR NON COURU', x + 16, y0 + 130, 8, 'rgba(246,236,213,.52)', 'left', 600, .8);
    if (rec?.medal) {
      drawMedal(ctx, rec.medal, x + cardW - 36, y0 + 33, .42);
      text(ctx, rec.medal, x + cardW - 36, y0 + 134, 7, rec.medal === 'OR' ? cream : 'rgba(246,236,213,.62)', 'center', 700, 1);
    }
    if (rec) { bestScore += rec.score; bestTime += rec.time; }
  }

  rule(ctx, w / 2 - 230, y0 + 188, 460, 'rgba(246,236,213,.24)');
  text(ctx, 'CUMUL DES RECORDS', w / 2 - 220, y0 + 213, 9, mint, 'left', 700, 1.6);
  text(ctx, `${formatRunTime(bestTime)}  ·  ${String(bestScore).padStart(6, '0')} PTS`, w / 2 + 220, y0 + 213, 17, cream, 'right', 650, .7);
  ctx.globalAlpha = .65 + .35 * Math.sin(options.time * 1.5);
  text(ctx, 'ENTRÉE — REPARTIR POUR LA TRAVERSÉE', w / 2, h * .83, 13, cream, 'center', 700, 1.7);
  ctx.globalAlpha = 1;
  text(ctx, 'N — REVOIR LE TITRE · R — RECOMMENCER', w / 2, h * .88, 8, 'rgba(246,236,213,.42)', 'center', 600, .9);
}

export function drawResult(ctx, sortie, completed) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.fillStyle = 'rgba(4,13,16,.7)'; ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 244, h / 2 - 186, 488, 372, 12);
  text(ctx, completed ? 'SECTEUR FRANCHI' : 'SORTIE INTERROMPUE', w / 2, h / 2 - 138, 13, completed ? mint : coral, 'center', 700, 3);
  text(ctx, sortie.mission.level.name, w / 2, h / 2 - 94, 30, cream, 'center', 700, 2.8);
  if (completed && sortie.medal) {
    drawMedal(ctx, sortie.medal, w / 2 + 194, h / 2 - 122, .62);
    text(ctx, sortie.medal, w / 2 + 194, h / 2 - 87, 7, sortie.medal === 'OR' ? cream : 'rgba(246,236,213,.62)', 'center', 700, 1);
  }
  rule(ctx, w / 2 - 155, h / 2 - 64, 310);
  const rows = [
    ['ANNEAUX', `${Math.min(sortie.requiredTaken, sortie.mission.total)} / ${sortie.mission.total}${sortie.bonusTaken ? `  +${sortie.bonusTaken}` : ''}`],
    ['TEMPS', `${Math.round(sortie.timeLeft)} S`],
    ['INTÉGRITÉ', `${Math.round(sortie.air.integrity)} %`],
    ['PRÉCISION', `${sortie.precisionTaken} · ×${sortie.bestCombo}`],
    ['SCORE', String(Math.round(sortie.score)).padStart(5, '0')],
  ];
  rows.forEach((row, i) => {
    const yy = h / 2 - 34 + i * 35;
    text(ctx, row[0], w / 2 - 139, yy, 10, 'rgba(246,236,213,.52)', 'left', 700, 1.5);
    text(ctx, row[1], w / 2 + 137, yy, 20, i === rows.length - 1 ? coral : cream, 'right', 500, 1.2);
  });
  const record = sortie.recordResult;
  if (record) {
    const newRecord = record.isTimeRecord || record.isScoreRecord;
    const recordText = newRecord
      ? `NOUVEAU RECORD · ${formatRunTime(record.best.time)} · ${String(record.best.score).padStart(5, '0')} PTS`
      : `RECORD ${formatRunTime(record.best.time)} · ${String(record.best.score).padStart(5, '0')} PTS`;
    text(ctx, recordText, w / 2, h / 2 + 122, 9, newRecord ? mint : 'rgba(246,236,213,.48)', 'center', 700, 1.2);
  }
  text(ctx, completed ? 'ENTRÉE — SECTEUR SUIVANT' : 'R — RELANCER · ÉCHAP — TITRE', w / 2, h / 2 + 148, 13, cream, 'center', 700, 1.8);
}

function cvignette(ctx, w, h) {
  const g = ctx.createRadialGradient(w * .5, h * .42, h * .18, w * .5, h * .42, h * .75);
  g.addColorStop(0, 'rgba(4,13,16,0)'); g.addColorStop(1, 'rgba(4,13,16,.57)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
}
