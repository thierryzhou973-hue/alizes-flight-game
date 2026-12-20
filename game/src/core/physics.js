// Flight physics and collision judgement. Pure: no canvas, no clock, no randomness.
// `step` takes a state and returns { state, events } so the whole game can be
// replayed from a seed in tests (tests/physics.test.mjs).
//
// ALIZÉS v7.0 — mechanics of the four-sector campaign:
//   anneaux, combo, précision (3 caméras gérées par le rendu)
//   étoiles d'énergie, tonneau (invulnérabilité)
//   portes FPV carrées
//   radar de portée (HUD)
//   coque (PV) en plus du chrono
//   trafic aérien mobile dans Mega City
import { clamp, lerp } from './mathx.js';
import { LANE, RING_R, trafficX } from './levels.js';
import {
  BARREL_POINTS, BOOST_PER_GRAZE, BOOST_PER_RING, BOOST_PER_STAR, GATE_POINTS,
  STAR_POINTS, TIME_PER_GOLD, TIME_PER_GATE, TIME_PER_HIT, TIME_PER_RING,
  grazeScore, levelDistance, multiplier, precisionBonus, ringScore,
} from './scoring.js';

export const ROLL_TIME = 0.7;   // durabilité du tonneau (i-frames)
export const ROLL_CD = 2.5;     // recharge du tonneau
export const POST_GRACE = 1.1;  // invulnérabilité après un choc

export function createState(level, field) {
  return {
    levelId: level.id,
    dist: 0,
    prevDist: 0,
    prevCamX: 0,
    prevCamY: 0,
    camX: 0,
    camY: 0,
    roll: 0,
    pitch: 0,
    speed: level.cruise * 0.72,
    cruise: level.cruise,
    boost: 0.55,
    heat: 0,
    boosting: false,
    timeLeft: level.timeLimit,
    goal: levelDistance(level),
    score: 0,
    combo: 0,
    bestCombo: 0,
    rings: 0,
    golds: 0,
    grazes: 0,
    misses: 0,
    hits: 0,
    precision: 0,
    stars: 0,          // énergie
    gates: 0,          // portes
    gatesMissed: 0,
    perfects: 0,       // plein axe (objectif Mega City)
    hull: level.hull || 3,     // coque
    maxHull: level.hull || 3,
    grace: 0,          // i-frames post-choc
    rollT: 0,          // tonneau en cours
    rollCd: 0,
    barrelUsed: false, // edge-trigger consommé par le pas
    over: false,
    crashed: false,
    elapsed: 0,
    sectorTime: 0,
    shake: 0,
    flash: 0,
    hitFlash: 0,
  };
}

const APPROACH_LAT = 8.8;
const APPROACH_VERT = 5.8;
const SPEED_RESPONSE = 2.5;

/**
 * Advance the flight by dt seconds.
 * input : { x, y, boost, brake, roll } — roll est un edge (le joueur maintient ou non).
 */
export function step(s, input, dt, level, field) {
  const n = { ...s };
  const ev = [];
  n.prevDist = s.dist;
  n.prevCamX = s.camX;
  n.prevCamY = s.camY;
  n.elapsed = s.elapsed + dt;
  n.sectorTime = s.sectorTime + dt;

  // --- tonneau (edge) -------------------------------------------------
  n.rollCd = Math.max(0, s.rollCd - dt);
  n.rollT = Math.max(0, s.rollT - dt);
  n.grace = Math.max(0, s.grace - dt);
  if (input.roll && s.rollCd <= 0 && !s.over) {
    n.rollT = ROLL_TIME;
    n.rollCd = ROLL_CD;
    n.score += BARREL_POINTS;
    ev.push({ type: 'barrel', points: BARREL_POINTS });
  }
  const rolling = n.rollT > 0;
  const invuln = rolling || n.grace > 0;

  // --- engine ---------------------------------------------------------------
  const wantsBoost = !!input.boost && s.heat < 0.98 && s.boost > 0.02 && !s.over;
  n.boosting = wantsBoost;
  const target = s.over ? 0 : wantsBoost
    ? s.cruise * 2.05
    : input.brake ? s.cruise * 0.55 : s.cruise;
  const k = 1 - Math.exp(-dt * SPEED_RESPONSE);
  n.speed = lerp(s.speed, target, k);
  if (n.speed < 0.01 && s.over) n.speed = 0;

  if (wantsBoost) {
    n.boost = clamp(s.boost - dt * 0.42, 0, 1);
    n.heat = clamp(s.heat + dt * 0.30, 0, 1);
  } else {
    n.heat = clamp(s.heat - dt * 0.34, 0, 1);
    n.boost = clamp(s.boost + dt * 0.03, 0, 1);
  }

  // --- attitude -------------------------------------------------------------
  const ax = clamp(input.x, -1, 1);
  const ay = clamp(input.y, -1, 1);
  n.camX = clamp(s.camX + ax * APPROACH_LAT * dt * (1 + (n.speed / s.cruise - 1) * 0.15), -LANE.x, LANE.x);
  n.camY = clamp(s.camY + ay * APPROACH_VERT * dt, -LANE.y, LANE.y);
  n.roll = lerp(s.roll, ax * 0.62, 1 - Math.exp(-dt * 11));
  n.pitch = lerp(s.pitch, ay * 0.42, 1 - Math.exp(-dt * 9));

  // --- forward motion -------------------------------------------------------
  n.dist = s.dist + n.speed * dt;

  // --- judgement ------------------------------------------------------------
  const span = n.dist - s.dist;
  const at = (z) => (span <= 1e-9 ? 1 : clamp((z - s.dist) / span, 0, 1));
  const crossX = (t) => lerp(s.camX, n.camX, t);
  const crossY = (t) => lerp(s.camY, n.camY, t);

  // anneaux (précision)
  for (const ring of field.rings) {
    if (ring.judged) continue;
    if (ring.z <= s.dist) continue;
    if (ring.z > n.dist + 0.001) continue;
    const t = at(ring.z);
    const dx = crossX(t) - ring.ox;
    const dy = crossY(t) - ring.oy;
    const d = Math.hypot(dx, dy);
    const gold = !!ring.gold;
    if (d <= ring.r * 0.90) {
      ring.judged = true;
      ring.result = 'thread';
      const pts = ringScore(n.combo, gold);
      const ratio = d / (ring.r * 0.90);
      const extra = precisionBonus(pts, ratio);
      n.precision += extra;
      n.score += pts + extra;
      n.combo += 1;
      n.bestCombo = Math.max(n.bestCombo, n.combo);
      n.rings += 1;
      if (gold) n.golds += 1;
      if (ratio < 0.22) n.perfects += 1;
      n.timeLeft += gold ? TIME_PER_GOLD : TIME_PER_RING;
      n.boost = clamp(n.boost + BOOST_PER_RING, 0, 1);
      n.flash = 1;
      ev.push({
        type: 'thread', ring, points: pts, precision: extra, total: pts + extra,
        perfect: ratio < 0.22, gold, x: ring.ox, y: ring.oy, z: ring.z,
        mult: multiplier(n.combo),
      });
    } else if (d <= ring.r * 1.62) {
      ring.judged = true;
      ring.result = 'graze';
      const pts = grazeScore(n.combo);
      n.score += pts;
      n.combo += 1;
      n.bestCombo = Math.max(n.bestCombo, n.combo);
      n.grazes += 1;
      n.boost = clamp(n.boost + BOOST_PER_GRAZE, 0, 1);
      ev.push({ type: 'graze', ring, points: pts, x: (ring.ox + crossX(t)) / 2, y: (ring.oy + crossY(t)) / 2, z: ring.z });
    } else {
      ring.judged = true;
      ring.result = 'miss';
      n.misses += 1;
      if (n.combo >= 3) ev.push({ type: 'chainLost', combo: n.combo });
      n.combo = 0;
      ev.push({ type: 'miss', ring, x: ring.ox, y: ring.oy, z: ring.z });
      break;
    }
  }

  // portes FPV : test rectangulaire, gros score + temps
  for (const gate of field.gates) {
    if (gate.judged) continue;
    if (gate.z <= s.dist) continue;
    if (gate.z > n.dist + 0.001) continue;
    const t = at(gate.z);
    const dx = Math.abs(crossX(t) - gate.ox);
    const dy = Math.abs(crossY(t) - gate.oy);
    const inside = dx <= gate.w * 0.5 * 0.92 && dy <= gate.h * 0.5 * 0.92;
    const near = dx <= gate.w * 0.5 * 1.45 && dy <= gate.h * 0.5 * 1.45;
    gate.judged = true;
    if (inside) {
      gate.result = 'thread';
      const pts = GATE_POINTS * multiplier(n.combo);
      n.score += pts;
      n.combo += 1;
      n.bestCombo = Math.max(n.bestCombo, n.combo);
      n.gates += 1;
      n.timeLeft += TIME_PER_GATE;
      n.flash = 1;
      ev.push({ type: 'gate', gate, points: pts, x: gate.ox, y: gate.oy, z: gate.z, mult: multiplier(n.combo) });
    } else if (near) {
      gate.result = 'graze';
      const pts = Math.round(GATE_POINTS * 0.25) * multiplier(n.combo);
      n.score += pts;
      n.grazes += 1;
      ev.push({ type: 'gateGraze', gate, points: pts, x: gate.ox, y: gate.oy, z: gate.z });
    } else {
      gate.result = 'miss';
      n.gatesMissed += 1;
      if (n.combo >= 3) ev.push({ type: 'chainLost', combo: n.combo });
      n.combo = 0;
      ev.push({ type: 'gateMiss', gate, x: gate.ox, y: gate.oy, z: gate.z });
    }
  }

  // énergies : capture au contact, recharge la poussée
  for (const star of field.stars) {
    if (star.taken) continue;
    if (star.z <= s.dist) continue;
    if (star.z > n.dist + 0.001) continue;
    const t = at(star.z);
    const d = Math.hypot(crossX(t) - star.ox, crossY(t) - star.oy);
    if (d <= star.r) {
      star.taken = true;
      n.stars += 1;
      n.score += STAR_POINTS * multiplier(Math.max(0, n.combo - 1));
      n.boost = clamp(n.boost + BOOST_PER_STAR, 0, 1);
      n.timeLeft += 0.6;
      ev.push({ type: 'star', star, points: STAR_POINTS, x: star.ox, y: star.oy, z: star.z });
    }
  }

  // rochers (obstacles fixes)
  if (!invuln) {
    for (const hz of field.hazards) {
      if (hz.hit) continue;
      if (hz.z <= s.dist || hz.z > n.dist + 0.001) continue;
      const t = at(hz.z);
      const dx = Math.abs(crossX(t) - hz.ox);
      const dy = Math.abs(crossY(t) - hz.oy);
      if (dx < hz.w + 0.28 && dy < hz.h * 0.55 + 0.3) {
        hz.hit = true;
        hz.struckAt = n.elapsed;
        applyHit(n, ev, hz, 'rock');
        break;
      }
    }
  } else {
    for (const hz of field.hazards) {
      if (hz.hit) continue;
      if (hz.z <= s.dist || hz.z > n.dist + 0.001) continue;
      hz.hit = true; // traversé pendant les i-frames : compté comme passé
      hz.ghosted = true;
    }
  }

  // trafic aérien mobile (Mega City)
  if (!invuln) {
    for (const tr of field.traffic) {
      if (tr.hit) continue;
      if (tr.z <= s.dist || tr.z > n.dist + 0.001) continue;
      const t = at(tr.z);
      const tx = trafficX(tr, n.elapsed);
      const dx = Math.abs(crossX(t) - tx);
      const dy = Math.abs(crossY(t) - tr.oy);
      if (dx < tr.w * 0.5 + 0.3 && dy < tr.h * 0.5 + 0.26) {
        tr.hit = true;
        applyHit(n, ev, tr, 'traffic');
        break;
      }
    }
  } else {
    for (const tr of field.traffic) {
      if (tr.hit) continue;
      if (tr.z <= s.dist || tr.z > n.dist + 0.001) continue;
      tr.hit = true;
      tr.ghosted = true;
    }
  }

  // --- clock, coque et arrivée ----------------------------------------------
  n.timeLeft = Math.max(0, n.timeLeft - dt);
  if (n.hull <= 0) {
    n.over = true;
    n.crashed = true;
  } else if (n.timeLeft <= 0) {
    n.over = true;
  } else if (n.dist >= s.goal) {
    n.over = true;
  }

  n.shake = Math.max(0, n.shake - dt * 2.6);
  n.flash = Math.max(0, n.flash - dt * 3.2);
  n.hitFlash = Math.max(0, n.hitFlash - dt * 1.6);
  return { state: n, events: ev };
}

function applyHit(n, ev, obj, kind) {
  n.hits += 1;
  n.combo = 0;
  n.hull -= 1;                       // la coque encaisse
  n.grace = POST_GRACE;              // petite accalmie pour ne pas se faire écraser deux fois
  n.timeLeft -= TIME_PER_HIT;
  n.speed = Math.max(n.speed * 0.55, 12);
  n.shake = Math.min(1, n.shake + 1);
  n.hitFlash = 1;
  ev.push({ type: 'hit', obj, kind, x: obj.ox, y: obj.oy, z: obj.z, penalty: TIME_PER_HIT, hull: n.hull });
}

/** A ring counts as threadable for the autopilot used by the attract screen. */
export function nearestRing(field, dist, lookahead = 240) {
  let best = null;
  let bestZ = Infinity;
  for (const r of field.rings) {
    if (r.judged || r.z <= dist) continue;
    if (r.z - dist > lookahead) continue;
    if (r.z < bestZ) { bestZ = r.z; best = r; }
  }
  return best;
}

/** Steering that flies through the next ring. Used by the title-screen demo. */
export function autopilot(state, field) {
  const target = nearestRing(field, state.dist);
  if (!target) return { x: 0, y: 0, boost: false, brake: false, roll: false };
  const lead = clamp((target.z - state.dist) / 150, 0.2, 1);
  const dx = target.ox - state.camX;
  const dy = target.oy - state.camY;
  return {
    x: clamp(dx * 1.6 * (1.2 - lead), -1, 1),
    y: clamp(dy * 1.5 * (1.2 - lead), -1, 1),
    boost: false,
    brake: false,
    roll: false,
  };
}

export { RING_R };
