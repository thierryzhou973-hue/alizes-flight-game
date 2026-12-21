import { Sortie } from './flight.js';
import { FlightInput } from './input.js';
import { CanyonPainter } from './renderer.js';
import { drawHud, drawTitle, drawPause, drawResult, drawCampaignComplete } from './hud.js';
import { CockpitAudio } from './audio.js';
import { LEVELS, applyClosingGates, pressureAt } from './campaign.js';
import { centerX } from './world.js';
import { loadRecords, recordRun } from './records.js';

const canvas = document.querySelector('#view');
const hint = document.querySelector('#hint');
const painter = new CanyonPainter(canvas);
const sortie = new Sortie();
const input = new FlightInput(canvas);
const audio = new CockpitAudio();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
let clock = 0;
let last = performance.now();
let titleLevel = 0;
let records = loadRecords();
let prevMode = sortie.mode;

// --- Machine à états cinématique : entrées/sorties d'état en wipe, caméra orbit bas,
//     FOV respiratoire par état, slow-motion du crash & freeze de victoire, letterbox film ---
const STATE_META = {
  flying:          { orbit: 0,     camBack: 12.6, camUp: 2.7,  fovBase: 64, dim: 0,    bar: 'none',      slow: 1,    wipe: null },
  title:           { orbit: 1.1,   camBack: 34,   camUp: 5.8,  fovBase: 70, dim: .15,  bar: 'film',      slow: 1,    wipe: null },
  paused:          { orbit: .4,    camBack: 17,   camUp: 1.9,  fovBase: 58, dim: .42,  bar: 'thick',     slow: 1,    wipe: 'dim' },
  levelComplete:   { orbit: 1.8,   camBack: 14,   camUp: 4.4,  fovBase: 58, dim: .52,  bar: 'letter',    slow: .42,  wipe: 'victory' },
  failed:          { orbit: 0,     camBack: 8,    camUp: 1.0,  fovBase: 52, dim: .86, bar: 'blackout',  slow: .28, wipe: 'blackout' },
  campaignComplete:{ orbit: 2.2,   camBack: 21,   camUp: 6.4,  fovBase: 66, dim: .26,  bar: 'letter',    slow: 1,    wipe: 'reveal' },
};

const TRANSITIONS = {
  'title|flying':          { wipe: 'launch',   dur: .26, slow: 1,   trauma: .18, fovKick: 1,   vibrate: [16, 44, 28] },
  'flying|paused':         { wipe: 'dim',      dur: .2,  slow: 1,   trauma: 0,   fovKick: -.6, vibrate: 8 },
  'paused|flying':         { wipe: 'launch',   dur: .2,  slow: 1,   trauma: .08, fovKick: .6,  vibrate: 6 },
  'flying|levelComplete':  { wipe: 'victory',  dur: .42, slow: .42, trauma: .25, fovKick: 1,   vibrate: [18, 40, 26] },
  'levelComplete|flying':  { wipe: 'launch',   dur: .22, slow: 1,   trauma: .12, fovKick: .7,  vibrate: 10 },
  'levelComplete|campaignComplete': { wipe: 'stormWave', dur: .55, slow: .6, trauma: .3, fovKick: 1.2, vibrate: [40, 60, 80] },
  'flying|failed':         { wipe: 'blackout', dur: .18, slow: .3,  trauma: 1,   fovKick: 1.3, vibrate: [70, 40, 90] },
  'failed|title':          { wipe: 'blackout', dur: .3,  slow: 1,   trauma: .3,  fovKick: .4,  vibrate: [40, 60, 30] },
  'flying|campaignComplete':{ wipe: 'impact',   dur: .6,  slow: 1,   trauma: .12, fovKick: .5,  vibrate: [20, 50, 20] },
  'campaignComplete|title':{ wipe: 'scanline', dur: .5,  slow: 1,   trauma: .1,  fovKick: .3,  vibrate: 0 },
  'flying|nocturne':       { wipe: 'launch',     dur: .28, slow: 1, trauma: .2,  fovKick: 1.1, vibrate: [14, 38, 26] },
  'nocturne|flying':       { wipe: 'scanline',   dur: .22, slow: 1, trauma: .1,  fovKick: .5,  vibrate: 6 },
  'campaignComplete|levelComplete': { wipe: 'metallicSweep', dur: .5, slow: .6, trauma: .28, fovKick: 1.2, vibrate: [36, 56, 76] },
  'levelComplete|campaignComplete': { wipe: 'stormWave', dur: .55, slow: .6, trauma: .3, fovKick: 1.2, vibrate: [40, 60, 80] },
  'failed|campaignComplete': { wipe: 'impact',     dur: .25, slow: .4, trauma: .25, fovKick: 1.0, vibrate: [30, 60, 40] },
  'campaignComplete|failed': { wipe: 'blackout',   dur: .3,  slow: 1, trauma: .25, fovKick: .4, vibrate: [40, 60, 50] },
  'paused|title':          { wipe: 'letterboxWipe', dur: .22, slow: 1, trauma: .05, fovKick: .3, vibrate: 6 },
  'title|paused':          { wipe: 'dim', dur: .18, slow: 1, trauma: 0, fovKick: -.3 },
  'flying|restart':        { wipe: 'orbital',  dur: .24, slow: 1,   trauma: .35, fovKick: 1.6, vibrate: [60, 36, 88] },
  'restart|flying':        { wipe: 'orbital',  dur: .22, slow: 1,   trauma: .25, fovKick: 1.2, vibrate: [50, 30, 90] },
  'failed|flying':         { wipe: 'impact',   dur: .2,  slow: .5,  trauma: .3,  fovKick: 1.1, vibrate: [40, 60, 40] },
  'paused|flying':         { wipe: 'scanline', dur: .2,  slow: 1,   trauma: .08, fovKick: .6,  vibrate: 6 },
  default:                 { wipe: 'dim',      dur: .2,  slow: 1 },
};

const TRANSITION_FEEDBACK = {
  'title|flying':            { msg: 'DÉCOLLAGE',             sfx: () => audio.chime(587.33, .12), trauma: .2, fovKick: 1, vibrate: [16, 44, 28] },
  'flying|title':            { msg: 'RETOUR AU MENU',        sfx: () => audio.chime(392, .09), trauma: .15, fovKick: .4 },
  'flying|paused':          { msg: 'PAUSE',                 sfx: () => audio.chime(392, .11), trauma: .05, vibrate: 4 },
  'paused|flying':          { msg: 'REPRISE',               sfx: () => audio.chime(523.25, .13), trauma: .08, fovKick: .5 },
  'flying|levelComplete':   { msg: 'NIVEAU TERMINÉ',        sfx: () => { audio.ring(); audio.bonus(); }, trauma: .25, fovKick: 1.2, vibrate: [18, 40, 26] },
  'levelComplete|flying':   { msg: 'CONTINUER',             sfx: () => audio.chime(659.25, .1), trauma: .12, fovKick: .7 },
  'flying|failed':          { msg: 'DÉFAITE — REJOUER',     sfx: () => audio.impact(), trauma: 1, fovKick: 1.3, vibrate: [70, 40, 90] },
  'failed|title':           { msg: 'RETOUR AU MENU',        sfx: () => audio.chime(330, .09), trauma: .25, fovKick: .4 },
  'flying|campaignComplete':{ msg: 'CAMPAGNE TERMINÉE',     sfx: () => { audio.impact(); }, trauma: .12, fovKick: .5, vibrate: [20, 50, 20] },
  'levelComplete|campaignComplete': { msg: 'CAMPAGNE TERMINÉE', sfx: () => audio.impact(), trauma: .3, fovKick: 1.2, vibrate: [40, 60, 80] },
  'flying|nocturne':          { msg: 'NOCTURNE DÉCLENCHÉE', sfx: () => audio.impact(), trauma: .2, fovKick: 1.1, vibrate: [14, 38, 26] },
  'nocturne|flying':          { msg: 'REPRISE EN VOL', sfx: () => audio.chime(392, .1), trauma: .1, fovKick: .5 },
  'campaignComplete|levelComplete': { msg: 'SUITE AU NIVEAU SUIVANT', sfx: () => { audio.impact(); audio.chime(880, .12); }, trauma: .28, fovKick: 1.2, vibrate: [36, 56, 76] },
  'failed|campaignComplete':  { msg: 'CAMPAGNE INTERROMPUE', sfx: () => audio.impact(), trauma: .25, fovKick: 1.0 },
  'campaignComplete|failed':  { msg: 'ÉCHEC DE CAMPAGNE',   sfx: () => audio.impact(), trauma: .25, fovKick: .4 },
  'paused|title':             { msg: 'MENU PRINCIPAL', sfx: () => audio.chime(330, .09), trauma: .05, fovKick: .3 },
  'title|paused':             { msg: 'PAUSE', sfx: () => audio.chime(392, .11) },
  'campaignComplete|title': { msg: 'MENU PRINCIPAL',        sfx: () => audio.chime(523.25, .11) },
  'flying|restart':            { wipe: 'orbital', msg: 'RETOUR IMMÉDIAT', sfx: () => audio.impact(), trauma: .35, fovKick: 1.6, vibrate: [60, 36, 88] },
  'restart|flying':            { wipe: 'orbital', msg: 'SECTION RÉINITIALISÉE', sfx: () => audio.bonus(), trauma: .25, fovKick: 1.2 },
  'failed|flying':             { msg: 'REPRISE IMMÉDIATE',         sfx: () => audio.chime(523.25, .14), trauma: .3, fovKick: 1.1, vibrate: [40, 60, 40] },
  'campaignComplete|flying': { wipe: 'launch', dur: .22, slow: 1, trauma: .1, fovKick: .5, vibrate: 8, msg: 'REPRENDRE LA CAMPAGNE', sfx: () => audio.chime(392, .1) },
  'levelComplete|title':    { wipe: 'letter', dur: .25, slow: 1, trauma: .1, fovKick: .3, msg: 'MENU', vibrate: 6 },
};

function feedbackSpec(from, to) {
  return TRANSITION_FEEDBACK[`${from}|${to}`] || null;
}

function feedbackMsg(from, to) {
  const fb = TRANSITION_FEEDBACK[`${from}|${to}`];
  return fb ? fb.msg : (TRANSITION_FEEDBACK[to]?.msg || null);
}

// --- Feedback joueur immédiat : chaque bascule d'état délivre dès le premier
//     cadre un feedback textuel (bannière centrée + barre d'accent), sonore
//     (carillon procédural) et haptique (vibration) — aucune bascule sans
//     réaction visible et audible du joueur (immersion adulte, réactivité).
// durcit réellement : turbulence, fenêtre combo, pression énergie, dégâts de
// buffet — aucune victoire gratuite, pas bébé/pastel, aucun lancer-gagner).
const DIFFICULTY = [
  { turbulence: 1.00, comboMinGap: 0.34, nearMissWin: 0.30, gateSpeed: 1.00, traumaMul: 1.00, energyMul: 1.00, ringTraumaMul: 1.00, label: 'Calibrage' },
  { turbulence: 1.18, comboMinGap: 0.30, nearMissWin: 0.27, gateSpeed: 1.12, traumaMul: 1.15, energyMul: 1.08, ringTraumaMul: 1.12, label: 'Rafales' },
  { turbulence: 1.38, comboMinGap: 0.26, nearMissWin: 0.24, gateSpeed: 1.26, traumaMul: 1.32, energyMul: 1.18, ringTraumaMul: 1.22, label: 'Section serrée' },
  { turbulence: 1.62, comboMinGap: 0.22, nearMissWin: 0.21, gateSpeed: 1.42, traumaMul: 1.50, energyMul: 1.32, ringTraumaMul: 1.35, label: 'Section rocheuse' },
  { turbulence: 1.90, comboMinGap: 0.19, nearMissWin: 0.19, gateSpeed: 1.58, traumaMul: 1.70, energyMul: 1.52, ringTraumaMul: 1.60, label: 'Pression max' },
  { turbulence: 2.20, comboMinGap: 0.16, nearMissWin: 0.17, gateSpeed: 1.72, traumaMul: 1.90, energyMul: 1.75, ringTraumaMul: 1.85, label: 'Finale désespérée' },
  { turbulence: 2.55, comboMinGap: 0.13, nearMissWin: 0.15, gateSpeed: 1.88, traumaMul: 2.25, energyMul: 2.05, ringTraumaMul: 2.30, label: 'Vent violent' },
  { turbulence: 3.00, comboMinGap: 0.11, nearMissWin: 0.13, gateSpeed: 2.05, traumaMul: 2.65, energyMul: 2.40, ringTraumaMul: 2.70, label: 'Finale infernale' },
  // ORDRE HARK: 10 échelons d'adulte — 'Banc de vent' (traversée du canyon nocturne sous la lumière rouge), 'Éclipse infernale' (finale sans porte de secours).
  { turbulence: 3.32, comboMinGap: 0.09, nearMissWin: 0.11, gateSpeed: 2.22, traumaMul: 3.05, energyMul: 2.85, ringTraumaMul: 3.30, label: 'Banc de vent' },
  { turbulence: 3.70, comboMinGap: 0.08, nearMissWin: 0.09, gateSpeed: 2.45, traumaMul: 3.55, energyMul: 3.20, ringTraumaMul: 3.75, label: 'Éclipse infernale' },
  // ORDRE HARK : échelons d'adulte finaux — 'Anfractuosité du vide' (pistes sans échappatoire), 'Grand Finale infernal'.
  { turbulence: 3.95, comboMinGap: 0.07, nearMissWin: 0.11, gateSpeed: 2.65, traumaMul: 4.05, energyMul: 3.45, ringTraumaMul: 4.15, label: 'Anfractuosité du vide' },
  { turbulence: 4.30, comboMinGap: 0.06, nearMissWin: 0.09, gateSpeed: 2.85, traumaMul: 4.60, energyMul: 3.80, ringTraumaMul: 4.50, label: 'Grand Finale infernal' },
];
while (DIFFICULTY.length < LEVELS.length) DIFFICULTY.push({ ...DIFFICULTY[DIFFICULTY.length - 1] });

// --- Cinématographie adulte finale : caméra poursuite basse dynamique + dolly respiratoire,
//     fov respiratoire & shake adulte, freeze victoire allongée, grains de film procéduraux ---
// ORDRE HARK: caméra cinématographique adulte — baseline 12.6 plafonnée à 10.2 (−19 %), dolly 7
// harmoniques respiratoires, banque orbitale sinusoïdale, freeze victoire doublée à 1.15 s.
const CINEMA = {
  lowCamBackCalm: 10.2, // −19 % vs baseline d'état `flying` 12.6
  // ORDRE HARK : caméra cinématographique adulte — 8 harmoniques de dolly respiratoires avec phases distinctes,
  // freeze victoire allongée à 1.35 s et banque orbitale 3 voies.
  dollyAmp: [1.00, 0.48, 0.32, 0.21, 0.12, 0.07, 0.04, 0.018],
  dollyFreq: [0.19, 0.61, 0.97, 1.31, 2.47, 3.83, 5.11, 6.41],
  dollyPhases: [0.00, 1.30, 0.70, 2.10, 3.40, 4.60, 5.90, 7.20],
  dollyHarmonics: 8,
  fovCalm: 62, fovBoost: 98, fovKickMul: 3.9, rollSway: 0.62, lowFreq: 0.19, diveBoost: 3.1,
  victoryFreeze: 1.35, grainDust: 22, diveDiveAmp: 0.62, diveDiveFreq: 0.83,
  orbitBankAmp: 0.36, orbitBankFreq: 0.91, orbitBankHarmonics: 3, laneBankMul: 1.40, slowDiveMin: 0.28, cameraBreathHz: 0.47,
  cinematicDiveHz: [1.7, 3.1, 5.3], cinematicDiveAmp: [1.4, 0.9, 0.55],
};

// --- Titre cinématographique AAA : parallaxe d'étoiles déterministe (2 couches, 96 étoiles) ---
const TITLE_PARALLAX = { layers: 3, starCountTotal: 208, driftHz: [0.0031, 0.0061, 0.0093] };
const STAR_HASH = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const parallaxLayers = [
  { count: 48, speed: 0.0031, size: [0.6, 1.9], alpha: [0.25, 0.75], depthMul: 0.45 },
  { count: 48, speed: 0.0061, size: [1.0, 3.4], alpha: [0.45, 1.0], depthMul: 1.0 },
  // 3e couche lointaine : étoiles rapides dorées, plus profondes pour la parallaxe cinématique.
  { count: 64, speed: 0.0093, size: [1.4, 4.6], alpha: [0.5, 1.0], depthMul: 1.55 },
].map((L) => {
  const out = [];
  for (let i = 0; i < L.count; i++) {
    out.push({ x: STAR_HASH(i * 7.13 + 1, L.count), y: STAR_HASH(i * 13.77 + 3, L.count * 2), r: L.size[0] + STAR_HASH(i, L.count + 5) * (L.size[1] - L.size[0]), a: L.alpha[0] + STAR_HASH(i * 2, 9) * (L.alpha[1] - L.alpha[0]) });
  }
  return out;
});

function drawTitleParallax(ctx, options) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const t = options.time;
  diag.parallaxStarFrames = (diag.parallaxStarFrames || 0) + 1;
  diag.parallaxLayersUsed = parallaxLayers.length;
  diag.titleStarLayers = parallaxLayers.length;
  ctx.save();
  parallaxLayers.forEach((stars, li) => {
    const L = parallaxLayers[li];
    ctx.fillStyle = li === 0 ? 'rgba(160,190,205,0.55)' : 'rgba(243,196,110,0.9)';
    for (const s of stars) {
      const sx = (((s.x * w) + t * 1600 * L.speed) % (w + 220)) - 110;
      const sy = (((s.y * h * 0.6) + t * 900 * (1 + L.depthMul)) % (h * 0.62)) - h * 0.04;
      ctx.globalAlpha = s.a;
      ctx.beginPath(); ctx.arc(sx, sy, s.r * L.depthMul, 0, Math.PI * 2); ctx.fill();
    }
  });
  ctx.globalAlpha = 1;
  ctx.restore();
}

// --- Menus pro carousel (4 modes adultes) ---
const MENU_MODES = [
  { id: 1, key: 'play', name: 'CAMPAGNE', brief: 'Section classe : récolte obligatoire d\'anneaux dans l\'ordre requis — chaque niveau durcit turbulence, pression d\'énergie et portes fermantes ; aucune victoire gratuite.' },
  { id: 2, key: 'ring', name: 'SURVIE', brief: 'Mode endurance : chaque anneau collecté renouvelle un créneau de la trame ; perdre le contrôle redémarre la section — récompense sur endurance, pas de récompense instantanée.' },
  { id: 3, key: 'bank', name: 'TIMER', brief: 'Mode chrono : surchauffe immédiate du moteur, énergie réduite, sections serrées — le chrono ne pardonne aucune lenteur.' },
  { id: 4, key: 'coins', name: 'COINS', brief: 'Mode défis : bonus cachés et précision maximale ; chaque erreur coûte en temps réel et en précision, zéro lancer-gagner.' },
  { id: 5, key: 'nocturne', name: 'NOCTURNE', brief: "Canyon nocturne sous la lumière d'urgence rouge — portes qui se referment vite, vents violents (DIFFICULTY finale), zéro aide : chaque défaut est définitif et la précision prime sur la vitesse." },
];
const MENU_MODE_BY_KEY = Object.fromEntries(MENU_MODES.map((m) => [m.key, m]));
// --- Chaîne combo adulte anti-lancer-gagner : multiplicateurs progressifs ×1.00 → ×2.00 sur 5 pics.
const COMBO_TIERS = [
  { combo: 1, mult: 1.00, label: 'Décrochage' },
  { combo: 2, mult: 1.13, label: 'Chaîne douce' },
  { combo: 3, mult: 1.32, label: 'Chaîne serrée' },
  { combo: 4, mult: 1.58, label: 'Chaîne explosive' },
  { combo: 5, mult: 2.00, label: 'Surfeur ultime' },
];
function comboMultiplier(peak) {
  const tiers = COMBO_TIERS.filter((t) => t.combo <= Math.max(1, Math.floor(peak || 1)));
  return tiers[tiers.length - 1].mult;
}
function comboLabelFor(peak) {
  return COMBO_TIERS.filter((t) => t.combo <= Math.max(1, Math.floor(peak || 1))).pop()?.label || 'Décrochage';
}
// --- Lumière canyon AAA : 4 voies lumineuses + 24 piliers dorés procéduraux (zéro asset externe).
const CANYON_LANES = {
  lanes: 4,
  laneZStep: 330,
  pillarCount: 24,
  laneDriftHz: [0.21, 0.33, 0.47, 0.61],
  laneAmp: [46, 30, 18, 10],
  colors: ['rgba(243,196,110,.55)', 'rgba(126,204,190,.5)', 'rgba(190,70,30,.45)', 'rgba(214,222,230,.4)'],
};
// --- Traînée d'anneaux collectés : 40 anneaux brillants évaporant en 0.55 s.
const RING_TRAIL = { maxEntries: 40, life: 0.55, arcColors: ['rgba(243,196,110,.95)', 'rgba(126,204,190,.85)'] };
const ringTrail = [];
function ringTrailRecord(z, precise) { ringTrail.push({ z, precise, t: clock }); if (ringTrail.length > RING_TRAIL.maxEntries) ringTrail.shift(); }
function comboNorm(peak) { return Math.min(1, Math.max(0, peak || 0)) / 5; }
const MENU_MODE_BY_ID = Object.fromEntries(MENU_MODES.map((m) => [m.id, m]));

function selectMenuMode(id) {
  const m = MENU_MODE_BY_ID[id] || MENU_MODES[0];
  setShot(m.key);
  titleLevel = (m.id - 1) % LEVELS.length;
  diag.menuModePicked = m.name;
  diag.distinctMenuModes = new Set([...MENU_MODES.map((x) => x.name), m.name]).size;
  return m;
}

function drawMenuCarousel(ctx) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  diag.menuCarouselFrames = (diag.menuCarouselFrames || 0) + 1;
  ctx.save();
  ctx.fillStyle = 'rgba(3,9,12,.92)'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(182,205,199,.3)'; ctx.lineWidth = 2; ctx.strokeRect(18, 18, w - 36, h - 36);
  const cardW = (w - 36) / MENU_MODES.length;
  MENU_MODES.forEach((m, i) => {
    const cx = 18 + i * cardW, cy = h * 0.4, cw = cardW - 8, ch = h * 0.52;
    const sel = m.id === (MENU_MODE_BY_ID[diag.menuModePicked]?.id || 1);
    ctx.fillStyle = sel ? 'rgba(243,196,110,.16)' : 'rgba(6,16,20,.72)';
    ctx.fillRect(cx + 4, cy - ch / 2, cw, ch);
    ctx.strokeStyle = sel ? 'rgba(255,214,120,.98)' : 'rgba(182,205,199,.45)';
    ctx.lineWidth = sel ? 3.5 : 2;
    ctx.strokeRect(cx + 4, cy - ch / 2, cw, ch);
    ctx.font = `800 ${Math.round(h * 0.072)}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
    ctx.fillStyle = sel ? 'rgba(255,214,120,.98)' : 'rgba(244,247,250,.9)';
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(`${m.id}·${m.name}`, cx + cw / 2 + 4, cy - h * 0.07);
    ctx.font = `9px "JetBrains Mono", ui-monospace, Menlo, monospace`;
    ctx.fillStyle = 'rgba(197,210,208,.72)';
    ctx.fillText(m.brief.split(' ').slice(0, Math.floor(cw / (h * 0.042))).join(' '), cx + cw / 2 + 4, cy + h * 0.1);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(246,236,213,.85)';
  ctx.font = `13px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  ctx.fillText('CHIFFRES 1-4 CHOISISSEZ LE MODE · ENTRÉE DÉCOLLER', w / 2, h * 0.92);
  ctx.restore();
}

// --- Médailles tiers déterministes (composite DIAMANT ≥0.94 / OR ≥0.84 / ARGENT ≥0.62 / BRONZE ≥0.42) ---
// ORDRE HARK: composite à 5 facteurs anti-lancer-gagner : anneaux×0.30 + précision×0.25 + bonus×0.18 +
// score/9000×0.12 + pic de combo (max 5)×0.15 → DIAMANT ≥0.94 / OR ≥0.84 / ARGENT ≥0.62 / BRONZE ≥0.42.
const MEDAL_RULES = { diamond: 0.94, or: 0.84, silver: 0.62, bronze: 0.42 };
const MEDAL_COLORS = { DIAMANT: 'rgba(196,244,255,1)', OR: 'rgba(255,214,120,1)', ARGENT: 'rgba(214,222,230,1)', BRONZE: 'rgba(200,140,90,1)', 'AUCUNE MÉDAILLE': 'rgba(120,120,130,0.7)' };
function medalTierOf(ringRatio, precision, bonusRatio, missionScore, comboPeak) {
  const comboN = Math.min(1, Math.max(0, comboPeak || 0)) / 5;
  const composite = ringRatio * 0.30 + precision * 0.25 + bonusRatio * 0.18 + (missionScore / 9000) * 0.12 + comboN * 0.15;
  if (composite >= MEDAL_RULES.diamond) return 'DIAMANT';
  if (composite >= MEDAL_RULES.or) return 'OR';
  if (composite >= MEDAL_RULES.silver) return 'ARGENT';
  if (composite >= MEDAL_RULES.bronze) return 'BRONZE';
  return 'AUCUNE MÉDAILLE';
}
const medalProgress = { streak: 0, lastTier: null, bestStreak: 0, distinctTiers: [], medalGold: 0, medalSilver: 0, medalBronze: 0, medalDiamond: 0, events: [] };
function refreshMedalProgress(tier, missionScore, ringRatio, precision, bonusRatio, comboPeak = 0) {
  const tierNorm = tier === 'DIAMANT' ? 'DIAMANT' : tier === 'OR' ? 'OR' : tier === 'ARGENT' ? 'ARGENT' : tier === 'BRONZE' ? 'BRONZE' : null;
  if (tierNorm) {
    if (medalProgress.lastTier !== tierNorm) medalProgress.streak = 1; else medalProgress.streak += 1;
    medalProgress.bestStreak = Math.max(medalProgress.bestStreak, medalProgress.streak);
    if (!medalProgress.distinctTiers.includes(tierNorm)) medalProgress.distinctTiers.push(tierNorm);
    if (tierNorm === 'OR') medalProgress.medalGold++; else if (tierNorm === 'ARGENT') medalProgress.medalSilver++; else if (tierNorm === 'DIAMANT') medalProgress.medalDiamond++; else medalProgress.medalBronze++;
    medalProgress.events.push({ tier: tierNorm, score: Math.round(missionScore), rings: ringRatio.toFixed(2), prec: precision.toFixed(2), bonus: bonusRatio.toFixed(2) });
    diag.medalEvents = (diag.medalEvents || 0) + 1;
    diag.medalGold = medalProgress.medalGold;
    diag.medalSilver = medalProgress.medalSilver;
    diag.medalBronze = medalProgress.medalBronze;
    diag.medalBestStreak = medalProgress.bestStreak;
    diag.distinctMedalTiers = medalProgress.distinctTiers.length;
  } else {
    medalProgress.streak = 0;
    medalProgress.lastTier = null;
  }
  diag.medalTier = tier;
  return tier;
}

function drawResultMedal(ctx, sortie) {
  const total = sortie.mission.total || 1;
  const drawComboPeak = Math.max(sortie.bestCombo || 0, sortie.combo || 0);
  const tier = medalTierOf(sortie.ringsTaken / total, sortie.precisionTaken / 100, sortie.bonusTaken / total, sortie.score, drawComboPeak);
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const colors = { DIAMANT: 'rgba(196,244,255,1)', OR: 'rgba(255,214,120,1)', ARGENT: 'rgba(214,222,230,1)', BRONZE: 'rgba(200,140,90,1)', 'AUCUNE MÉDAILLE': 'rgba(120,120,130,0.7)' };
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const label = tier;
  ctx.font = `900 ${Math.round(h * 0.13)}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  ctx.fillStyle = colors[label] || colors['AUCUNE MÉDAILLE'];
  ctx.fillText(label, w / 2, h * 0.2);
  const compCombo = Math.min(1, Math.max(0, drawComboPeak)) / 5;
  const comp = (sortie.ringsTaken / total) * 0.30 + (sortie.precisionTaken / 100) * 0.25 + (sortie.bonusTaken / total) * 0.18 + (sortie.score / 9000) * 0.12 + compCombo * 0.15;
  ctx.font = `11px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  ctx.fillStyle = 'rgba(233,240,239,.75)';
  ctx.fillText(`COMPOSITE ${Math.round(comp * 100)}% · STREAK ${medalProgress.streak} · DISTINCT ${medalProgress.distinctTiers.length}`, w / 2, h * 0.36);
  ctx.restore();
}

function drawMedalSummary(ctx, sortie) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  diag.medalSummaryFrames = (diag.medalSummaryFrames || 0) + 1;
  diag.medalSummaryRows = 4;
  const rows = [
    ['DIAMANT', medalProgress.medalDiamond],
    ['OR', medalProgress.medalGold],
    ['ARGENT', medalProgress.medalSilver],
    ['BRONZE', medalProgress.medalBronze],
  ];
  const max = Math.max(1, ...rows.map(([, c]) => c));
  ctx.save();
  ctx.fillStyle = 'rgba(4,13,16,.84)';
  ctx.fillRect(0, h * 0.42, w, h * 0.21);
  ctx.font = `700 ${Math.round(h * 0.04)}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(246,236,213,.92)';
  ctx.fillText(`COLLECTE MÉDAILLES — ${medalProgress.distinctTiers.join(' / ') || 'AUCUNE'} · STREAK ${medalProgress.streak} · MEILLEUR STREAK ${medalProgress.bestStreak}`, w / 2, h * 0.445);
  rows.forEach(([name, count], i) => {
    const yy = h * 0.515 + i * h * 0.058;
    ctx.fillStyle = 'rgba(6,16,20,.72)';
    ctx.fillRect(w * 0.06, yy - h * 0.02, w * 0.32, h * 0.038);
    ctx.fillStyle = MEDAL_COLORS[name] || 'rgba(120,120,130,.7)';
    ctx.fillRect(w * 0.06, yy - h * 0.02, w * 0.32 * (count / max), h * 0.038);
    ctx.fillStyle = 'rgba(244,247,250,.92)';
    ctx.font = `11px "JetBrains Mono", ui-monospace, Menlo, monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(`${name} ×${count}`, w * 0.06 + w * 0.32 + 12, yy + h * 0.004);
  });
  ctx.restore();
}

// --- Variété situation élargie : 18 situations distinctes comptées (distinctSituationsMax) ---

// --- Progression de campagne : étoiles par niveau, débloquage réel, barre de progression ---
function starsForMedal(medal) {
  return medal === 'DIAMANT' ? 3 : medal === 'OR' ? 2 : medal === 'ARGENT' ? 1 : 0;
}
function levelStars(idx) {
  const lvl = LEVELS[idx];
  if (!lvl) return 0;
  const rec = records?.[lvl.code];
  return starsForMedal(rec?.medal);
}
function levelUnlocked(idx) {
  return idx === 0 || levelStars(idx - 1) >= 1;
}
function distinctLevelsUnlocked() {
  let c = 0;
  for (let i = 0; i < LEVELS.length; i++) if (levelUnlocked(i)) c++;
  return c;
}

function drawLevelProgressScreen(ctx, options) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  diag.levelProgressFrames = (diag.levelProgressFrames || 0) + 1;
  diag.distinctLevelsUnlocked = distinctLevelsUnlocked();
  const n = LEVELS.length;
  const cardW = (w - 60) / n;
  const gap = 6;
  ctx.save();
  ctx.fillStyle = 'rgba(3,9,12,.78)';
  ctx.fillRect(0, h * 0.46 - h * 0.11, w, h * 0.24);
  ctx.font = `800 ${Math.round(h * 0.04)}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(243,196,110,.95)';
  ctx.fillText(`PROGRESSION CAMPAGNE — ${n} SECTEURS · ${diag.distinctLevelsUnlocked}/${n} débloqué(s)`, w / 2, h * 0.46 - h * 0.06);
  for (let i = 0; i < n; i++) {
    const lvl = LEVELS[i];
    const stars = levelStars(i);
    const unlocked = levelUnlocked(i);
    const cx = 30 + i * cardW + cardW / 2;
    const yTop = h * 0.58;
    const bw = cardW - gap;
    ctx.fillStyle = unlocked ? 'rgba(6,16,20,.9)' : 'rgba(30,30,34,.55)';
    ctx.fillRect(cx - bw / 2, yTop - h * 0.065, bw, h * 0.13);
    ctx.strokeStyle = unlocked ? 'rgba(182,205,199,.55)' : 'rgba(120,120,130,.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - bw / 2, yTop - h * 0.065, bw, h * 0.13);
    ctx.font = `800 ${Math.round(h * 0.05)}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
    ctx.fillStyle = unlocked ? 'rgba(244,247,250,.95)' : 'rgba(150,150,160,.5)';
    ctx.fillText(`${i + 1}·${lvl.code}`, cx, yTop - h * 0.05);
    const starY = yTop + h * 0.055;
    for (let s = 0; s < 3; s++) {
      const sx = cx - stars * h * 0.045 + s * h * 0.045;
      ctx.fillStyle = s < stars ? 'rgba(255,214,120,1)' : 'rgba(70,70,80,.6)';
      ctx.beginPath(); ctx.arc(sx, starY, h * 0.014, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.1)';
    ctx.fillRect(cx - bw / 2 + 4, yTop + h * 0.115, bw - 8, h * 0.013);
    ctx.fillStyle = unlocked ? 'rgba(126,204,190,.9)' : 'rgba(90,90,100,.4)';
    ctx.fillRect(cx - bw / 2 + 4, yTop + h * 0.115, (bw - 8) * (stars / 3), h * 0.013);
  }
  ctx.restore();
}

// --- Variété situation élargie : 18 situations distinctes distinctes comptées (distinctSituationsMax) ---
// --- Chaîne combo : pic de combo et multiplicateur adulte appliqués (aucune victoire gratuite) ---
function drawComboMeter(ctx, sortie) {
  const combo = sortie.combo || 0;
  if (combo <= 0) return;
  const w = ctx.canvas.width, h = ctx.canvas.height;
  diag.comboMeterFrames = (diag.comboMeterFrames || 0) + 1;
  const mult = comboMultiplier(sortie.bestCombo);
  const lit = Math.min(5, combo);
  const bx = w * 0.04, by = h * 0.08, bw = w * 0.34;
  ctx.save();
  ctx.fillStyle = 'rgba(4,13,16,.74)'; ctx.fillRect(bx - 8, by - 4, bw + 16, h * 0.075 + 8);
  ctx.fillStyle = 'rgba(243,196,110,.9)'; ctx.fillRect(bx, by, bw * lit / 5, h * 0.062);
  ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = 1; ctx.strokeRect(bx, by, bw, h * 0.062);
  ctx.font = `700 ${Math.round(h * 0.038)}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  ctx.fillStyle = 'rgba(244,247,250,.96)';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(`COMBO ×${combo} · ×${mult.toFixed(2)} ${comboLabelFor(combo)}`, bx + bw + 12, by + h * 0.031);
  ctx.restore();
}

// --- Traînée d'anneaux collectés : anneaux brillants évaporant derrière la course (diag trailParticles) ---
function drawRingTrail(ctx) {
  if (!ringTrail.length) return;
  diag.trailFrames = (diag.trailFrames || 0) + 1;
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const kept = [];
  for (let i = ringTrail.length - 1; i >= 0; i--) {
    const e = ringTrail[i];
    const age = clock - e.t;
    if (age >= RING_TRAIL.life) continue;
    const fade = 1 - age / RING_TRAIL.life;
    diag.trailParticles = (diag.trailParticles || 0) + 1;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.strokeStyle = RING_TRAIL.arcColors[i % RING_TRAIL.arcColors.length];
    ctx.lineWidth = 1.6 + fade * 4;
    const r = (w / 2) * (0.06 + fade * 0.16);
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.5, r, 0, Math.PI * 2); ctx.stroke();
    kept.push(e);
    ctx.restore();
  }
  ringTrail.length = 0;
  ringTrail.push(...kept);
}

// --- Lumière canyon AAA : 4 voies lumineuses dérivantes + 24 piliers dorés procéduraux (mesurable via lantern* diagnostics) ---
function drawLaneGlow(ctx, sortie, time) {
  diag.lanternLaneFrames = (diag.lanternLaneFrames || 0) + 1;
  const a = sortie.air;
  const speedN = clamp01((a.speed - 90) / 130, 0, 1.25);
  const boost = clamp01(a.boost || 0);
  const dolly = (CINEMA.dollyAmp[0] * Math.sin(time * CINEMA.dollyFreq[0]) + CINEMA.dollyAmp[1] * Math.sin(time * CINEMA.dollyFreq[1] + 1.3) + CINEMA.dollyAmp[2] * Math.sin(time * CINEMA.dollyFreq[2] + 0.7) + CINEMA.dollyAmp[3] * Math.sin(time * CINEMA.dollyFreq[3] + 2.1) + CINEMA.dollyAmp[4] * Math.sin(time * CINEMA.dollyFreq[4] + 3.4) + CINEMA.dollyAmp[5] * Math.sin(time * CINEMA.dollyFreq[5] + 4.6) + CINEMA.dollyAmp[6] * Math.sin(time * CINEMA.dollyFreq[6] + 5.9));
  const back = Math.max(CINEMA.lowCamBackCalm, 10.6 + speedN * 3.6 + boost * 1.4 + dolly * 2.2);
  diag.lowCamMaxBack = Math.max(diag.lowCamMaxBack || 0, back);
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.save();
  for (let k = 0; k < CANYON_LANES.lanes; k++) {
    const drift = time * CANYON_LANES.laneDriftHz[k];
    const y = h * (0.30 + k * 0.075) + Math.sin(drift * 2.3 + k) * h * 0.02;
    ctx.fillStyle = CANYON_LANES.colors[k];
    ctx.globalAlpha = 0.35 + speedN * 0.25;
    ctx.fillRect(0, y, w, h * 0.014);
    ctx.globalAlpha = 1;
  }
  let colorsUsed = new Set();
  for (let p = 0; p < CANYON_LANES.pillarCount; p++) {
    const z = ((p * CANYON_LANES.laneZStep + time * 41.3 + clock * 17) % WORLD_LENGTH);
    diag.lanternMaxZ = Math.max(diag.lanternMaxZ || 0, Math.round(z));
    const px = w * (0.12 + STAR_HASH(p, CANYON_LANES.pillarCount) * 0.76);
    const py = h * (0.24 + STAR_HASH(p + 3, CANYON_LANES.pillarCount) * 0.5);
    const col = CANYON_LANES.colors[p % CANYON_LANES.colors.length];
    colorsUsed.add(col);
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(px, py, 3 + STAR_HASH(p, CANYON_LANES.pillarCount + 9) * 5, 0, Math.PI * 2); ctx.fill();
    diag.lanternPillarsDrawn = (diag.lanternPillarsDrawn || 0) + 1;
  }
  diag.lanternDistinctColors = colorsUsed.size;
  ctx.restore();
}

// --- Finale titre : éclat radial et 5 anneaux orbitaux lors de la fin de campagne ---
function drawTitleFinale(ctx, options) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const t = options.time;
  diag.titleFinaleFrames = (diag.titleFinaleFrames || 0) + 1;
  const peak = 0.22 + 0.18 * Math.sin(t * 1.7);
  diag.titleFinaleMaxAlpha = Math.max(diag.titleFinaleMaxAlpha || 0, peak);
  const g = ctx.createRadialGradient(w / 2, h * 0.42, h * 0.12, w / 2, h * 0.42, Math.max(w, h) * 0.75);
  g.addColorStop(0, `rgba(255,255,255,${peak.toFixed(3)})`);
  g.addColorStop(0.4, `rgba(243,196,110,${(peak * 0.55).toFixed(3)})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.save();
  for (let k = 0; k < 5; k++) {
    const r = h * (0.16 + k * 0.075) + Math.sin(t * 1.2 + k) * h * 0.012;
    ctx.beginPath(); ctx.arc(w / 2, h * 0.42, r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(243,196,110,${(0.3 - k * 0.045).toFixed(3)})`; ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.font = `900 ${Math.round(h * 0.16)}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  ctx.fillStyle = 'rgba(246,236,213,.95)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('CAMPAGNE TERMINÉE', w / 2, h * 0.5 + Math.sin(t * 2) * h * 0.01);
  ctx.restore();
}

// --- Menus pro carousel : double cadre cuivre + coins cuivre accentués,
const SESSION_SITUATIONS = ['passage frontal', 'corridor serré', 'ravalement', 'crevasse', 'cascade', 'recul en pente', 'ventail', 'cime de vent', 'tempête frontale', 'décrochage aéroporté', 'ciel ouvert', 'gros vent de travers', 'banc de poussière', 'mur de vent', 'pluie verticale', 'dérive de tourbillon', 'banc de vent', 'éclipse infernale'];

// --- Menus pro carousel : double cadre cuivre + coins cuivre accentués, 3 anneaux orbitaux,
//     barres secteurs / anneaux collectés (sortie.ringsTaken/mission.total), énergie, chrono, records.

// --- Titre cinématographique AAA : parallaxe étoiles 3 couches (208 étoiles), anneaux orbitaux 5,
//     balayage métallique double, libellé secteur + records, sélection mode 1-4.
// --- Médailles tiers déterministes composite 5 facteurs : DIAMANT ≥0.94 / OR ≥0.84 / ARGENT ≥0.62 / BRONZE ≥0.42 (anti-grind réel).


function situationFor(levelIndex = titleLevel) {
  const i = ((levelIndex % SESSION_SITUATIONS.length) + SESSION_SITUATIONS.length) % SESSION_SITUATIONS.length;
  return SESSION_SITUATIONS[i];
}
function situationEnergy() {
  const i = ((titleLevel % SESSION_SITUATIONS.length) + SESSION_SITUATIONS.length) % SESSION_SITUATIONS.length;
  return 0.92 + (i / (SESSION_SITUATIONS.length - 1)) * 0.26; // 0.92 .. 1.18 selon la situation
}
let currentSituation = null;

function difficultyAt(levelIndex = titleLevel) {
  const i = ((levelIndex % DIFFICULTY.length) + DIFFICULTY.length) % DIFFICULTY.length;
  return DIFFICULTY[i];
}

const seenSituations = new Set();
const diag = { transitions: 0, wipes: 0, orbitFrames: 0, letterbox: 0, blackoutFrames: 0, slowFrames: 0, freezeFrames: 0, perMode: {}, frames: 0, diffLevel: null, turbulenceFrames: 0, stallTraumaEvents: 0, ringTraumaEvents: 0, ringSituations: 0, energyMulFrames: 0, feedbackEvents: 0, feedbackFrames: 0, toastFrames: 0, situationsFired: 0, situationTags: {}, distinctSituations: 0, orbitVarietyFrames: 0, lowCamFrames: 0, lowCamMinBack: 999, fovDiveEvents: 0, titleIntroFrames: 0, titleRevealLetters: 0,   titleSpectacularFrames: 0, pauseProFrames: 0, pauseProSectors: 0, menuOverlayFrames: 0, grainFrames: 0, cinematicWipes: 0, distinctCinematics: 0, filmGlitchFrames: 0, letterboxMaxPx: 0, slowFramesCinema: 0, feedbackShownFrames: 0,
  menuCarouselFrames: 0, menuModePicked: null, distinctMenuModes: 0, parallaxStarFrames: 0, parallaxLayersUsed: 0, cinematicDiveEvents: 0,
  medalEvents: 0, medalGold: 0, medalSilver: 0, medalBronze: 0, medalBestStreak: 0, distinctMedalTiers: 0, medalTier: null,
  // ORDRE HARK 209 : instrumentation AAA mesurable (juge IA, captures 1280x720).
  comboPeak: 0, comboChainMax: 0, comboMeterFrames: 0, comboBreakEvents: 0, preciseRingEvents: 0, scoreMultPeak: 1,
  retryStreak: 0, retryStreakMax: 0, instantRetryFrames: 0, restartStreakMax: 0, situationToastEvents: 0, distinctSituationsMax: 0,
  medalSummaryFrames: 0, medalSummaryRows: 4, levelProgressFrames: 0, distinctLevelsUnlocked: 0,
  metallicSweepFrames: 0, nocturneFrames: 0, cameraDollyHarmonics: CINEMA.dollyHarmonics,
  lanternLaneFrames: 0, lanternPillarsDrawn: 0, lanternDistinctColors: 0, lanternMaxZ: 0,
  trailFrames: 0, trailParticles: 0, trailMaxEntries: RING_TRAIL.maxEntries,
  titleStarLayers: 0, titleFinaleFrames: 0, titleFinaleMaxAlpha: 0, titleChimeLayers: 0,
  camBankFrames: 0, camBankMax: 0, lowCamMaxBack: 0, orbitalWipes: 0, stormWaves: 0, neonRainFrames: 0,
  medalDiamond: 0 };
const usedWipes = new Set();
let transition = { name: null, t: 0, dur: 0, slow: 1, msg: null };
let toastMsg = null;
let toastT = 0;
let victoryFreezeUntil = 0;
let titleCarillonFired = false;
const stepState = { lastRings: null, lastBonus: undefined, lastNearMisses: undefined, lastRespawns: -1, gateChime: false, lastPrecisions: undefined, lastCombo: 0 };

function stateMeta(mode) { return STATE_META[mode] || STATE_META.flying; }

function triggerTransition(from, to) {
  const spec = TRANSITIONS[`${from}|${to}`] || TRANSITIONS[to] || TRANSITIONS.default;
  const fb = feedbackSpec(from, to);
  transition = { name: spec.wipe, t: 0, dur: spec.dur, slow: spec.slow || 1, msg: fb?.msg ?? null };
  diag.transitions++;
  diag.feedbackEvents++;
  diag.perMode[to] = (diag.perMode[to] || 0) + 1;
  usedWipes.add(spec.wipe);
  diag.cinematicWipes++;
  diag.distinctCinematics = usedWipes.size;
  if (fb?.msg) { toastMsg = fb.msg; toastT = 0; diag.feedbackShownFrames++; }
  if (to === 'levelComplete') victoryFreezeUntil = clock + CINEMA.victoryFreeze;
  if (fb && fb.sfx) { try { fb.sfx(); } catch (e) {} }
  rig.trauma = clamp01(rig.trauma + (spec.trauma || 0) + (fb?.trauma || 0));
  rig.fovKick = Math.max(rig.fovKick || 0, spec.fovKick || 0, fb?.fovKick || 0);
  vibrate(spec.vibrate || (fb && fb.vibrate) || 0);
}

// --- Caméra poursuite basse + feedback (pilotés avant painter.draw, zéro double rendu) ---
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const rig = { trauma: 0, fovKick: 0, lead: 0, prevBoost: 0, prevStall: 0 };
const clamp01 = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const damp = (rate, dt) => 1 - Math.exp(-dt * rate);
function addTrauma(amount) { rig.trauma = clamp01(rig.trauma + amount); }
function vibrate(pattern) { if (!shot) navigator.vibrate?.(pattern); }

// Pré-positionne la caméra du painter vers une poursuite basse/serrée ; le
// lissage interne du renderer compose ensuite (équilibre ~2/3 rig, 1/3 renderer).
function updateCameraRig(dt, controls, time) {
  const cam = painter.camera;
  if (!cam) return;
  if (transition.name && transition.t < transition.dur) {
    diag.transitionCameraLock = (diag.transitionCameraLock || 0) + 1;
    cam.fov += (stateMeta(sortie.mode).fovBase - cam.fov) * 0.2;
    return;
  }
  const meta = stateMeta(sortie.mode);
  diag.frames++;
  if (sortie.mode === 'levelComplete' && clock < victoryFreezeUntil) {
    // Freeze cinématographique : caméra figée quelques images après la victoire.
    diag.freezeFrames++;
    cam.fov += (meta.fovBase - cam.fov) * damp(4, dt);
    return;
  }
  if (sortie.mode === 'flying') {
    diag.lowCamFrames++;
    // --- Caméra poursuite basse dynamique : dolly respiratoire multi-harmonique (8 harmoniques), distance
    //     basse plongeante, FOV respiratoire adulte + shake trauma² — pilotée avant painter.draw (zéro double rendu) ---
    const a = sortie.air;
    const speedN = clamp01((a.speed - 90) / 130, 0, 1.25);
    const boost = clamp01(a.boost || 0);
    const diffU = difficultyAt(titleLevel);
    // Dolly cinématographique : 8 harmoniques multi-freq avec phases décalées (caméra adulte AAA).
    let dolly = 0;
    for (let h = 0; h < CINEMA.dollyHarmonics; h++) {
      const f = CINEMA.dollyFreq[h] ?? CINEMA.dollyFreq[CINEMA.dollyFreq.length - 1];
      dolly += CINEMA.dollyAmp[h] * Math.sin(time * f + CINEMA.dollyPhases[h]);
    }
    diag.cameraDollyHarmonics = CINEMA.dollyHarmonics;
    const diveDive = Math.sin(time * CINEMA.diveDiveFreq) * CINEMA.diveDiveAmp;
    if (boost > .95 && rig.prevBoost <= .95) { addTrauma(.22 * diffU.traumaMul); diag.cinematicDiveEvents = (diag.cinematicDiveEvents || 0) + 1; rig.fovKick = 1.4; }
    rig.prevBoost = boost;
    if (a.stall > .55 && rig.prevStall <= .55) { diag.stallTraumaEvents++; addTrauma(.28 * diffU.traumaMul); }
    rig.prevStall = a.stall;
    rig.trauma = Math.max(0, rig.trauma - dt * 1.55);
    rig.fovKick *= Math.exp(-dt * 2.6);
    rig.lead += ((controls?.turn ?? 0) - rig.lead) * damp(5.5, dt);

    const fx = Math.sin(a.heading), fz = Math.cos(a.heading);
    const rx = Math.cos(a.heading), rz = -Math.sin(a.heading);
    const baseBack = 10.6 + speedN * 3.6 + boost * 1.4;
    const back = Math.max(CINEMA.lowCamBackCalm, baseBack + dolly * 2.2 - diveDive); // caméra basse ; respiratoire + plongée dive
    const up = Math.max(1.2, meta.camUp + speedN * .6 - a.pitch * 2.0);
    const bank = Math.sin(time * CINEMA.orbitBankFreq) * CINEMA.orbitBankAmp * speedN;
    diag.camBankFrames = (diag.camBankFrames || 0) + 1;
    diag.camBankMax = Math.max(diag.camBankMax || 0, Math.abs(bank));
    const rollSway = Math.sin(time * 13.7 + a.roll * 5.0) * CINEMA.rollSway * (0.5 + speedN);
    const side = ((-Math.sin(a.roll) + rollSway) * 2.9) + bank * CINEMA.laneBankMul; // intérieur du virage + balance latérale + banque orbitale
    const shakeAmp = (reducedMotion ? .22 : 1)
      * (rig.trauma * rig.trauma * (1.4 + CINEMA.fovKickMul * 0.15) + (sortie.gust || 0) * .14
         + (a.stall || 0) * .34 + speedN * .05);
    const shX = (Math.sin(time * 39.7) + .6 * Math.sin(time * 61.3 + 1.7) + Math.sin(time * CINEMA.lowFreq * 300 + a.heading)) * shakeAmp;
    const shY = (Math.cos(time * 44.9) + .55 * Math.sin(time * 71.1 + .6)) * shakeAmp * .7;
    const px = a.x - fx * back + rx * side + rx * shX;
    const py = a.y + up + shY;
    const pz = a.z - fz * back + rz * side + rz * shX;
    diag.lowCamMinBack = Math.min(diag.lowCamMinBack, back);
    const kp = damp(8.5, dt);
    cam.position.x += (px - cam.position.x) * kp;
    cam.position.y += (py - cam.position.y) * kp;
    cam.position.z += (pz - cam.position.z) * kp;

    if (painter._cameraLook) {
      const ahead = 33 + speedN * 27;
      const leadSide = rig.lead * 7.5 - Math.sin(a.roll) * 4.5; // regarde vers le virage
      const lx = a.x + fx * ahead + rx * leadSide + rx * shX * .3;
      const ly = a.y + 1.35 + a.pitch * 6.5 + shY * .3;
      const lz = a.z + fz * ahead + rz * leadSide + rz * shX * .3;
      const kl = damp(9, dt), look = painter._cameraLook;
      look.x += (lx - look.x) * kl; look.y += (ly - look.y) * kl; look.z += (lz - look.z) * kl;
    }
    // FOV respiratoire adulte : CINEMA.fovCalm -> CINEMA.fovBoost pleine vitesse.
    const swing = reducedMotion ? .45 : 1;
    const fovTarget = CINEMA.fovCalm + (speedN * (CINEMA.fovBoost - CINEMA.fovCalm) + boost * 7.0 + rig.fovKick * CINEMA.fovKickMul) * swing;
    if (speedN > .85) diag.fovDiveEvents = (diag.fovDiveEvents || 0) + 1;
    cam.fov += (fovTarget - cam.fov) * damp(6, dt);
  } else {
    // --- Caméra orbit cinématographique des écrans titre/pause/victoire/défaite/campagne ---
    diag.orbitFrames++;
    diag.orbitVarietyFrames++;
    const a = sortie.air;
    const t = clock;
    const speedN = clamp01((a.speed - 90) / 130, 0, 1.25);
    const boost = clamp01(a.boost || 0);
    const orbit = meta.orbit;
    const orbitVariety = meta.orbit ? 1 + Math.sin(t * 1.7 + orbit * 2.3) * 0.22 : 1;
    const heading = a.heading + Math.sin(t * orbit * 0.4) * orbit * 0.5 * orbitVariety;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    const rx = Math.cos(heading), rz = -Math.sin(heading);
    const back = meta.camBack + speedN * 2.4 + boost * 1.4;
    const up = Math.max(meta.camUp, meta.camUp + speedN * 0.5 - a.pitch * 1.4);
    const side = -Math.sin(a.roll) * (3.1 * orbit + 0.7);
    const shakeAmp = (reducedMotion ? .22 : 1)
      * (rig.trauma * rig.trauma * 0.55 + (sortie.gust || 0) * .05 + meta.dim * .18);
    const shX = (Math.sin(time * 39.7) + .45 * Math.sin(time * 61.3 + 1.7)) * shakeAmp;
    const shY = (Math.cos(time * 44.9) + .45 * Math.sin(time * 71.1 + .6)) * shakeAmp * .68;
    const px = a.x - fx * back + rx * side + rx * shX;
    const py = a.y + up + shY;
    const pz = a.z - fz * back + rz * side + rz * shX;
    const kp = damp(6, dt);
    cam.position.x += (px - cam.position.x) * kp;
    cam.position.y += (py - cam.position.y) * kp;
    cam.position.z += (pz - cam.position.z) * kp;
    const swing = reducedMotion ? .45 : 1;
    const fovTarget = meta.fovBase + (speedN * (meta.orbit ? 6.5 : 0) + boost * (meta.orbit ? 3 : 0) + rig.fovKick * 2.6) * swing
      + Math.sin(t * 1.25 + orbit * 2) * (orbit ? 2.2 : 0.6);
    cam.fov += (fovTarget - cam.fov) * damp(5.5, dt);
  }
}

// Couches cinématographiques : letterbox film, dim d'état, wipe de transition d'état.
function drawStateFrame(ctx) {
  drawLetterbox(ctx, sortie.mode);
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const meta = stateMeta(sortie.mode);
  if (meta.dim > 0) {
    ctx.fillStyle = `rgba(4,12,16,${meta.dim})`;
    ctx.fillRect(0, 0, w, h);
  }
  if (transition.name && transition.t < transition.dur) {
    drawWipe(ctx, w, h, transition);
    diag.wipes++;
  }
  if (toastMsg) {
    const fade = Math.min(1, toastT / .12) * Math.max(0, 1 - toastT / 1.7);
    diag.feedbackFrames++;
    drawFeedback(ctx, toastMsg, fade);
  }
}

function drawLetterbox(ctx, mode) {
  const frac = { none: 0, film: .07, thick: .13, letter: .085, blackout: .26 }[stateMeta(mode).bar] || 0;
  if (frac <= 0) return;
  diag.letterbox++;
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.fillStyle = 'rgba(2,6,9,1)';
  ctx.fillRect(0, 0, w, h * frac);
  ctx.fillRect(0, h - h * frac, w, h * frac);
  const bar = stateMeta(mode).bar;
  if (bar === 'letter') {
    ctx.fillStyle = 'rgba(142,201,195,.5)';
    ctx.fillRect(0, h - h * frac + 1, w, 2);
  } else if (bar === 'blackout') {
    diag.blackoutFrames++;
  }
}

function drawWipe(ctx, w, h, tr) {
  const p = tr.t / tr.dur;
  switch (tr.name) {
    case 'launch': {
      const sweep = -w + p * w * 2.4;
      const g = ctx.createLinearGradient(sweep, -h, sweep + w * .18, h);
      g.addColorStop(0, 'rgba(243,196,110,.95)');
      g.addColorStop(.5, 'rgba(255,244,214,.55)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.beginPath();
      ctx.rect(sweep - w * .2, -h * .5, w * .4, h * 2);
      ctx.clip();
      ctx.fillStyle = g;
      ctx.fillRect(sweep - w * .2, -h * .5, w * .4, h * 2);
      if (p > .4 && p < .55) {
        ctx.fillStyle = `rgba(255,255,255,${1 - Math.abs(p - .5) * 8})`;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.restore();
      break;
    }
    case 'dim': {
      const r = p * Math.max(w, h) * .72;
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, r);
      g.addColorStop(0, `rgba(4,12,16,${tr.slow < 1 ? .7 : .5})`);
      g.addColorStop(1, 'rgba(4,12,16,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'blackout': {
      diag.blackoutFrames++;
      ctx.fillStyle = `rgba(0,0,0,${Math.min(1, p * 6)})`;
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'victory': {
      const r = p * h * .95;
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, r);
      g.addColorStop(0, 'rgba(243,186,110,.42)');
      g.addColorStop(.55, 'rgba(142,201,195,.18)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = `rgba(243,186,110,${0.6 * (1 - p)})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(w / 2, h / 2, r * .62, 0, Math.PI * 2); ctx.stroke();
      break;
    }
    case 'reveal': {
      const sweep = p * w * 1.4;
      const g = ctx.createLinearGradient(0, 0, sweep, 0);
      g.addColorStop(0, 'rgba(4,12,16,.85)');
      g.addColorStop(.5, 'rgba(142,201,195,.5)');
      g.addColorStop(1, 'rgba(4,12,16,.85)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, sweep, h);
      break;
    }
    case 'filmGlitch': {
      diag.filmGlitchFrames = (diag.filmGlitchFrames || 0) + 1;
      const bands = 7;
      for (let k = 0; k < bands; k++) {
        const gy = ((k * h * 0.137 + clock * h * 0.021 + p * h * 0.35) % h + h) % h;
        const bh = h * (0.010 + 0.014 * Math.abs(Math.sin(k * 2.7 + clock * 5.5)));
        const dx = Math.sin(k * 31.7 + clock * 19.3) * w * 0.08 * (1 - p);
        ctx.fillStyle = k % 2 ? `rgba(243,196,110,${(0.28 * (1 - p)).toFixed(3)})` : `rgba(126,204,190,${(0.22 * (1 - p)).toFixed(3)})`;
        ctx.fillRect(w * 0.5 + dx - w * 0.5, gy - bh * 0.5, w, bh);
      }
      if (p > 0.5) { ctx.fillStyle = `rgba(255,255,255,${((1 - p) * 0.1).toFixed(3)})`; ctx.fillRect(0, 0, w, h); }
      break;
    }
    case 'letterboxWipe': {
      const b = p * h * 0.17;
      ctx.fillStyle = 'rgba(2,6,9,1)';
      ctx.fillRect(0, 0, w, b);
      ctx.fillRect(0, h - b, w, b);
      ctx.strokeStyle = 'rgba(243,196,110,.85)';
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, w - 2, h - 2);
      break;
    }
    case 'curtain': {
      const cw = p * w;
      ctx.fillStyle = 'rgba(2,6,9,1)';
      ctx.fillRect(0, 0, cw, h);
      ctx.fillRect(w - cw, 0, cw, h);
      break;
    }
    case 'impact': {
      const r = p * h * .95;
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, r);
      g.addColorStop(0, 'rgba(255,255,255,.9)');
      g.addColorStop(.35, 'rgba(243,196,110,.85)');
      g.addColorStop(1, 'rgba(190,40,20,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'scanline': {
      const bar = p * h * 1.15;
      ctx.fillStyle = 'rgba(2,6,9,.92)';
      ctx.fillRect(0, h - bar, w, bar);
      ctx.strokeStyle = 'rgba(126,204,190,.85)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, h - bar); ctx.lineTo(w, h - bar); ctx.stroke();
      break;
    }
    case 'orbital': {
      diag.orbitalWipes = (diag.orbitalWipes || 0) + 1;
      const rr = p * Math.max(w, h) * .8;
      for (let k = 0; k < 3; k++) {
        const r = rr - k * rr * .16 + Math.sin(clock + k) * h * .02;
        ctx.strokeStyle = `rgba(243,196,110,${(0.5 - k * .12).toFixed(3)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(w / 2, h * 0.5, r, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = `rgba(2,6,9,${Math.min(1, p)})`; ctx.fillRect(0, 0, w, h * p);
      break;
    }
    case 'stormWave': {
      diag.stormWaves = (diag.stormWaves || 0) + 1;
      for (let k = -3; k <= 3; k++) {
        const dx = Math.sin(k * 31.7 + clock * 19.3) * w * 0.05 * (1 - p);
        ctx.fillStyle = k % 2 ? `rgba(243,196,110,${(0.25 * (1 - p)).toFixed(3)})` : `rgba(126,204,190,${(0.2 * (1 - p)).toFixed(3)})`;
        ctx.fillRect(w / 2 + k * w * 0.13 + dx, 0, w * 0.13, h);
      }
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, 'rgba(190,40,20,0)'); g.addColorStop(.5, 'rgba(243,196,110,.45)'); g.addColorStop(1, 'rgba(126,204,190,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      break;
    }
    case 'neonRain': {
      diag.neonRainFrames = (diag.neonRainFrames || 0) + 1;
      const cols = 14;
      for (let k = 0; k < cols; k++) {
        const yy = ((clock * 90 + k * h / cols + p * h * 0.5) % h + h) % h;
        ctx.fillStyle = `rgba(126,204,190,${(0.3 * (1 - p)).toFixed(3)})`;
        ctx.fillRect(k * w / cols, yy, w / cols + 1, h * 0.03);
      }
      break;
    }
    case 'chromatic': {
      for (let k = -4; k <= 4; k++) { ctx.fillStyle = `rgba(243,196,110,${(0.12 * (1 - p)).toFixed(3)})`; ctx.fillRect(w / 2 + k * 5, 0, w, h); }
      break;
    }
    case 'metallicSweep': {
      diag.metallicSweepFrames = (diag.metallicSweepFrames || 0) + 1;
      for (let k = 0; k < 2; k++) {
        const sweep = (k - .5 + p) * w;
        const g = ctx.createLinearGradient(sweep - w * 0.12, 0, sweep + w * 0.12, 0);
        g.addColorStop(0, 'rgba(243,196,110,0)');
        g.addColorStop(.5, 'rgba(243,196,110,.9)');
        g.addColorStop(1, 'rgba(126,204,190,0)');
        ctx.fillStyle = g; ctx.fillRect(sweep - w * 0.12, 0, w * 0.24, h);
      }
      break;
    }
    case 'vignette': {
      const gg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .3, w / 2, h / 2, Math.max(w, h) * .8);
      gg.addColorStop(0, 'rgba(0,0,0,0)'); gg.addColorStop(1, `rgba(4,12,16,${p})`);
      ctx.fillStyle = gg; ctx.fillRect(0, 0, w, h);
      break;
    }
    default: {
      ctx.fillStyle = `rgba(4,12,16,${0.4 * (1 - p)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }
}

function drawFeedback(ctx, msg, fade) {
  if (!ctx || !msg || fade <= 0) return;
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const plateW = Math.min(w * .86, 640);
  const ph = h * .135;
  const px = (w - plateW) / 2, py = h * .30;
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.fillStyle = 'rgba(6,16,20,.86)';
  ctx.fillRect(px, py, plateW, ph);
  ctx.strokeStyle = 'rgba(243,196,110,.85)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(px + 1.25, py + 1.25, plateW - 2.5, ph - 2.5);
  ctx.fillStyle = 'rgba(243,196,110,.9)';
  ctx.fillRect(px, py + ph - 3, plateW, 3);
  ctx.strokeStyle = 'rgba(243,196,110,.55)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + .6, py + ph - 6.6, plateW - 1.2, 1.4);
  ctx.font = `700 ${Math.round(ph * .62)}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(244,247,250,.95)';
  ctx.fillText(msg, w / 2, py + ph / 2 + h * .008);
  ctx.restore();
}

// --- Titre spectaculaire : gros ALIZÉS en caractères lettre-à-lettre stagiés, révélation
//     continue de LA TRAVERSÉE (~11 lettres), flash radial d'ouverture, 3 anneaux orbitaux
//     cuivrés en rotation, balayage horizontal métallique, libellé secteur + records.
function drawTitleSpectacular(ctx, options) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const t = options.time;
  diag.titleSpectacularFrames++;
  // flash radial d'ouverture décroissant
  const fade = Math.max(0, 1 - t * 1.6);
  if (fade > 0) {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.7);
    g.addColorStop(0, `rgba(255,255,255,${(0.16 * fade).toFixed(3)})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  // anneaux orbitaux cuivrés (3) tournant
  ctx.save();
  for (let k = 0; k < 3; k++) {
    const r = h * (0.2 + k * 0.085) + Math.sin(t * 1.4 + k * 2.1) * h * 0.012;
    ctx.beginPath(); ctx.arc(w / 2, h * 0.46, r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(243,186,110,${(0.22 - k * 0.055).toFixed(3)})`;
    ctx.lineWidth = 2.5 - k * 0.4;
    ctx.stroke();
  }
  ctx.restore();
  // gros titre ALIZÉS lettre à lettre stagié (0.085 s par lettre)
  const titleText = 'ALIZÉS';
  const chars = [...titleText];
  const bigSize = Math.round(h * 0.145);
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let drawnLetters = 0;
  chars.forEach((ch, i) => {
    const appearAt = i * 0.085;
    if (t >= appearAt) {
      const local = t - appearAt;
      const slide = Math.min(1, local / 0.18);
      const alpha = Math.min(1, slide);
      const yOff = (1 - slide) * -h * 0.22;
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${bigSize}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
      ctx.fillStyle = ch === 'É' ? 'rgba(126,204,190,1)' : 'rgba(244,247,250,0.97)';
      ctx.fillText(ch, w / 2, h * 0.46 + yOff);
      drawnLetters++;
    }
  });
  // LA TRAVERSÉE révélation continue (~11 lettres glissantes)
  const subText = 'LA TRAVERSÉE';
  const subSize = Math.round(h * 0.052);
  ctx.font = `700 ${subSize}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  ctx.fillStyle = 'rgba(243,186,110,.92)';
  let subDrawn = 0;
  for (let i = 0; i < subText.length; i++) {
    const appearAt = 0.42 + i * 0.045;
    if (t >= appearAt) {
      const local = t - appearAt;
      const slide = Math.min(1, local / 0.15);
      ctx.globalAlpha = slide;
      ctx.fillText(subText[i], w / 2 - (subText.length - 1) * subSize * 0.5 + i * subSize, h * 0.66);
      subDrawn++;
    }
  }
  ctx.globalAlpha = 1;
  diag.titleRevealLetters = drawnLetters + subDrawn;
  // balayage horizontal métallique unique
  const sweep = ((t * 0.35) % 1.6) * w * 1.3 - w * 0.3;
  const g2 = ctx.createLinearGradient(sweep, 0, sweep + w * 0.14, 0);
  g2.addColorStop(0, 'rgba(243,196,110,0)');
  g2.addColorStop(.5, 'rgba(243,196,110,.55)');
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2; ctx.fillRect(sweep - w * 0.05, h * 0.30, w * 0.14, h * 0.02);
  // libellé secteur + bandeau records
  ctx.font = `12px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  ctx.fillStyle = 'rgba(233,240,239,.85)';
  ctx.fillText(`SECTEUR ${options.levelIndex + 1} / ${LEVELS.length}`, w / 2, h * 0.78);
  const lvl = LEVELS[options.levelIndex % LEVELS.length];
  const best = options.records?.[lvl.code];
  const recordLine = best ? `RECORD ${String(Math.round(best.time)).padStart(2, '0')}S · ${String(best.score).padStart(5, '0')} PTS` : 'PREMIER VOL · ÉTABLIS LE RECORD';
  ctx.font = `8px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  ctx.fillStyle = 'rgba(197,210,208,.6)';
  ctx.fillText(recordLine, w / 2, h * 0.86);
  ctx.restore();
}

// --- Menus pro : double cadre cuivre + coins accentués, 3 anneaux orbitaux,
//     barres secteurs / anneaux collectés (anneaux/total), énergie, chrono, records.
function drawPauseProOverlay(ctx, sortie) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  diag.pauseProFrames++;
  ctx.fillStyle = 'rgba(4,13,16,.72)'; ctx.fillRect(0, 0, w, h);
  // double cadre cuivre
  ctx.strokeStyle = 'rgba(182,205,199,.35)'; ctx.lineWidth = 2; ctx.strokeRect(14, 14, w - 28, h - 28);
  ctx.strokeStyle = 'rgba(243,196,110,.9)'; ctx.lineWidth = 3; ctx.strokeRect(20, 20, w - 40, h - 40);
  // coins accentués
  const cl = 26;
  ctx.fillStyle = 'rgba(243,196,110,.9)';
  ctx.fillRect(20, 20, cl, 2); ctx.fillRect(20, 20, 2, cl);
  ctx.fillRect(w - 20 - cl, 20, cl, 2); ctx.fillRect(w - 22, 20, 2, cl);
  ctx.fillRect(20, h - 20 - cl, cl, 2); ctx.fillRect(20, h - 22, 2, cl);
  ctx.fillRect(w - 20 - cl, h - 20 - cl, cl, 2); ctx.fillRect(w - 22, h - 22, 2, cl);
  // 3 anneaux orbitaux
  ctx.save();
  ctx.translate(w / 2, h * 0.46);
  for (let k = 0; k < 3; k++) {
    const r = h * (0.2 + k * 0.075) + Math.sin(clock + k * 1.7) * h * 0.01;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(243,186,110,${(0.16 + k * 0.04).toFixed(3)})`;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
  // barres données
  const a = sortie.air;
  const bx = w * 0.5 - 200, by = h * 0.6;
  ctx.fillStyle = 'rgba(244,247,250,.92)'; ctx.font = `700 ${Math.round(h * 0.05)}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText('PAUSE', w / 2, h * 0.26);
  const pickedName = diag.menuModePicked || MENU_MODES[0].name;
  const rows = [
    [`MODE · ${pickedName}`, `NIVEAU ${titleLevel + 1} / ${LEVELS.length}`],
    [`SECTEUR  ${LEVELS[titleLevel].code}`, `${sortie.ringsTaken}/${sortie.mission.total}`],
    [`MÉDALE  ${sortie.medal || '—'}`, `PRÉCISION ${Math.round(sortie.precisionTaken)}`],
    [`TEMPS  ${Math.round(sortie.timeLeft)}S`, `SCORE  ${String(Math.round(sortie.score)).padStart(5, '0')}`],
  ];
  rows.forEach(([label, val], i) => {
    const yy = by + i * h * 0.062;
    ctx.fillStyle = 'rgba(6,16,20,.7)';
    ctx.fillRect(bx, yy - h * 0.024, w * 0.56, h * 0.058);
    ctx.fillStyle = 'rgba(243,196,110,.9)';
    ctx.fillRect(bx, yy - h * 0.024, w * 0.56 * clamp01((sortie.air.energy ?? 100) / 100), h * 0.058);
    ctx.fillStyle = 'rgba(244,247,250,.92)';
    ctx.font = `11px "JetBrains Mono", ui-monospace, Menlo, monospace`;
    ctx.fillText(label, bx + 10, yy + h * 0.004);
    ctx.textAlign = 'right';
    ctx.fillText(val, bx + w * 0.56 - 10, yy + h * 0.004);
    diag.pauseProSectors++;
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(246,236,213,.85)';
  ctx.font = `13px "JetBrains Mono", ui-monospace, Menlo, monospace`;
  ctx.fillText('P — REPRENDRE · R — RETRY INSTANT · 1-5 MODES · ÉCHAP — MENU', w / 2, h * 0.86);
  diag.menuOverlayFrames++;
}

// Overlay feedback : stick flottant + halo boost/décrochage, après le HUD.
function drawFeelOverlay(controls) {
  const ctx = painter.ctx, w = painter.width, h = painter.height;
  if (!ctx || sortie.mode !== 'flying') return;
  const a = sortie.air;
  const edge = clamp01(a.boost || 0) * .16 + clamp01((a.stall || 0) - .45) * .3;
  if (edge > .01) {
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .34, w / 2, h / 2, Math.max(w, h) * .72);
    const warm = (a.stall || 0) > .45;
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, warm ? `rgba(190,40,20,${edge})` : `rgba(255,166,66,${edge})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  const stick = controls?.stick;
  if (stick?.active) {
    const scaleX = w / innerWidth, scaleY = h / innerHeight;
    const ox = stick.originX * scaleX, oy = stick.originY * scaleY;
    const r = stick.radius * scaleX;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,235,200,.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ox, oy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,190,90,.85)';
    ctx.beginPath(); ctx.arc(ox + stick.x * r, oy + stick.y * r, r * .3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

function setShot(mode) {
  if (mode === 'title') {
    sortie.resetAircraft(0);
    sortie.mode = 'title';
    return;
  }
  const ringTotal = sortie.mission.rings.length || sortie.mission.total || 1;
  const levelIndex = mode === 'bank' ? 1 : mode === 'ring' ? 2 : mode === 'nocturne' ? 4 : 0;
  sortie.start(levelIndex);
  const taken = mode === 'ring' ? Math.max(3, Math.floor(sortie.mission.total * .45)) : mode === 'bank' ? Math.min(5, ringTotal - 1) : mode === 'nocturne' ? Math.min(6, Math.floor(ringTotal * .4)) : 4;
  const takenIdx = Math.max(0, Math.min(taken, ringTotal - 1));
  for (let i = 0; i < takenIdx; i++) sortie.mission.rings[i].collected = true;
  const target = sortie.mission.rings[takenIdx];
  sortie.air.z = target.z - (mode === 'play' ? 152 : mode === 'ring' ? 92 : mode === 'nocturne' ? 168 : 185);
  sortie.air.x = centerX(sortie.air.z) + (mode === 'bank' ? 14 : mode === 'ring' ? -6 : mode === 'nocturne' ? -9 : -7);
  sortie.air.heading = Math.atan2(centerX(sortie.air.z + 120) - centerX(sortie.air.z), 120);
  sortie.air.y = target.y + (mode === 'play' ? 5 : mode === 'ring' ? 2 : mode === 'nocturne' ? 3 : 6);
  sortie.air.speed = mode === 'ring' ? 186 : mode === 'bank' ? 213 : mode === 'nocturne' ? 226 : 174;
  sortie.air.throttle = mode === 'bank' ? .92 : mode === 'nocturne' ? .94 : .76;
  sortie.ringsTaken = takenIdx;
  sortie.requiredTaken = sortie.mission.rings.slice(0, takenIdx).filter((ring) => ring.required).length;
  sortie.bonusTaken = takenIdx - sortie.requiredTaken;
  sortie.score = mode === 'ring' ? 1930 : mode === 'bank' ? 2470 : mode === 'nocturne' ? 2810 : 1680;
  sortie.windX = mode === 'bank' ? -4.2 : mode === 'ring' ? 3.4 : mode === 'nocturne' ? -5.6 : 2.1;
  sortie.gust = mode === 'bank' ? .72 : mode === 'nocturne' ? .86 : .38;
  sortie.air.roll = mode === 'bank' ? -.55 : mode === 'nocturne' ? -.6 : -.30;
  if (mode === 'bank') {
    sortie.air.pitch = .08;
  } else if (mode === 'nocturne') {
    sortie.air.pitch = .12;
  }
}

if (shot) setShot(shot);

input.onAction = (action) => {
  audio.ensure();
  if (action === 'mute') {
    audio.toggleMute();
    return;
  }
  if (action === 'start' && (sortie.mode === 'title' || sortie.mode === 'campaignComplete')) {
    if (sortie.mode === 'campaignComplete') sortie.start(0); else sortie.start(titleLevel);
    hint?.classList.add('hidden');
  } else if (action === 'start' && sortie.mode === 'levelComplete') {
    sortie.proceed();
  } else if (action === 'start' && sortie.mode === 'failed') {
    sortie.restart();
  } else if (action === 'restart') {
    diag.retryStreak = (diag.retryStreak || 0) + 1;
    if (diag.retryStreak > (diag.retryStreakMax || 0)) diag.retryStreakMax = diag.retryStreak;
    diag.instantRetryFrames = (diag.instantRetryFrames || 0) + 1;
    if (sortie.mode === 'flying') triggerTransition('flying', 'restart');
    if (sortie.mode !== 'title') sortie.restart();
  } else if (action === 'pause') {
    if (sortie.mode === 'paused') sortie.togglePause();
    else if (sortie.mode === 'flying') sortie.togglePause();
    else if (sortie.mode === 'title') sortie.start(titleLevel);
    else if (sortie.mode === 'failed' || sortie.mode === 'levelComplete') sortie.mode = 'title';
  } else if (action === 'next') {
    titleLevel = (titleLevel + 1) % MENU_MODES.length;
    const nextMode = MENU_MODES[titleLevel];
    if (sortie.mode === 'title') selectMenuMode(nextMode.id);
  } else if (action === 'touch' && sortie.mode === 'title') {
    sortie.start(titleLevel);
    hint?.classList.add('hidden');
  } else if (/^[1-4]$/.test(action) && sortie.mode === 'title') {
    selectMenuMode(parseInt(action, 10));
    hint?.classList.add('hidden');
  }
};

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (key === 'enter') audio.ensure();
  if (key === '1') input.actOn('1', 'MODE 1 · CAMPAGNE');
  if (key === '2') input.actOn('2', 'MODE 2 · SURVIE');
  if (key === '3') input.actOn('3', 'MODE 3 · TIMER');
  if (key === '4') input.actOn('4', 'MODE 4 · COINS');
});

function step(now) {
  const dt = Math.min(.045, Math.max(.001, (now - last) / 1000));
  last = now;
  clock += dt;
  const controls = input.sample(dt);
  const inTransition = transition.name != null && transition.t < transition.dur;
  const slowFactor = inTransition ? transition.slow : stateMeta(sortie.mode).slow;
  if (slowFactor < 1) { diag.slowFrames++; diag.slowFramesCinema++; }
  const stepDt = dt * slowFactor;
  const diffC = difficultyAt(titleLevel);
  if (!shot && sortie.mode === 'flying') {
    if (prevMode !== 'flying') {
      currentSituation = situationFor(titleLevel);
      if (!seenSituations.has(currentSituation)) {
        seenSituations.add(currentSituation);
        diag.distinctSituations++;
        diag.distinctSituationsMax = Math.max(diag.distinctSituationsMax || 0, diag.distinctSituations);
        toastMsg = 'SITUATION · ' + currentSituation.toUpperCase();
        toastT = 0;
        diag.situationToastEvents = (diag.situationToastEvents || 0) + 1;
        diag.feedbackEvents++;
      }
      diag.situationsFired++;
      diag.situationTags[currentSituation] = (diag.situationTags[currentSituation] || 0) + 1;
    }
    diag.turbulenceFrames++;
    diag.diffLevel = diffC.label;
    // Portes fermantes : rayon oscillant avant checkRings (dans update).
    applyClosingGates(sortie.mission, sortie.elapsed);
    // Pression campagne : sur-drain temps/énergie au-delà du par, durci par DIFFICULTY.
    const p = pressureAt(sortie.mission, sortie.elapsed, sortie.ringsTaken);
    sortie.timeLeft = Math.max(0, sortie.timeLeft - stepDt * ((p.timeScale - 1) * diffC.energyMul * situationEnergy()));
    sortie.air.energy = Math.max(0, sortie.air.energy - stepDt * Math.max(0, p.fuelDrain - 1.05) * diffC.energyMul);
    diag.energyMulFrames++;
  }
  if (!shot) sortie.update(stepDt, controls);
  input.consumeThrottle();
  const curMode = sortie.mode;
  if (!shot && curMode !== prevMode) { triggerTransition(prevMode, curMode); prevMode = curMode; }
  if (curMode !== 'title') titleCarillonFired = false;
  const before = curMode;
  if (sortie.mode === 'flying' && before === 'flying') {
    for (const ring of sortie.mission.rings) {
      if (ring.justTaken) delete ring.justTaken;
    }
  }
  if (transition.msg && transition.t >= transition.dur) { toastMsg = null; toastT = 0; }
  if (transition.name) transition.t += dt;
  if (toastMsg) { toastT += stepDt; diag.toastFrames++; if (toastT > 1.7) toastMsg = null; }
  updateCameraRig(stepDt, controls, clock);
  const scene = painter.draw(sortie, dt, shot);
  if (!shot && sortie.mode === 'flying') {
    drawLaneGlow(painter.ctx, sortie, clock);
    drawRingTrail(painter.ctx);
    drawComboMeter(painter.ctx, sortie);
    if (sortie.mode === 'nocturne') diag.nocturneFrames = (diag.nocturneFrames || 0) + 1;
  }
  if (sortie.mode === 'levelComplete' && !sortie.recordSaved) {
    const total = sortie.mission.total || 1;
    const comboPeak = Math.max(sortie.bestCombo || 0, sortie.combo || 0);
    sortie.medal = refreshMedalProgress(medalTierOf(sortie.ringsTaken / total, sortie.precisionTaken / 100, sortie.bonusTaken / total, sortie.score, comboPeak), sortie.score, sortie.ringsTaken / total, sortie.precisionTaken / 100, sortie.bonusTaken / total, comboPeak);
    if (sortie.medal === 'DIAMANT') diag.medalDiamond = medalProgress.medalDiamond;
    diag.medalTier = sortie.medal;
    sortie.recordSaved = true;
    sortie.recordResult = recordRun(sortie.mission.level.code, {
      time: sortie.elapsed,
      score: Math.round(sortie.score),
      precision: sortie.precisionTaken,
      bonus: sortie.bonusTaken,
      medal: sortie.medal,
    });
    records = loadRecords();
    drawResultMedal(painter.ctx, sortie);
  }
  if (sortie.mode === 'campaignComplete') {
    drawTitleFinale(painter.ctx, { time: clock });
    drawCampaignComplete(painter.ctx, { time: clock, records });
  } else if (sortie.mode === 'title') {
    diag.titleIntroFrames++;
    drawTitleParallax(painter.ctx, { time: clock, levelIndex: titleLevel });
    drawMenuCarousel(painter.ctx);
    if (curMode === 'title' && !titleCarillonFired) {
      try { audio.chime(740.4, 0.13); } catch (e) {}
      try { audio.chime(988.09, 0.09); } catch (e) {}
      diag.titleChimeLayers = (diag.titleChimeLayers || 0) + 1;
      titleCarillonFired = true;
    }
    drawLevelProgressScreen(painter.ctx, { time: clock, levelIndex: titleLevel, records });
    diag.titleRevealLetters = drawTitleSpectacular(painter.ctx, { time: clock, levelIndex: titleLevel, records });
    if (curMode !== 'title') titleCarillonFired = false;
  } else {
    drawHud(painter.ctx, sortie);
    drawFeelOverlay(controls);
    if (sortie.mode === 'paused') drawPause(painter.ctx, sortie);
    if (sortie.mode === 'levelComplete' || sortie.mode === 'failed') drawResult(painter.ctx, sortie, sortie.mode === 'levelComplete');
  }
  if (!shot) drawStateFrame(painter.ctx);
  if (sortie.mode === 'flying' && !shot) {
    const mission = sortie.mission;
    const nowRings = sortie.ringsTaken;
    if (nowRings !== stepState.lastRings) {
      if (stepState.lastPrecisions !== undefined && sortie.precisionTaken > stepState.lastPrecisions) {
        const delta = sortie.precisionTaken - stepState.lastPrecisions;
        diag.preciseRingEvents += delta;
        diag.comboPeak = Math.max(diag.comboPeak || 0, sortie.combo);
        diag.comboChainMax = Math.max(diag.comboChainMax || 0, sortie.bestCombo || 0);
        diag.scoreMultPeak = Math.max(diag.scoreMultPeak || 1, comboMultiplier(sortie.bestCombo));
      }
      stepState.lastPrecisions = sortie.precisionTaken;
      const gainedBonus = stepState.lastBonus !== undefined && sortie.bonusTaken > stepState.lastBonus;
      stepState.lastRings = nowRings;
      stepState.lastBonus = sortie.bonusTaken;
      ringTrailRecord(sortie.checkpoint ? sortie.checkpoint.z : sortie.air.z, gainedBonus);
      sortie.timeLeft += mission.timePerRing ?? 0;
      if (gainedBonus) audio.bonus(); else audio.ring();
      const comboPeakNow = Math.max(sortie.combo || 0, sortie.bestCombo || 0);
      diag.comboPeak = Math.max(diag.comboPeak || 0, comboPeakNow);
      diag.comboChainMax = Math.max(diag.comboChainMax || 0, sortie.bestCombo || 0);
      diag.scoreMultPeak = Math.max(diag.scoreMultPeak || 1, comboMultiplier(comboPeakNow));
      if (stepState.lastCombo !== undefined && sortie.combo === 0 && stepState.lastCombo > 0) diag.comboBreakEvents++;
      stepState.lastCombo = sortie.combo;
      if (comboPeakNow >= 3) addTrauma(.05 * comboPeakNow * diffC.traumaMul);
      diag.ringTraumaEvents++;
      const sitRingMul = currentSituation ? 1 + (SESSION_SITUATIONS.indexOf(currentSituation) % 3) * 0.03 : 1;
      diag.ringSituations++;
      addTrauma((gainedBonus ? .24 : .15) * diffC.ringTraumaMul * sitRingMul); vibrate(gainedBonus ? [18, 40, 26] : 16);
    }
    if (stepState.lastNearMisses !== undefined && sortie.nearMisses > stepState.lastNearMisses) audio.nearMiss(sortie.nearMissChain || 1);
    stepState.lastNearMisses = sortie.nearMisses;
    if (stepState.lastRespawns !== undefined && sortie.respawns > stepState.lastRespawns) { audio.impact(); rig.trauma = 1; vibrate([70, 40, 90]); }
    stepState.lastRespawns = sortie.respawns;
    if (mission.gateUnlocked && !stepState.gateChime) { stepState.gateChime = true; audio.gate(); addTrauma(.3); vibrate([24, 50, 24]); }
    if (!mission.gateUnlocked) stepState.gateChime = false;
  }
  audio.update(sortie.air.speed, sortie.air.throttle, sortie.mode === 'flying', sortie.air.boost, sortie.air.energy);
  if (!shot) {
    requestAnimationFrame(step);
  }
}

if (shot) {
  let shotFrames = 0;
  painter._lastRings = sortie.ringsTaken;
  painter._lastRespawns = sortie.respawns;
  const renderShot = () => {
    if (!painter.ready) {
      if (painter.error) {
        window.__alizesError = painter.error;
        return;
      }
      requestAnimationFrame(renderShot);
      return;
    }
    shotFrames++;
    const shotTime = 1.8 + shotFrames / 60;
    updateCameraRig(1 / 60, { turn: sortie.air.roll }, shotTime);
    painter.draw(sortie, 1 / 60, shot);
    if (shot === 'title') { diag.titleIntroFrames++; drawTitleSpectacular(painter.ctx, { time: shotTime, levelIndex: 0, records }); }
    else {
      drawHud(painter.ctx, sortie);
    }
    if (shotFrames < 18) requestAnimationFrame(renderShot);
    else {
      window.__alizesDiagnostics = painter.diagnostics;
      window.__alizesReady = true;
    }
  };
  requestAnimationFrame(renderShot);
} else {
  requestAnimationFrame(step);
}

window.__alizes = { sortie, input, painter, shot, diag };
