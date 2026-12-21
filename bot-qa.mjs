// ALIZÉS 9bis — Bot QA (simulation headless, aucun rendu)
// Usage : node bot-qa.mjs
// 1) Passif  : aucune entrée -> doit finir en crash/échec (mode 'failed').
// 2) Piloté  : pilote PD vers l'anneau suivant + recentrage canyon -> >= 4 anneaux.
// Sortie : JSON avec chiffres réels de la simulation. Code de sortie != 0 si un critère échoue.
import { Sortie } from './game/src/flight.js';
import { centerX, floorY, canyonLeftEdge, canyonRightEdge } from './game/src/world.js';

const DT = 1 / 60;
const MAX_TICKS = 60 * 240; // borne dure : 240 s simulées
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function nextRing(s) {
  const rings = s.mission.rings;
  const gate = rings[rings.length - 1];
  if (s.mission.gateUnlocked && gate && !gate.collected) return gate;
  return rings.find((r) => !r.collected && !r.miss) ?? null;
}

function passiveInput() {
  return { turn: 0, pitch: 0, throttle: 0, mousePitch: 0, boost: false };
}

function pilotedInput(s) {
  const a=s.air, ring=nextRing(s);
  const tx=ring?ring.x*.5+centerX(a.z+400)*.5:centerX(a.z+400);
  return {turn:clamp((tx-a.x)/80-(a.vx||0)/120,-1,1),
          pitch:ring?clamp((ring.y-a.y)/30,-1,1):0,
          throttle:0,mousePitch:0,boost:false};
}

function run(name, inputFn) {
  const s = new Sortie();
  s.start(0);
  let ticks = 0;
  while (s.mode === 'flying' && ticks < MAX_TICKS) {
    s.update(DT, inputFn(s));
    ticks++;
  }
  return {
    name,
    mode: s.mode,
    crashCause: s.crashCause || null,
    ringsTaken: s.ringsTaken,
    requiredTaken: s.requiredTaken,
    missed: s.missed,
    wallHits: s.wallHits,
    respawns: s.respawns,
    precisionTaken: s.precisionTaken,
    bestCombo: s.bestCombo,
    score: s.score,
    elapsedSec: Math.round(s.elapsed * 100) / 100,
    ticks,
    timeLeftSec: Math.round(s.timeLeft * 100) / 100,
    integrity: Math.round(s.air.integrity),
    finalZ: Math.round(s.air.z),
    finalSpeed: Math.round(s.air.speed),
    gateUnlocked: s.mission.gateUnlocked,
    finishCrossed: s.finishCrossed,
  };
}

const passive = run('passif', passiveInput);
const piloted = run('pilote', pilotedInput);

const checks = {
  passifCrashOuEchec: passive.mode === 'failed',
  piloteAuMoins4Anneaux: piloted.ringsTaken >= 4,
};
const ok = Object.values(checks).every(Boolean);

console.log(JSON.stringify({ passive, piloted, checks, ok }, null, 2));
if (!ok) process.exitCode = 1;
