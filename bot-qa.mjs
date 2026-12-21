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
  const a = s.air;
  const ring = nextRing(s);
  // Cible latérale : anneau, bornée par le centre du canyon en anticipation
  // pour ne pas couper les parois dans les virages serrés.
  // Pure-pursuit : point de visée à 170 devant sur la ligne centrale,
  // tiré vers l'anneau quand il approche (canyon effectif : ±~60 seulement).
  const aimZ = ring && ring.z - a.z < 220 ? Math.max(a.z + 50, ring.z) : a.z + 220;
  // Centre réel du corridor (wobble des parois inclus), comme un humain le voit.
  let targetX = (canyonLeftEdge(aimZ) + canyonRightEdge(aimZ)) / 2;
  let targetY = floorY(a.z) + 64;
  let dzRing = 240;
  if (ring) {
    dzRing = Math.max(1, ring.z - a.z);
    const w = clamp(1 - dzRing / 550, 0, 0.85);
    targetX = targetX * (1 - w) + ring.x * w;
    targetY = ring.y;
  }
  // Certains centres d'anneaux sont hors corridor sûr : borner la visée
  // à 30 des parois au point visé (rayon d'anneau ~100, collecte facile).
  targetX = clamp(targetX, canyonLeftEdge(aimZ) + 18, canyonRightEdge(aimZ) - 18);
  // Cap désiré : on regarde 1,4 s devant pour anticiper la courbure du canyon.
  const lookZ = Math.min(aimZ, a.z + Math.max(90, a.speed * 1.4));
  const desiredHeading = Math.atan2(targetX - a.x, Math.max(40, lookZ - a.z));
  const headingErr = wrapPi(desiredHeading - a.heading);
  // Cascade : cap -> inclinaison désirée, puis inclinaison -> manche.
  // L'avion vire au roulis (yawRate ~ tan(roll)), le manche commande le roulis.
  const desiredRoll = clamp(headingErr * 2.6 - a.yawRate * 0.55, -0.95, 0.95);
  const turn = clamp((desiredRoll - a.roll) * 3.2 - a.rollRate * 0.6, -1, 1);

  // Pitch : vitesse verticale requise pour rejoindre l'altitude de l'anneau.
  const timeToRing = clamp(dzRing / Math.max(60, a.speed), 0.4, 6);
  let wantedVy = clamp((targetY - a.y) / timeToRing, -38, 38);
  // Sécurité sol : remonter franchement si trop bas.
  const alt = a.y - floorY(a.z);
  if (alt < 34) wantedVy = Math.max(wantedVy, 26);
  const pitchNeeded = Math.asin(clamp(wantedVy / Math.max(40, a.speed * 0.68), -0.6, 0.6));
  const pitch = clamp(pitchNeeded / 0.5, -1, 1); // pitchWanted = pitchInput * 0.5

  // Vitesse cible ~118 : assez rapide pour le chrono, assez lente pour tourner.
  const throttle = clamp((118 - a.speed) / 38, -1, 1);

  return { turn, pitch, throttle, mousePitch: 0, boost: false };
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
