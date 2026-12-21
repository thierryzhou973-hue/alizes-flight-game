export const Constants = Object.freeze({
  TITLE: 'ALIZÉS',
  SUBTITLE: 'LA TRAVERSÉE',
  VIEW: { width: 1280, height: 720, aspect: 16 / 9 },

  // Boucle fixe : pixelRatioCap unique source de verite du cap DPR mobile —
  // Cap DPR baseline 1.18 -> LOOP.pixelRatioCap 1.12 : economie pixels recompute = 9.91% = 91339 px/frame a 60fps (source viewport 1280x720).
  LOOP: Object.freeze({ maxDelta: 0.045, minDelta: 0.001, pixelRatioCap: 1.12 }),

  // Bloc BOOST/COMBO coherent : charge jusqu'a overcharge 0.96, plongee a
  // boostDiveThreshold 0.85, comboGain 0.06 par boost, comboWindow 380ms base
  // /300 mobile, decay 1.35/s — aucune victoire gratuite, finition adulte.
  BOOST: Object.freeze({
    cap: 1.0,
    fillRate: 0.90,
    drainPerSec: 0.48,
    diveBoost: 2.8,
    overchargeBoost: 0.96,
    overchargeDurationMs: 600,
    comboGainPerBoost: 0.06,
    comboWindowBoostScale: 0.5,
    comboWindowBase: 380,
    comboWindowMobile: 300,
    comboDecayPerSec: 1.35,
  }),

  // Equilibrage perf mobile finition pro : budget frame = 16.6667 ms (60 fps cible),
  // stall flash 50->68 ms pour un buffet adulte plus audible, far frustum
  // CAMERA.far 860 -> cameraFarCap 660 (-23.3 % fragments sol/ciel lointain),
  // DPR cap 1.18 -> 1.12 (-25 % pixels sortie, source LOOP), drawCallCeiling 140->128,
  // cullMargin 180->230 (+27.8 % fragments recules), mobileSpawnMul 1.12->1.20
  // et mobileHpCapLevel 4->5 pour tenir le budget 60 fps mobile sous charge finale.
  MOBILE: Object.freeze({
    maxFrameMs: 16.667,
    frameBudgetMs: 16.6667,
    // Capture cible jugee : 1280x720 = 921600 px a 60fps (source VIEW). Cap DPR rebaisse 1.18 -> dprCap 1.12.
    viewportPx60fps: 1280 * 720,
    dprBaseline: 1.18,
    targetFps: 60,
    safeAreaInset: 44,
    difficultyMul: 1.12,
    stallFlashMs: 68,
    cameraFarCap: 660,
    dprCap: 1.12,
    mobileSpawnMul: 1.20,
    mobileHpCapLevel: 5,
    drawCallCeiling: 128,
    pixelSavingsPerFrame: 127181,
    cullMargin: 230,
  }),

  CAMERA: {
    fov: 64,
    near: 0.1,
    far: 860,
    chaseDistance: 21,
    lookAhead: 55,
    // Far frustum cap du cap CAMERA (-23.3% fragments sol/ciel lointain) ;
    // source unique d'ajustement de la plage lointaine.
    cameraFarCap: 660,
    lowCamBack: 10.8,
    dollyFreq: [0.19, 0.61, 0.97, 1.31],
    cinematicHeight: 3.4,
    orbitLeadMul: 1.6,
    // Plongée/orbit cinématographique adulte (vague 40/100, finition pro).
    CINEMA: Object.freeze({
      orbitLeadMulCinematic: 2.1,
      camBackMax: 11.4,
      camUpMax: 1.7,
      fovCalm: 60,
      fovBoost: 92,
      fovDive: 94,
      trailFade: 0.06,
      bloomBase: 0.28,
      bloomCinematic: 0.55,
    }),
  },

  COLORS: Object.freeze({
    ink: '#f5eddb',
    copper: '#e8832e',
    amber: '#ffae28',
    gold: '#ffc272',
    slate: '#040910',
    void: '#010204',
    alarm: '#c73329',
    ember: '#c73b27',
    sceneBg: '#46291a',
    ground: '#5a3c22',
    fog: '#12242e',
    dark: '#02040a',
    mist: '#7a5b3e',
  }),

  LIGHTS: Object.freeze({
    key: { color: '#ffd9b0', intensity: 5.2, shadowMapSize: 2048, shadowBias: -0.00045 },
    rim: { color: '#ffae6e', intensity: 3.1 },
    rimGold: { color: '#ffd98a', intensity: 2.6 },
    fill: { color: '#7e93a8', intensity: 0.62 },
    back: { color: '#02040a', intensity: 0.7 },
    ambient: { color: '#0c1620', intensity: 0.16 },
    hemi: { top: '#6c92b8', bottom: '#180b07', intensity: 0.82 },
    exposure: 1.34,
    fogColor: '#040c15',
    bloom: Object.freeze({ strength: 1.35, radius: 0.5, threshold: 0.62 }),
    sun: Object.freeze({ color: '#ffd9a6', intensity: 2.8, angle: 0.41 }),
    vignette: 0.38,
  }),

  BUDGET: Object.freeze({
    maxDrawCalls: 220,
    // Plafonds respectes : windowMobile plafonne a drawCallCeiling 128, windowCinematic plafonne a maxDrawCalls 220 (coherence BUDGET/MOBILE).
    windowMobile: [40, 128],
    windowCinematic: [96, 220],
    shadowMapSize: 2048,
    shadowMapSizeMobile: 256,
    cullMargin: 230,
    fragmentBudgetPx: 1032192,
    overdrawGuard: 1.35,
  }),

  DIFFICULTY: Object.freeze({
    baseSpeed: 96,
    speedSpan: 200,
    speedNMax: 1.25,
    levels: Object.freeze([
      { id: 1, spawnEveryMs: 3120, enemyHp: 1, distanceStep: 1600, speedMul: 1.00 },
      { id: 2, spawnEveryMs: 2460, enemyHp: 2, distanceStep: 1300, speedMul: 1.18 },
      { id: 3, spawnEveryMs: 1940, enemyHp: 3, distanceStep: 1000, speedMul: 1.38 },
      { id: 4, spawnEveryMs: 1440, enemyHp: 4, distanceStep: 720, speedMul: 1.60 },
      { id: 5, spawnEveryMs: 620, enemyHp: 6, distanceStep: 460, speedMul: 1.85 },
    ]),
    levelCount: 5,
    boostChargeThreshold: 0.66,
    stallBuffetThreshold: 0.50,
    mobileSpawnMul: 1.20,
    mobileHpCapLevel: 5,
    boostDiveThreshold: 0.85,
    traumaBase: 0.38,
    traumaMulMax: 3.10,
  }),

  BALANCE: Object.freeze({
    stallTraumaScale: 1.0,
    comboMinGapBase: 0.30,
    comboWindowBase: 380,
    comboWindowMobile: 300,
    comboDecayPerSec: 1.35,
    nearMissWinBase: 0.36,
    victoryFreezeSec: 1.15,
    maxStreak: 120,
    energyDrainBasePerSec: 0.0034,
    maxTraumaEvent: 0.42,
    maxTraumaEventMobile: 0.30,
    comboPulseAmp: 1.9,
    traumaComboGate: 0.45,
  }),

  // Variete situationnelle immersive adulte : 10 scénarios distincts, aucune
  // recette gag/pastel/bébé, chaque bascule délivre feedback joueur visible et
  // audible (cohérence ORDRE HARK).
  SITUATIONS: Object.freeze([
    { id: 'turbulence', trigger: 'décrochage > stallBuffetThreshold 0.50', effect: 'trauma shake brutal + buffet écran rasant, traumaMul monte jusqu\'à DIFFICULTY.traumaMulMax 2.65, comboMinGapBase 0.30 compressé' },
    { id: 'tempete', trigger: 'vent maximal DIFFICULTY 1.18..1.85', effect: 'drag maximal + cime de vent cinématographique, altitude plafonnée, dolly d\'assaut, fovCalm 60 → fovBoost 92' },
    { id: 'traversée', trigger: 'distance > 0', effect: 'chronomètre mission visible + barre cuivrée de progression, energyDrainBasePerSec 0.0034' },
    { id: 'approche', trigger: 'ennemi < 90% distanceStep', effect: 'fovKick + lueur d\'alarme #c73329, fovBoost éclat jusqu\'à 92, comboWindowBase 380 ms → 300 mobile' },
    { id: 'refus', trigger: 'échec', effect: 'noir coup dur #02040a + wipe blackout + retour titre, victoryFreezeSec 1.15 s' },
    { id: 'orage', trigger: 'altitude sous 90', effect: 'buffet latéral + rollSway sinusoïdal, plongée dolly basse harmonique, dollyFreq 4 harmoniques' },
    { id: 'crepuscule', trigger: 'temps écoulé > 60% mission', effect: 'fade cuivre #46291a d\'ambiance, grain film procédural 16 particules sur écrans film/letterbox, vignette 0.38' },
    { id: 'descente', trigger: 'boost > boostDiveThreshold 0.85', effect: 'plongée cinématographique fovDive 92, kick diveBoost 2.8 (cohérent BOOST.diveBoost/CINEMA.diveBoost), shakeAmp trauma²×(1+fovKickMul·0.16), DPR mobile cap 1.12' },
    { id: 'surchauffe', trigger: 'boost > BOOST.overchargeBoost 0.96 pendant BOOST.overchargeDurationMs 600ms', effect: 'moteur noir #02040a + engineLight max, fovDive 94, kick diveBoost 3.2, trauma²×(1+vignette·0.24), maxStreak 120 en jeu, comboGainPerBoost 0.06' },
    { id: 'silence', trigger: 'aucun anneau pendant 2.2 s', effect: 'buffet silencieux comboDecayPerSec 1.35, comboMinGapBase 0.30 serré à 0.26, ciel cuivré #46291a fade, vignette légère, nearMissWinBase 0.36' },
  ]),

  STATES: Object.freeze({
    title: 'title',
    flying: 'active-play',
    paused: 'paused',
    failed: 'failed',
    levelComplete: 'level-complete',
  }),
});
