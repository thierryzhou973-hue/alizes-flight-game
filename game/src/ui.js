// HUD + menus drawn on the 2D overlay canvas: sector gauges (coque, énergie,
// portes), sector banner, radar, pause/results/campaign screens.
import { clamp, rgba, TAU } from './core/mathx.js';
import { LEVELS, pathAt } from './core/levels.js';
import { multiplier, parFor, rankFor, runBonus, OBJECTIVE_BONUS } from './core/scoring.js';

const GOLD = '#ffd45c';
const RANK_COLOR = { S: '#ffd45c', A: '#2ff0e0', B: '#7fb8ff', C: '#c3d0dd', D: '#ff8f7a' };

function label(ctx, text, x, y, {
  size = 14, weight = 600, align = 'left', color = '#fff', letter = 0, font = '"Inter", system-ui, sans-serif',
} = {}) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.letterSpacing = `${letter}px`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
  ctx.restore();
}

function measure(ctx, text, size, weight = 600, font = '"Inter", system-ui, sans-serif', letter = 0) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.letterSpacing = `${letter}px`;
  const w = ctx.measureText(text).width;
  ctx.restore();
  return w;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fmt(n) {
  return String(Math.max(0, Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function fmtTime(s) {
  const t = Math.max(0, s);
  const m = Math.floor(t / 60);
  const sec = Math.floor(t % 60);
  return `${m}:${String(sec).padStart(2, '0')}`;
}

export function drawHud(ctx, { state, level, campaign, time, W, H, objective }) {
  // top scrim
  const tg = ctx.createLinearGradient(0, 0, 0, 120);
  tg.addColorStop(0, 'rgba(2,6,14,0.55)');
  tg.addColorStop(1, 'rgba(2,6,14,0)');
  ctx.fillStyle = tg;
  ctx.fillRect(0, 0, W, 120);

  // --- score ------------------------------------------------------------------
  label(ctx, 'SCORE', 42, 46, { size: 11, weight: 800, color: 'rgba(255,255,255,0.55)', letter: 2.4 });
  label(ctx, fmt(state.score), 42, 88, { size: 40, weight: 800, color: '#fff', font: '"SF Mono", ui-monospace, monospace' });
  if (state.combo >= 3) {
    const m = multiplier(state.combo);
    const txt = `×${m}`;
    const w = measure(ctx, txt, 22, 900) + 24;
    const sw = measure(ctx, fmt(state.score), 40, 800, '"SF Mono", ui-monospace, monospace');
    const pulse = 1 + 0.06 * Math.sin(time * 9);
    ctx.save();
    ctx.translate(42 + sw + 16, 80);
    ctx.scale(pulse, pulse);
    roundRect(ctx, 0, -22, w, 30, 9);
    ctx.fillStyle = m >= 6 ? 'rgba(255,196,64,0.92)' : 'rgba(34,226,214,0.88)';
    ctx.fill();
    label(ctx, txt, w / 2, 0, { size: 22, weight: 900, align: 'center', color: m >= 6 ? '#2a1704' : '#04211f' });
    ctx.restore();
  }

  // --- clock + sector ---------------------------------------------------------
  const low = state.timeLeft <= 10;
  const pulse = low ? 0.65 + 0.35 * Math.sin(time * 9) : 1;
  const tc = low ? `rgba(255,${Math.round(90 + 80 * pulse)},80,1)` : '#ffffff';
  label(ctx, `SECTEUR ${level.number} · ${level.title.toUpperCase()}`, W / 2, 38, {
    size: 12, weight: 700, align: 'center', color: 'rgba(255,255,255,0.6)', letter: 2.2,
  });
  label(ctx, fmtTime(state.timeLeft), W / 2, 84, { size: 42, weight: 800, align: 'center', color: tc });
  const tb = 150, tx = W / 2 - tb / 2;
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  roundRect(ctx, tx, 96, tb, 4, 2);
  ctx.fill();
  ctx.fillStyle = low ? '#ff6b5e' : 'rgba(255,255,255,0.75)';
  roundRect(ctx, tx, 96, tb * clamp(state.timeLeft / (level.timeLimit + 40), 0, 1), 4, 2);
  ctx.fill();

  // --- sector counters (top right) -------------------------------------------
  const counters = [
    ['ANNEAUX', String(state.rings), '#ffffff'],
    ['ÉNERGIES', String(state.stars), '#9ff5e8'],
    ['PORTES', String(state.gates), level.ring.lit],
  ];
  counters.forEach(([k, v, c], i) => {
    const x = W - 42 - (counters.length - 1 - i) * 96;
    label(ctx, v, x, 62, { size: 24, weight: 800, align: 'right', color: c, font: '"SF Mono", ui-monospace, monospace' });
    label(ctx, k, x, 80, { size: 9, weight: 700, align: 'right', color: 'rgba(255,255,255,0.45)', letter: 1.4 });
  });

  // --- hull -----------------------------------------
  const hx = W - 42, hy = 104;
  label(ctx, 'COQUE', hx, hy, { size: 9, weight: 800, align: 'right', color: 'rgba(255,255,255,0.45)', letter: 1.6 });
  for (let i = 0; i < state.maxHull; i += 1) {
    const alive = i < state.hull;
    const px = hx - (state.maxHull - i) * 22;
    roundRect(ctx, px - 16, hy + 8, 17, 10, 3);
    ctx.fillStyle = alive ? (state.hull <= 1 ? '#ff5f6d' : '#2ff0e0') : 'rgba(255,255,255,0.14)';
    ctx.fill();
  }

  // --- objective bar ----------------------------------------------------------
  if (objective && objective.need > 0) {
    const ow = 300, ox = W / 2 - ow / 2, oy = 118;
    label(ctx, objective.met ? `✓ ${objective.label}` : `${objective.label} · ${objective.have}/${objective.need}`,
      W / 2, oy, {
        size: 11, weight: 800, align: 'center',
        color: objective.met ? '#9ff5e8' : 'rgba(255,255,255,0.6)', letter: 1.6,
      });
    ctx.fillStyle = 'rgba(8,14,24,0.55)';
    roundRect(ctx, ox, oy + 8, ow, 5, 2.5);
    ctx.fill();
    ctx.fillStyle = objective.met ? '#2ff0e0' : 'rgba(255,255,255,0.55)';
    roundRect(ctx, ox, oy + 8, ow * objective.pct, 5, 2.5);
    ctx.fill();
  }

  // --- altitude & heading (above the speed dial) ------------------------------
  const pa0 = pathAt(level, state.dist - 2);
  const pa1 = pathAt(level, state.dist + 2);
  const hdg = ((Math.atan2(pa1.x - pa0.x, 4) * 180) / Math.PI + 360) % 360;
  const alt = Math.round((state.camY + 4.2) * 10 + 120);
  label(ctx, `ALT ${String(alt).padStart(4, '0')} M`, 36, H - 152, {
    size: 13, weight: 700, color: 'rgba(255,255,255,0.88)',
    font: '"SF Mono", ui-monospace, monospace',
  });
  label(ctx, `HDG ${String(Math.round(hdg)).padStart(3, '0')}°`, 36, H - 134, {
    size: 13, weight: 700, color: 'rgba(255,255,255,0.88)',
    font: '"SF Mono", ui-monospace, monospace',
  });

  // --- speed gauge (bottom left) ---------------------------------------------
  const gx = 78, gy = H - 78, gr = 46;
  ctx.save();
  ctx.beginPath();
  ctx.arc(gx, gy, gr, 0, TAU);
  ctx.fillStyle = 'rgba(6,12,22,0.55)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const start = Math.PI * 0.78, end = Math.PI * 2.22;
  ctx.beginPath();
  ctx.arc(gx, gy, gr - 8, start, end);
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.stroke();
  const st = clamp((state.speed * 3.6) / 340, 0, 1);
  ctx.beginPath();
  ctx.arc(gx, gy, gr - 8, start, start + (end - start) * st);
  ctx.strokeStyle = level.ring.light;
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.restore();
  label(ctx, String(Math.round(state.speed * 3.6)), gx, gy + 6, {
    size: 26, weight: 800, align: 'center', color: '#fff', font: '"SF Mono", ui-monospace, monospace',
  });
  label(ctx, 'KM/H', gx, gy + 24, { size: 9, weight: 700, align: 'center', color: 'rgba(255,255,255,0.5)', letter: 1.4 });

  // --- boost bar (bottom center) ---------------------------------------------
  const bw = 300, bx = W / 2 - bw / 2, by = H - 46;
  label(ctx, 'POUSSÉE', bx, by - 10, { size: 9, weight: 800, color: 'rgba(255,255,255,0.55)', letter: 2 });
  ctx.fillStyle = 'rgba(8,14,24,0.6)';
  roundRect(ctx, bx, by, bw, 13, 6.5);
  ctx.fill();
  const bg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  bg.addColorStop(0, '#1fd6cb');
  bg.addColorStop(0.7, '#5ceef0');
  bg.addColorStop(1, '#b6fbff');
  ctx.fillStyle = state.heat > 0.9 ? 'rgba(255,120,90,0.95)' : bg;
  roundRect(ctx, bx + 2, by + 2, Math.max(2, (bw - 4) * clamp(state.boost, 0, 1)), 9, 4.5);
  ctx.fill();
  if (state.heat > 0.05) {
    ctx.fillStyle = `rgba(255,90,60,${0.25 + state.heat * 0.5})`;
    roundRect(ctx, bx + 2, by + 2, (bw - 4) * clamp(state.heat, 0, 1), 9, 4.5);
    ctx.fill();
  }
  // barrel roll cooldown pip
  const rollReady = state.rollCd <= 0;
  const rr = 10;
  ctx.beginPath();
  ctx.arc(bx + bw + 26, by + 6, rr, 0, TAU);
  ctx.fillStyle = rollReady ? 'rgba(159,245,232,0.9)' : 'rgba(255,255,255,0.16)';
  ctx.fill();
  if (!rollReady) {
    ctx.beginPath();
    ctx.arc(bx + bw + 26, by + 6, rr, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - state.rollCd / 2.5));
    ctx.strokeStyle = 'rgba(159,245,232,0.9)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  label(ctx, 'B', bx + bw + 26, by + 10, {
    size: 11, weight: 900, align: 'center', color: rollReady ? '#04211f' : 'rgba(255,255,255,0.5)',
  });

  // --- progress (bottom right) ------------------------------------------------
  const pw = 210, px = W - 42 - pw, py = H - 40;
  label(ctx, 'PARCOURS', px, py - 10, { size: 9, weight: 800, color: 'rgba(255,255,255,0.55)', letter: 2 });
  ctx.fillStyle = 'rgba(8,14,24,0.6)';
  roundRect(ctx, px, py, pw, 7, 3.5);
  ctx.fill();
  ctx.fillStyle = level.ring.light;
  roundRect(ctx, px, py, pw * clamp(state.dist / state.goal, 0, 1), 7, 3.5);
  ctx.fill();

  // --- radar: next objectives ---------------------------
  drawRadar(ctx, W - 92, H - 130, 44, state, level);

  // --- campaign strip (top, under objective) ---------------------------------
  if (campaign && campaign.sectorScores.length > 0) {
    let sx = 42;
    label(ctx, 'CAMPAGNE', sx, 118, { size: 9, weight: 800, color: 'rgba(255,255,255,0.4)', letter: 2 });
    for (let i = 0; i < LEVELS.length; i += 1) {
      const done = i < campaign.sectorScores.length;
      const cur = i === campaign.sector;
      ctx.beginPath();
      ctx.arc(sx + 6 + i * 26, 134, 5, 0, TAU);
      ctx.fillStyle = done ? '#2ff0e0' : cur ? LEVELS[i].ring.light : 'rgba(255,255,255,0.18)';
      ctx.fill();
      if (done) {
        label(ctx, '✓', sx + 6 + i * 26, 138, { size: 9, weight: 900, align: 'center', color: '#04211f' });
      }
    }
  }

  // --- reticle ----------------------------------------------------------------
  const cx = W / 2, cy = H * 0.5;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.4;
  for (const [dx, dy, len] of [[1, 0, 13], [-1, 0, 13], [0, 1, 9], [0, -1, 9]]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * 7, cy + dy * 7);
    ctx.lineTo(cx + dx * (7 + len), cy + dy * (7 + len));
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 2, 0, TAU);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fill();
  ctx.restore();

  // damage frame
  if (state.hitFlash > 0.02) {
    ctx.strokeStyle = `rgba(255,70,60,${state.hitFlash * 0.5})`;
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, W - 10, H - 10);
  }
  if (state.rollT > 0) {
    ctx.strokeStyle = `rgba(159,245,232,${state.rollT * 0.7})`;
    ctx.lineWidth = 3;
    ctx.strokeRect(9, 9, W - 18, H - 18);
  }
}

/** Radar: next rings/gates/stars relative to the flight line. */
function drawRadar(ctx, cx, cy, r, state, level) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fillStyle = 'rgba(4,10,18,0.62)';
  ctx.fill();
  ctx.strokeStyle = rgba(level.ring.light, 0.5);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // sweep
  const sweep = (state.elapsed * 1.8) % TAU;
  const grad = ctx.createConicGradient ? null : null;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, r - 2, sweep - 0.7, sweep);
  ctx.closePath();
  ctx.fillStyle = 'rgba(47,240,224,0.14)';
  ctx.fill();
  // blips: relative x (lateral) → radar x, distance ahead → radar y
  const plot = (ox, oy, dist, color, size) => {
    const rel = dist - state.dist;
    if (rel < -20 || rel > 420) return;
    const rx = clamp((ox - state.camX) / 7, -1, 1) * (r - 7);
    const ry = -clamp(rel / 420, 0, 1) * (r - 7) + 6;
    ctx.beginPath();
    ctx.arc(cx + rx, cy + ry, size, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
  };
  // only draw a handful of the nearest
  const near = (arr, n) => arr.filter((o) => !o.judged && !o.taken && o.z > state.dist).slice(0, n);
  for (const s of near(state.radarStars || [], 4)) plot(s.ox, s.oy, s.z, 'rgba(159,245,232,0.9)', 2);
  for (const g of near(state.radarGates || [], 3)) plot(g.ox, g.oy, g.z, rgba(level.ring.lit, 0.95), 2.6);
  for (const rg of near(state.radarRings || [], 5)) plot(rg.ox, rg.oy, rg.z, rg.gold ? GOLD : 'rgba(255,255,255,0.85)', 2.4);
  // nose marker
  ctx.beginPath();
  ctx.moveTo(cx, cy - 5);
  ctx.lineTo(cx - 3.5, cy + 3);
  ctx.lineTo(cx + 3.5, cy + 3);
  ctx.closePath();
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.restore();
}

// --- screens -----------------------------------------------------------------

export function drawTitle(ctx, app, W, H) {
  const g = ctx.createLinearGradient(0, 0, W * 0.6, H * 0.9);
  g.addColorStop(0, 'rgba(3,7,15,0.82)');
  g.addColorStop(0.45, 'rgba(3,7,15,0.4)');
  g.addColorStop(1, 'rgba(3,7,15,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const x = 88;
  label(ctx, 'MAKEFUN · ALIZÉS 07', x, 126, {
    size: 11, weight: 800, color: 'rgba(255,255,255,0.4)', letter: 3.4,
  });
  ctx.save();
  ctx.font = '800 118px "Inter", system-ui, sans-serif';
  ctx.letterSpacing = '5px';
  const tg = ctx.createLinearGradient(0, 170, 0, 290);
  tg.addColorStop(0, '#ffffff');
  tg.addColorStop(0.55, '#d9f7f4');
  tg.addColorStop(1, '#7fd6cf');
  ctx.shadowColor = 'rgba(47,240,224,0.35)';
  ctx.shadowBlur = 38;
  ctx.fillStyle = tg;
  ctx.fillText('ALIZÉS', x - 5, 282);
  ctx.restore();
  ctx.fillStyle = GOLD;
  ctx.fillRect(x, 304, 112, 3);
  label(ctx, 'RAY-TRACED · V7', x + 128, 316, {
    size: 14, weight: 700, color: 'rgba(255,255,255,0.62)', letter: 4.6,
  });
  label(ctx, 'Quatre secteurs. Une seule ligne de vol.', x, 372, {
    size: 20, weight: 500, color: 'rgba(255,255,255,0.86)',
  });
  label(ctx, 'Anneaux · énergie · portes FPV · coque · trafic — le tout en ray tracing.', x, 402, {
    size: 14, weight: 400, color: 'rgba(255,255,255,0.5)',
  });

  const pulse = 0.72 + 0.28 * Math.sin(app.time * 3.4);
  ctx.save();
  ctx.globalAlpha = 0.55 + 0.45 * pulse;
  const bw = measure(ctx, 'CAMPAGNE', 17, 800, '"Inter", system-ui, sans-serif', 1.6) + 46;
  roundRect(ctx, x, 444, bw, 52, 26);
  ctx.fillStyle = '#f2fffd';
  ctx.fill();
  label(ctx, 'CAMPAGNE', x + bw / 2, 477, { size: 17, weight: 800, align: 'center', color: '#06121c', letter: 1.6 });
  ctx.restore();
  label(ctx, 'ou ESPACE', x + bw + 22, 476, { size: 13, weight: 500, color: 'rgba(255,255,255,0.45)' });

  // sector strip
  for (let i = 0; i < LEVELS.length; i += 1) {
    const L = LEVELS[i];
    const cw = 216, cx0 = x + i * (cw + 12), cy0 = 540;
    roundRect(ctx, cx0, cy0, cw, 46, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fill();
    ctx.strokeStyle = rgba(L.ring.light, 0.55);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx0 + 20, cy0 + 23, 5, 0, TAU);
    ctx.fillStyle = L.ring.light;
    ctx.fill();
    label(ctx, `${i + 1}. ${L.title}`, cx0 + 34, cy0 + 21, { size: 13, weight: 700, color: 'rgba(255,255,255,0.8)' });
    label(ctx, L.objective.label.toLowerCase(), cx0 + 34, cy0 + 37, { size: 10, weight: 500, color: 'rgba(255,255,255,0.4)' });
  }

  label(ctx, '← → secteur · ESPACE jouer · M son · F plein écran · V caméra', x, H - 30, {
    size: 12, weight: 500, color: 'rgba(255,255,255,0.35)', letter: 0.8,
  });
  const rt = app.rtStatus;
  label(ctx, `v7.0 · ${rt && rt.ok ? 'WebGPU RT actif' : 'WebGL2 · SSR'} · 100 % hors-ligne`, W - 42, H - 30, {
    size: 11, weight: 600, align: 'right',
    color: rt && rt.ok ? 'rgba(47,240,224,0.75)' : 'rgba(255,255,255,0.3)', letter: 1,
  });
}

export function drawPause(ctx, app, W, H, level) {
  ctx.fillStyle = 'rgba(3,7,15,0.66)';
  ctx.fillRect(0, 0, W, H);
  const panelW = 430, panelH = 330;
  const px = (W - panelW) / 2, py = (H - panelH) / 2;
  roundRect(ctx, px, py, panelW, panelH, 20);
  ctx.fillStyle = 'rgba(9,15,26,0.94)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  ctx.stroke();
  label(ctx, 'PAUSE', px + panelW / 2, py + 70, {
    size: 34, weight: 800, align: 'center', color: '#fff', letter: 6,
  });
  label(ctx, `Secteur ${level.number} · ${level.title}`, px + panelW / 2, py + 98, {
    size: 13, weight: 600, align: 'center', color: 'rgba(255,255,255,0.45)',
  });
  const items = [
    ['ÉCHAP', 'reprendre'],
    ['R', 'recommencer le secteur'],
    ['Q', 'menu principal'],
    ['V', ['caméra : poursuite', 'caméra : plan large', 'caméra : cockpit'][app.view || 0]],
    ['M', app.muted ? 'son coupé' : 'son actif'],
  ];
  items.forEach(([k, v], i) => {
    const yy = py + 146 + i * 34;
    roundRect(ctx, px + 66, yy - 16, 46, 24, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fill();
    label(ctx, k, px + 89, yy + 1, { size: 11, weight: 800, align: 'center', color: 'rgba(255,255,255,0.8)' });
    label(ctx, v, px + 128, yy + 1, { size: 14, weight: 500, color: 'rgba(255,255,255,0.7)' });
  });
}

export function drawResults(ctx, app, W, H, { results, level, nextLabel }) {
  ctx.fillStyle = 'rgba(3,7,15,0.8)';
  ctx.fillRect(0, 0, W, H);
  const panelW = 760, panelH = 480;
  const px = (W - panelW) / 2, py = (H - panelH) / 2 - 6;
  roundRect(ctx, px, py, panelW, panelH, 22);
  ctx.fillStyle = 'rgba(9,15,26,0.95)';
  ctx.fill();
  ctx.strokeStyle = results.rank === 'S' ? rgba(GOLD, 0.7) : 'rgba(255,255,255,0.13)';
  ctx.lineWidth = results.rank === 'S' ? 2 : 1;
  ctx.stroke();

  label(ctx, `SECTEUR ${level.number} · ${level.title.toUpperCase()}`, px + 42, py + 46, {
    size: 12, weight: 800, color: 'rgba(255,255,255,0.45)', letter: 2.6,
  });
  label(ctx, results.crashed ? 'COQUE PERDUE' : results.won ? 'SECTEUR FRANCHI' : 'TEMPS ÉCOULÉ',
    px + 42, py + 84, { size: 28, weight: 800, color: results.crashed ? '#ff7b6b' : '#fff' });

  const rk = RANK_COLOR[results.rank] || '#fff';
  ctx.save();
  ctx.font = '900 150px "Inter", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.shadowColor = rgba(rk, 0.55);
  ctx.shadowBlur = 42;
  ctx.fillStyle = rk;
  ctx.fillText(results.rank, px + 140, py + 250);
  ctx.restore();
  label(ctx, 'RANG', px + 140, py + 286, {
    size: 11, weight: 800, align: 'center', color: 'rgba(255,255,255,0.4)', letter: 3,
  });
  if (results.record) {
    label(ctx, 'NOUVEAU RECORD', px + 140, py + 316, {
      size: 12, weight: 800, align: 'center', color: GOLD, letter: 1.4,
    });
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(px + 246, py + 116);
  ctx.lineTo(px + 246, py + 344);
  ctx.stroke();

  label(ctx, 'SCORE', px + 288, py + 138, { size: 11, weight: 800, color: 'rgba(255,255,255,0.4)', letter: 2.6 });
  ctx.save();
  ctx.font = '800 66px "SF Mono", ui-monospace, monospace';
  ctx.fillStyle = '#fff';
  ctx.fillText(fmt(results.score), px + 284, py + 206);
  ctx.restore();

  const st = results.stats || {};
  const rows = [
    ['Anneaux traversés', `${st.rings ?? 0}`, '#fff'],
    ['Énergies captées', `${st.stars ?? 0}`, '#9ff5e8'],
    ['Portes FPV', `${st.gates ?? 0}`, level.ring.lit],
    ['Frôlements', `${st.grazes ?? 0}`, '#fff'],
    ['Ratés', `${st.misses ?? 0}`, st.misses ? '#ff9a8f' : '#fff'],
    ['Roche touchée', `${st.hits ?? 0}`, st.hits ? '#ff9a8f' : '#fff'],
    ['Bonus de précision', `+${fmt(st.precision ?? 0)}`, '#9ff5e8'],
    ['Objectif secteur', results.objectiveMet ? `+${fmt(OBJECTIVE_BONUS)}` : '—',
      results.objectiveMet ? '#2ff0e0' : 'rgba(255,255,255,0.4)'],
    ['Bonus de chaîne', `+${fmt(results.bonus)}`, results.bonus >= 0 ? '#9ff5e8' : '#ff9a8f'],
  ];
  rows.forEach(([k, v, c], i) => {
    const yy = py + 236 + i * 21;
    label(ctx, k, px + 288, yy, { size: 13, weight: 500, color: 'rgba(255,255,255,0.55)' });
    label(ctx, v, px + panelW - 42, yy, { size: 14, weight: 700, align: 'right', color: c });
  });

  const by = py + panelH - 66;
  const btn1 = nextLabel || 'CONTINUER';
  const bw = measure(ctx, `${btn1} · ENTRÉE`, 14, 800, '"Inter", system-ui, sans-serif', 1.6) + 44;
  roundRect(ctx, px + 42, by, bw, 44, 22);
  ctx.fillStyle = '#f2fffd';
  ctx.fill();
  label(ctx, `${btn1} · ENTRÉE`, px + 42 + bw / 2, by + 28, {
    size: 14, weight: 800, align: 'center', color: '#06121c', letter: 1.6,
  });
  const bw2 = measure(ctx, 'REJOUER · R', 14, 800, '"Inter", system-ui, sans-serif', 1.6) + 40;
  roundRect(ctx, px + 42 + bw + 14, by, bw2, 44, 22);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.stroke();
  label(ctx, 'REJOUER · R', px + 42 + bw + 14 + bw2 / 2, by + 28, {
    size: 14, weight: 800, align: 'center', color: '#fff', letter: 1.6,
  });
  label(ctx, `PAR ${fmt(parFor(level.number - 1))}`, px + panelW - 42, by + 28, {
    size: 12, weight: 600, align: 'right', color: 'rgba(255,255,255,0.35)',
  });
}

/** Sector-transition interstitial. */
export function drawTransition(ctx, app, W, H, { from, to, stats, objectiveMet }) {
  ctx.fillStyle = `rgba(3,7,15,${0.55 + 0.35 * Math.sin(app.time * 2)})`;
  ctx.fillRect(0, 0, W, H);
  const cx = W / 2;
  label(ctx, `SECTEUR ${from.number} FRANCHI`, cx, H * 0.36, {
    size: 15, weight: 800, align: 'center', color: '#2ff0e0', letter: 4,
  });
  label(ctx, `→ ${to.title.toUpperCase()}`, cx, H * 0.47, {
    size: 52, weight: 800, align: 'center', color: '#fff',
  });
  label(ctx, to.subtitle, cx, H * 0.54, {
    size: 17, weight: 400, align: 'center', color: 'rgba(255,255,255,0.6)',
  });
  if (objectiveMet) {
    label(ctx, `OBJECTIF ATTEINT  +${fmt(OBJECTIVE_BONUS)}`, cx, H * 0.62, {
      size: 20, weight: 800, align: 'center', color: GOLD, letter: 2,
    });
  } else if (stats) {
    label(ctx, `objectif raté · ${objectiveMet ? '' : ''}coque +1 avant le suivant`, cx, H * 0.62, {
      size: 14, weight: 500, align: 'center', color: 'rgba(255,255,255,0.45)',
    });
  }
}

export function drawFinale(ctx, app, W, H, { total, rank, sectorScores, objectives }) {
  ctx.fillStyle = 'rgba(3,7,15,0.86)';
  ctx.fillRect(0, 0, W, H);
  const panelW = 720, panelH = 500;
  const px = (W - panelW) / 2, py = (H - panelH) / 2;
  roundRect(ctx, px, py, panelW, panelH, 24);
  ctx.fillStyle = 'rgba(9,15,26,0.96)';
  ctx.fill();
  ctx.strokeStyle = rgba(rank === 'S' ? GOLD : '#2ff0e0', 0.6);
  ctx.lineWidth = 2;
  ctx.stroke();

  label(ctx, 'CAMPAGNE TERMINÉE', px + panelW / 2, py + 66, {
    size: 14, weight: 800, align: 'center', color: '#2ff0e0', letter: 5,
  });
  label(ctx, 'QUATRE SECTEURS, UNE LIGNE', px + panelW / 2, py + 104, {
    size: 30, weight: 800, align: 'center', color: '#fff', letter: 2,
  });

  const rk = RANK_COLOR[rank] || '#fff';
  ctx.save();
  ctx.font = '900 130px "Inter", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.shadowColor = rgba(rk, 0.6);
  ctx.shadowBlur = 48;
  ctx.fillStyle = rk;
  ctx.fillText(rank, px + 150, py + 268);
  ctx.restore();
  label(ctx, 'RANG CAMPAGNE', px + 150, py + 302, {
    size: 11, weight: 800, align: 'center', color: 'rgba(255,255,255,0.4)', letter: 2.6,
  });

  label(ctx, 'TOTAL', px + 320, py + 160, { size: 11, weight: 800, color: 'rgba(255,255,255,0.4)', letter: 2.6 });
  ctx.save();
  ctx.font = '800 72px "SF Mono", ui-monospace, monospace';
  ctx.fillStyle = '#fff';
  ctx.fillText(fmt(total), px + 316, py + 232);
  ctx.restore();

  LEVELS.forEach((L, i) => {
    const yy = py + 276 + i * 26;
    const done = i < sectorScores.length;
    label(ctx, `${i + 1}. ${L.title}`, px + 320, yy, {
      size: 14, weight: 600, color: done ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.3)',
    });
    label(ctx, done ? fmt(sectorScores[i]) : '—', px + panelW - 44, yy, {
      size: 14, weight: 700, align: 'right',
      color: done ? (objectives[i] && objectives[i].met ? '#2ff0e0' : '#fff') : 'rgba(255,255,255,0.3)',
      font: '"SF Mono", ui-monospace, monospace',
    });
  });

  const by = py + panelH - 64;
  const bw = measure(ctx, 'REJOUER LA CAMPAGNE · ENTRÉE', 14, 800, '"Inter", system-ui, sans-serif', 1.6) + 44;
  roundRect(ctx, px + (panelW - bw) / 2, by, bw, 44, 22);
  ctx.fillStyle = '#f2fffd';
  ctx.fill();
  label(ctx, 'REJOUER LA CAMPAGNE · ENTRÉE', px + panelW / 2, by + 28, {
    size: 14, weight: 800, align: 'center', color: '#06121c', letter: 1.6,
  });
}

export function computeResults(state, levelIndex) {
  const level = LEVELS[levelIndex];
  const bonus = runBonus({
    rings: state.rings, misses: state.misses, bestCombo: state.bestCombo, hits: state.hits,
  });
  const score = Math.max(0, state.score + bonus);
  return {
    score, bonus, rank: rankFor(score, parFor(levelIndex)), level,
    record: false, crashed: !!state.crashed, won: state.dist >= state.goal && !state.crashed,
  };
}
