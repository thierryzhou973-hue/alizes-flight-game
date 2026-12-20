import { SECTORS, WORLD_LENGTH, clamp, lerp, formatHeading } from './world.js';
import { LEVELS } from './campaign.js';

const ink = '#f5ecd6';
const coral = '#eaa066';
const mint = '#a9d6c3';
const cream = '#f8e5bd';

function text(ctx, value, x, y, size, color = ink, align = 'left', weight = 600, spacing = 0) {
  ctx.save();
  ctx.font = `${weight} ${size}px "Trebuchet MS", "Avenir Next", sans-serif`;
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
  ctx.fillStyle = 'rgba(8,19,23,.67)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(246,228,196,.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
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

export function drawHud(ctx, sortie, options = {}) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const a = sortie.air;
  const mission = sortie.mission;
  const level = mission?.level ?? LEVELS[0];
  const rings = mission?.rings ?? [];
  const nextRing = rings.find((ring) => !ring.collected);
  const section = SECTORS[level.sector];
  const t = sortie.telemetry();

  ctx.save();
  // vignette
  const vignette = ctx.createRadialGradient(w / 2, h / 2, h * .16, w / 2, h / 2, h * .78);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(2,10,13,.42)');
  ctx.fillStyle = vignette; ctx.fillRect(0, 0, w, h);
  // horizon reticle
  ctx.globalAlpha = .38;
  ctx.strokeStyle = mint;
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(w * .5 - 72, h * .5); ctx.lineTo(w * .5 - 24, h * .5); ctx.moveTo(w * .5 + 24, h * .5); ctx.lineTo(w * .5 + 72, h * .5); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(w * .5, h * .5 - 42); ctx.lineTo(w * .5, h * .5 - 18); ctx.moveTo(w * .5, h * .5 + 18); ctx.lineTo(w * .5, h * .5 + 42); ctx.stroke();
  ctx.globalAlpha = 1;

  // top mission ribbon
  text(ctx, `SECTEUR 0${level.sector + 1}`, w / 2, 24, 11, mint, 'center', 700, 2.6);
  text(ctx, level.name, w / 2, 47, 21, cream, 'center', 700, 1.5);
  text(ctx, `${t.rings} / ${t.total} ANNEAUX`, w / 2, 72, 10, 'rgba(246,236,213,.68)', 'center', 600, 1.5);
  const progress = t.total ? clamp(t.rings / t.total, 0, 1) : 0;
  ctx.fillStyle = 'rgba(5,15,18,.8)'; ctx.fillRect(w / 2 - 170, 88, 340, 2);
  ctx.fillStyle = coral; ctx.fillRect(w / 2 - 170, 88, 340 * progress, 2);

  // score, timer, lives
  text(ctx, 'SCORE', 34, 28, 10, 'rgba(246,236,213,.62)', 'left', 700, 2.1);
  text(ctx, String(Math.round(sortie.score)).padStart(5, '0'), 32, 54, 31, cream, 'left', 400);
  text(ctx, `ALT ${String(t.alt).padStart(4, '0')} M   HDG ${String(t.heading).padStart(3, '0')}°`, 34, 84, 12, mint, 'left', 650, 1.1);
  text(ctx, `INTÉGRITÉ ${Math.round(a.integrity)}%`, 34, 103, 10, a.integrity < 35 ? '#f28d6a' : 'rgba(246,236,213,.72)', 'left', 600, 1.1);

  const minutes = Math.floor(t.time / 60), seconds = Math.floor(t.time % 60);
  text(ctx, `${minutes}:${String(seconds).padStart(2, '0')}`, w - 32, 43, 25, cream, 'right', 700, 1.1);
  text(ctx, 'TEMPS RESTANT', w - 34, 23, 10, 'rgba(246,236,213,.62)', 'right', 700, 1.8);
  text(ctx, `${t.speed} KTS`, w - 34, 76, 13, coral, 'right', 700, 1.8);

  // speed tape
  panel(ctx, 30, h - 126, 108, 88, 7);
  text(ctx, 'VITESSE', 43, h - 110, 8, 'rgba(246,236,213,.55)', 'left', 700, 1.5);
  text(ctx, String(t.speed), 91, h - 77, 28, cream, 'center', 400);
  text(ctx, 'KTS', 91, h - 50, 9, mint, 'center', 700, 1.3);
  // altitude ladder
  panel(ctx, w - 142, h - 126, 112, 88, 7);
  text(ctx, 'ALTITUDE', w - 128, h - 110, 8, 'rgba(246,236,213,.55)', 'left', 700, 1.5);
  text(ctx, String(t.alt).padStart(4, '0'), w - 87, h - 77, 25, cream, 'center', 400);
  text(ctx, 'MÈTRES', w - 87, h - 50, 9, mint, 'center', 700, 1.3);
  // compass / heading card
  const compassX = w / 2, compassY = h - 50;
  panel(ctx, compassX - 142, compassY - 28, 284, 55, 7);
  text(ctx, 'CAP', compassX - 126, compassY - 14, 8, 'rgba(246,236,213,.55)', 'left', 700, 1.5);
  for (let deg = -90; deg <= 90; deg += 15) {
    const x = compassX + deg * 1.3;
    const drift = ((t.heading % 360) - (deg + 360) % 360) * 1.3;
    const xx = x - drift;
    if (xx > compassX - 128 && xx < compassX + 128) {
      ctx.fillStyle = deg === 0 ? coral : 'rgba(246,236,213,.26)'; ctx.fillRect(xx, compassY - 3, 1, deg % 45 === 0 ? 10 : 6);
    }
  }
  text(ctx, String(t.heading).padStart(3, '0') + '°', compassX, compassY + 12, 17, cream, 'center', 700, 1.2);
  // throttle stem
  const throttleX = w - 37, throttleTop = h * .43, throttleBase = h * .7;
  ctx.fillStyle = 'rgba(246,236,213,.18)'; ctx.fillRect(throttleX, throttleTop, 3, throttleBase - throttleTop);
  const pct = clamp(a.throttle, 0, 1);
  const ty = lerp(throttleBase, throttleTop, pct);
  ctx.fillStyle = coral; ctx.fillRect(throttleX - 7, ty, 17, 2);
  text(ctx, 'PUI', throttleX + 15, throttleBase + 13, 8, mint, 'center', 700, 1.4);
  text(ctx, `${Math.round(pct * 100)}`, throttleX + 15, ty - 10, 9, cream, 'center', 600);

  // energy arc (breath)
  ctx.beginPath(); ctx.arc(56, h - 170, 34, -Math.PI * .5, Math.PI * 1.5);
  ctx.strokeStyle = 'rgba(3,12,15,.55)'; ctx.lineWidth = 7; ctx.stroke();
  ctx.beginPath(); ctx.arc(56, h - 170, 34, -Math.PI * .5, -Math.PI * .5 + Math.PI * 2 * clamp(a.energy / 100, 0, 1));
  ctx.strokeStyle = a.energy < 20 ? '#ec8b68' : mint; ctx.lineWidth = 5; ctx.stroke();
  text(ctx, 'SOUFFLE', 56, h - 171, 7, 'rgba(246,236,213,.72)', 'center', 700, 1.2);

  // target direction caret
  if (nextRing && sortie.mode === 'flying') {
    const dx = nextRing.x - a.x, dz = nextRing.z - a.z;
    const angle = Math.atan2(dx, dz) - a.heading;
    const normalized = Math.atan2(Math.sin(angle), Math.cos(angle));
    const cx = w / 2 + clamp(normalized / (Math.PI * .75), -1, 1) * w * .33;
    ctx.save(); ctx.translate(cx, h * .33); ctx.rotate(normalized);
    ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(-6, 5); ctx.lineTo(6, 5); ctx.closePath();
    ctx.fillStyle = 'rgba(245,218,166,.78)'; ctx.fill(); ctx.restore();
    if (nextRing.number) text(ctx, `A${String(nextRing.number).padStart(2, '0')}`, cx, h * .33 + 20, 9, 'rgba(245,218,166,.7)', 'center', 700, 1.4);
  }

  // speed lines add read-at-a-glance motion
  if (sortie.mode === 'flying' && t.speed > 145) {
    ctx.globalAlpha = clamp((t.speed - 145) / 200, 0, .33);
    ctx.strokeStyle = '#f8dba4'; ctx.lineWidth = 1;
    for (let i = 0; i < 15; i++) {
      const sx = (i * 97 + Math.sin(sortie.elapsed * .7 + i) * 60) % w;
      const sy = (i * 41 + sortie.elapsed * 160) % h;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 22, sy - 3); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

export function drawPlaneOverlay(ctx, sortie, time) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const a = sortie.air;
  const scale = Math.min(w / 1280, h / 720);
  drawAircraft(ctx, w * .5, h * .64 + Math.sin(time * 4) * 1.5, scale * .78, a.roll, a.pitch, (100 - a.integrity) / 100, time);
  // exhaust glow and wingtip trails give a little aviation weight to the composition.
  ctx.save();
  ctx.globalAlpha = .28;
  ctx.strokeStyle = '#f7d49d';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(w * .36, h * .69); ctx.lineTo(w * .2, h * .75); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(w * .64, h * .69); ctx.lineTo(w * .8, h * .75); ctx.stroke();
  ctx.restore();
}

export function drawTitle(ctx, options) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  cvignette(ctx, w, h);
  const left = 72, top = 74;
  text(ctx, 'UN VOL LIBRE DANS LES CANYONS', left, top, 11, coral, 'left', 700, 3);
  text(ctx, 'ALIZÉS', left - 4, top + 76, 74, cream, 'left', 700, 6);
  text(ctx, 'LA TRAVERSÉE', left, top + 125, 15, mint, 'left', 700, 4.2);
  rule(ctx, left, top + 151, 392, 'rgba(246,236,213,.35)');
  text(ctx, 'Quatre secteurs. Vingt anneaux. Une seule ligne de vol.', left, top + 180, 15, 'rgba(246,236,213,.8)', 'left', 500);
  text(ctx, 'Le vent te donne de la vitesse. Les anneaux te rendent le souffle.', left, top + 203, 12, 'rgba(246,236,213,.55)', 'left', 500);
  const bt = options.time * 1.5;
  ctx.globalAlpha = .65 + .35 * Math.sin(bt);
  text(ctx, 'ENTRÉE / ESPACE — DÉCOLLER', left, top + 268, 15, cream, 'left', 700, 1.8);
  ctx.globalAlpha = 1;
  text(ctx, '↑↓ ←→ / SOURIS · POUSSÉE : MOLETTE OU SHIFT · P : PAUSE', left, top + 300, 10, 'rgba(246,236,213,.5)', 'left', 600, 1.2);
  // mini mission board
  const bx = w - 354, by = 93;
  panel(ctx, bx, by, 282, 190, 11);
  text(ctx, 'CAMPAGNE', bx + 18, by + 24, 10, mint, 'left', 700, 2.2);
  for (let i = 0; i < LEVELS.length; i++) {
    const yy = by + 51 + i * 31;
    const current = i === Math.floor(options.levelIndex);
    ctx.fillStyle = current ? coral : 'rgba(246,236,213,.16)';
    ctx.fillRect(bx + 18, yy - 4, 2, 18);
    text(ctx, LEVELS[i].code, bx + 31, yy + 4, 10, current ? cream : 'rgba(246,236,213,.55)', 'left', 700, 1.1);
    text(ctx, LEVELS[i].name, bx + 72, yy + 4, 12, current ? cream : 'rgba(246,236,213,.48)', 'left', 500);
  }
  text(ctx, 'M — SON · R — RELANCER · N — SUIVANT', left, h - 38, 9, 'rgba(246,236,213,.42)', 'left', 600, 1.2);
}

export function drawPause(ctx, sortie) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.fillStyle = 'rgba(4,13,16,.68)'; ctx.fillRect(0, 0, w, h);
  text(ctx, 'PAUSE', w / 2, h * .39, 42, cream, 'center', 700, 5);
  text(ctx, 'P / ÉCHAP — REPRENDRE', w / 2, h * .5, 13, mint, 'center', 700, 1.8);
  text(ctx, 'R — RECOMMENCER LE SECTEUR', w / 2, h * .55, 12, 'rgba(246,236,213,.62)', 'center', 600, 1.2);
  text(ctx, sortie.mission.level.name, w / 2, h * .66, 11, coral, 'center', 700, 2.1);
}

export function drawResult(ctx, sortie, completed) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.fillStyle = 'rgba(4,13,16,.7)'; ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 244, h / 2 - 186, 488, 372, 12);
  text(ctx, completed ? 'SECTEUR FRANCHI' : 'SORTIE INTERROMPUE', w / 2, h / 2 - 138, 13, completed ? mint : coral, 'center', 700, 3);
  text(ctx, sortie.mission.level.name, w / 2, h / 2 - 94, 30, cream, 'center', 700, 2.8);
  rule(ctx, w / 2 - 155, h / 2 - 64, 310);
  const rows = [
    ['ANNEAUX', `${sortie.ringsTaken} / ${sortie.mission.total}`],
    ['TEMPS', `${Math.round(sortie.timeLeft)} S`],
    ['INTÉGRITÉ', `${Math.round(sortie.air.integrity)} %`],
    ['SCORE', String(Math.round(sortie.score)).padStart(5, '0')],
  ];
  rows.forEach((row, i) => {
    const yy = h / 2 - 34 + i * 35;
    text(ctx, row[0], w / 2 - 139, yy, 10, 'rgba(246,236,213,.52)', 'left', 700, 1.5);
    text(ctx, row[1], w / 2 + 137, yy, 20, i === 3 ? coral : cream, 'right', 500, 1.2);
  });
  text(ctx, completed ? 'ENTRÉE — SECTEUR SUIVANT' : 'R — RELANCER · ÉCHAP — TITRE', w / 2, h / 2 + 148, 13, cream, 'center', 700, 1.8);
}

function cvignette(ctx, w, h) {
  const g = ctx.createRadialGradient(w * .5, h * .42, h * .18, w * .5, h * .42, h * .75);
  g.addColorStop(0, 'rgba(4,13,16,0)'); g.addColorStop(1, 'rgba(4,13,16,.57)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
}
