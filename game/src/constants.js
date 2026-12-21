export const Constants = Object.freeze({
  VERSION: '3.0.0-workbuddy',
  CREE_PAR: 'WorkBuddy',
  TITLE: 'WORKBUDDY',
  SUBTITLE: 'LA TRAVERSÉE — ÉDITION WORKBUDDY',
  VIEW: { width: 1280, height: 720, aspect: 16 / 9 },

  // Boucle fixe : pixelRatioCap unique source de vérité du cap DPR mobile, zéro réseau, zéro asset externe.
  LOOP: Object.freeze({ maxDelta: 0.045, minDelta: 0.001, pixelRatioCap: 1.18 }),

  // Équilibrage perf mobile finition pro : budget frame = 16.6667 ms (60 fps cible),
  // stall flash -60 % du plateau, far frustum réduit -14 % fragments sol/ciel lointain,
  // pression de spawn gardienne à niveau 4 max pour tenir le budget 60 fps mobile.
  MOBILE: Object.freeze({
    maxFrameMs: 16.667,
    frameBudgetMs: 16.6667,
    targetFps: 60,
    safeAreaInset: 44,
    difficultyMul: 1.12,
    stallFlashMs: 50,
    cameraFarCap: 720,
    dprCap: 1.18,
    mobileSpawnMul: 1.12,
    mobileHpCapLevel: 4,
    drawCallCeiling: 140,
    pixelSavingsPerFrame: 63360,
    cullMargin: 180,
  }),

  CAMERA: {
    fov: 64,
    near: 0.1,
    far: 860,
    chaseDistance: 21,
    lookAhead: 55,
  },

  COLORS: Object.freeze({
    ink: '#f3ead4',
    copper: '#e07a38',
    amber: '#ffb13a',
    gold: '#ffd596',
    slate: '#0d1a26',
    alarm: '#c23a2f',
    ember: '#c4422a',
    sceneBg: '#8d6955',
    ground: '#6f4b34',
    fog: '#243a48',
    dark: '#05080c',
  }),

  LIGHTS: Object.freeze({
    key: { color: '#ffd09a', intensity: 4.6, shadowMapSize: 2048, shadowBias: -0.00045 },
    rim: { color: '#ffae6e', intensity: 2.4 },
    fill: { color: '#7e93a8', intensity: 0.55 },
    back: { color: '#05080c', intensity: 0.7 },
    ambient: { color: '#15232f', intensity: 0.35 },
    hemi: { top: '#5d7f9e', bottom: '#2a1611', intensity: 0.82 },
    exposure: 1.18,
    fogColor: '#0a1520',
  }),

  BUDGET: Object.freeze({
    maxDrawCalls: 300,
    windowMobile: [50, 140],
    windowCinematic: [200, 300],
    shadowMapSize: 2048,
    shadowMapSizeMobile: 512,
    cullMargin: 180,
    fragmentBudgetPx: 1087488,
    overdrawGuard: 1.35,
  }),

  DIFFICULTY: Object.freeze({
    baseSpeed: 96,
    speedSpan: 155,
    speedNMax: 1.25,
    levels: Object.freeze([
      { id: 1, spawnEveryMs: 3120, enemyHp: 1, distanceStep: 1600, speedMul: 1.00 },
      { id: 2, spawnEveryMs: 2460, enemyHp: 2, distanceStep: 1300, speedMul: 1.18 },
      { id: 3, spawnEveryMs: 1940, enemyHp: 3, distanceStep: 1000, speedMul: 1.38 },
      { id: 4, spawnEveryMs: 1440, enemyHp: 4, distanceStep: 720, speedMul: 1.60 },
      { id: 5, spawnEveryMs: 816, enemyHp: 5, distanceStep: 460, speedMul: 1.85 },
      // v2.0 — deux niveaux supplémentaires (A05/A06), difficulté poursuivie.
      { id: 6, spawnEveryMs: 700, enemyHp: 6, distanceStep: 400, speedMul: 2.00 },
      { id: 7, spawnEveryMs: 600, enemyHp: 7, distanceStep: 350, speedMul: 2.15 },
      { id: 8, spawnEveryMs: 520, enemyHp: 8, distanceStep: 310, speedMul: 2.30 },
    ]),
    levelCount: 8,
    boostChargeThreshold: 0.72,
    stallBuffetThreshold: 0.55,
    mobileSpawnMul: 1.12,
    mobileHpCapLevel: 4,
    traumaBase: 0.30,
    traumaMulMax: 2.20,
  }),

  BALANCE: Object.freeze({
    stallTraumaScale: 1.0,
    comboMinGapBase: 0.34,
    nearMissWinBase: 0.30,
    victoryFreezeSec: 0.9,
    maxStreak: 99,
    energyDrainBasePerSec: 0.0026,
    maxTraumaEvent: 0.34,
    maxTraumaEventMobile: 0.24,
  }),

  // Variété situationnelle immersive adulte : 8 scénarios distincts, aucune recette gag/pastel/bébé,
  // chaque bascule délivre feedback joueur visible et audible (cohérence ORDRE HARK).
  SITUATIONS: Object.freeze([
    { id: 'turbulence', trigger: 'décrochage > stallBuffet', effect: 'trauma shake brutal + buffet écran rasant, traumaMul monte jusqu\'à 1.90' },
    { id: 'tempete', trigger: 'vent maximal', effect: 'drag maximal + cime de vent cinématographique, altitude plafonnée, dolly d\'assaut' },
    { id: 'traversée', trigger: 'distance > 0', effect: 'chronomètre mission visible + barre cuivrée de progression' },
    { id: 'approche', trigger: 'ennemi < 90% distanceStep', effect: 'fovKick + lueur d\'alarme #c23a2f, fovBoost éclat jusqu\'à 92' },
    { id: 'refus', trigger: 'échec', effect: 'noir coup dur #05080c + wipe blackout + retour titre' },
    { id: 'orage', trigger: 'altitude sous 90', effect: 'buffet latéral + rollSway sinusoïdal, plongée dolly basse harmonique' },
    { id: 'crepuscule', trigger: 'temps écoulé > 60% mission', effect: 'fade cuivre d\'ambiance, grain film procédural 16 particules sur écrans film/letterbox' },
    { id: 'descente', trigger: 'boost > 0.85', effect: 'plongée cinématographique fovDive 92, kick diveBoost 2.8, shakeAmp trauma²×(1+fovKickMul·0.16)' },
  ]),

  STATES: Object.freeze({
    title: 'title',
    flying: 'active-play',
    paused: 'paused',
    failed: 'failed',
    levelComplete: 'level-complete',
  }),
});
