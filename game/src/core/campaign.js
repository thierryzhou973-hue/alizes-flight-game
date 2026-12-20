// Campaign glue: sector snapshots, transitions, per-sector objectives, finale.
// Pure module — no DOM — so tests can drive a whole four-sector campaign headlessly.
import { clamp } from './mathx.js';
import { LEVELS, levelAt } from './levels.js';
import { OBJECTIVE_BONUS, PAR_CAMPAIGN, rankFor } from './scoring.js';

/** Fields of state that carry across a sector transition. */
const CARRY = [
  'score', 'combo', 'bestCombo', 'rings', 'golds', 'grazes', 'misses', 'hits',
  'precision', 'stars', 'gates', 'gatesMissed', 'perfects', 'elapsed',
];

export function createCampaign(startSector = 0) {
  return {
    active: true,
    sector: clamp(startSector, 0, LEVELS.length - 1),
    runs: 0,             // sectors completed (including practice attempts counted at finish)
    snap: null,          // state snapshot taken at sector start, for per-sector stats
    objectives: [],      // one entry per sector: { done, met, label }
    sectorScores: [],    // score deltas per completed sector
    transition: 0,       // >0 while the interstitial is showing
    finale: false,
  };
}

/** Take a snapshot of the counters a sector starts from. */
export function snapState(state) {
  const snap = {};
  for (const k of CARRY) snap[k] = state[k] || 0;
  return snap;
}

export function sectorStats(state, snap) {
  if (!snap) return null;
  const diff = (k) => (state[k] || 0) - (snap[k] || 0);
  return {
    score: diff('score'),
    rings: diff('rings'),
    golds: diff('golds'),
    grazes: diff('grazes'),
    misses: diff('misses'),
    hits: diff('hits'),
    precision: diff('precision'),
    stars: diff('stars'),
    gates: diff('gates'),
    perfects: diff('perfects'),
  };
}

/** Progress of the current sector's objective, from the state counters. */
export function objectiveProgress(level, state, snap) {
  const obj = level.objective;
  if (!obj) return { label: '', have: 0, need: 0, met: true, pct: 1 };
  const snapVal = snap ? (snap[obj.stat] || 0) : 0;
  const have = Math.max(0, (state[obj.stat] || 0) - snapVal);
  const met = have >= obj.need;
  return { label: obj.label, have, need: obj.need, met, pct: clamp(have / obj.need, 0, 1) };
}

/** Did the pilot earn the sector (reached the goal without crashing)? */
export function sectorWon(state) {
  return !!state.over && !state.crashed && state.dist >= state.goal;
}

/**
 * Called when a run ends. Returns:
 *  { action: 'transition' | 'results' | 'finale', ... }
 *  - transition : sector won mid-campaign → carry into the next sector
 *  - finale     : campaign finished → totals
 *  - results    : run lost (crash / timeout) or practice → results screen
 */
export function finishRun(campaign, state, levelIndex, { practice = false } = {}) {
  const level = levelAt(levelIndex);
  const won = sectorWon(state);
  const stats = sectorStats(state, campaign.snap);
  const obj = objectiveProgress(level, state, campaign.snap);
  const objMet = won && obj.met;
  if (objMet) state.score += OBJECTIVE_BONUS;

  if (practice || !campaign.active) {
    return { action: 'results', won, stats, objective: obj, objectiveMet: objMet };
  }

  if (won && levelIndex < LEVELS.length - 1) {
    const next = levelIndex + 1;
    campaign.sector = next;
    campaign.runs += 1;
    campaign.objectives.push({ met: objMet, label: obj.label, have: obj.have, need: obj.need });
    campaign.sectorScores.push((stats ? stats.score : 0) + (objMet ? OBJECTIVE_BONUS : 0));
    campaign.transition = 1.6;
    return { action: 'transition', next, stats, objective: obj, objectiveMet: objMet };
  }

  if (won) {
    campaign.runs += 1;
    campaign.objectives.push({ met: objMet, label: obj.label, have: obj.have, need: obj.need });
    campaign.sectorScores.push((stats ? stats.score : 0) + (objMet ? OBJECTIVE_BONUS : 0));
    campaign.finale = true;
    const total = campaign.sectorScores.reduce((a, b) => a + b, 0);
    return {
      action: 'finale',
      stats, objective: obj, objectiveMet: objMet,
      total, rank: rankFor(total, PAR_CAMPAIGN),
    };
  }

  campaign.active = false;
  return { action: 'results', won: false, stats, objective: obj, objectiveMet: objMet };
}

/** Prepare `state` for the next sector: fresh clock, keep the carried counters. */
export function applyTransition(state, nextLevel) {
  const out = { ...state };
  for (const k of CARRY) out[k] = state[k];
  out.levelId = nextLevel.id;
  out.timeLeft = nextLevel.timeLimit;
  out.goal = nextLevel.timeLimit * nextLevel.cruise * 0.92;
  out.cruise = nextLevel.cruise;
  out.speed = Math.max(state.speed, nextLevel.cruise * 0.55);
  out.hull = Math.min(state.maxHull, (state.hull || 0) + 1); // +1 coque entre deux secteurs
  out.over = false;
  out.crashed = false;
  out.rollT = 0;
  out.rollCd = 0;
  out.grace = 0.8;
  out.shake = 0;
  out.flash = 0;
  out.hitFlash = 0;
  out.sectorTime = 0;
  return out;
}
