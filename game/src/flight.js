import {
  WORLD_LENGTH, centerX, floorY, canyonLeftEdge, canyonRightEdge,
  clamp, lerp, turnTo, formatHeading,
} from './world.js';
import { createMission, LEVELS, nextLevel, pressureAt } from './campaign.js';

const DEG = Math.PI / 180;

export class Sortie {
  constructor() {
    this.levelIndex = 0;
    this.mode = 'title';
    this.elapsed = 0;
    this.timeLeft = 0;
    this.message = '';
    this.messageAge = 0;
    this.mission = null;
    this.ringsTaken = 0;
    this.requiredTaken = 0;
    this.bonusTaken = 0;
    this.precisionTaken = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.missed = 0;
    this.score = 0;
    this.finishCrossed = false;
    this.crashCause = '';
    this.checkpoint = { x: 0, y: 0, z: 0 };
    this.levelStartScore = 0;
    this.impactCooldown = 0;
    this.wallHits = 0;
    this.nearMisses = 0;
    this.nearMissChain = 0;
    this.ringPressure = 0;
    this.difficulty = 0;
    this.peakBank = 0;
    this.fovVitesse = 0;
    this.derapage = 0;
    this.derapageChain = 0;
    this.propSpeed = 23;
    this.surfaceBank = 0;
    this.surfacePitch = 0;
    // États visuels de pilotage, lus par telemetry / la caméra : facteur de
    // charge réel, pose de came lissée, shake de vol, sillage de condensation.
    this.gLoad = 1;
    this.bankPose = 0;
    this.shakeG = 0;
    this.condensationLoad = 0;
    this.condensationTail = 0;
    this.fovSpeedSmooth = 0;
    this.bankCue = 0;
    this.wingVapor = 0;
    this.stuntStreak = 0;
    this.bestStuntStreak = 0;
    this._lastStuntKind = '';
    this._lastStuntT = 0;
    this.stuntComboMul = 1;
    this.nitroFlameTrail = 0;
    this.nitroFlameLength = 0;
    this.wingVaporLeft = 0;
    this.wingVaporRight = 0;
    // Nitro et tonneaux : réserve de nitro indépendante du carburant, boost
    // relancé par les frôlements/anneaux, tonneau déclenché à la touche.
    this.nitro = 1;
    this.nitroBurst = 0;
    this.nitroPrev = false;
    this.nitroFlame = 0;
    this.nitroDrain = 0.45;      // nitro reserve drained per second while boosting
    this.nitroRegen = 0.18;      // reserve refill rate when not boosting
    this.nitroSpent = 0;         // measurable: total nitro consumed this session
    this.barrelRolls = 0;
    this.barrelTarget = 0;       // tonneau trigger: roll in progress (0..1)
    this.barrelT = 0;
    this.lastStunt = '';
    this.stuntT = 0;
    this.cameraRoll = 0;
    this.recoverFlash = 0;
    this._tankPrev = false;      // edge-detection for tonneau trigger
    this.resetAircraft(0);
  }

  resetAircraft(levelIndex) {
    this.levelIndex = clamp(levelIndex, 0, LEVELS.length - 1);
    this.mission = createMission(this.levelIndex);
    const z = this.mission.startZ;
    this.air = {
      x: centerX(z) + 8, y: floorY(z) + 64, z,
      heading: Math.atan2(centerX(z + 100) - centerX(z), 100),
      pitch: 0.015, roll: 0, bank: 0, bankRate: 0, yawRate: 0, speed: 144,
      throttle: .66, vertical: 0, integrity: 100, energy: 100,
      stall: 0, stallSpeed: 74, stallWarning: false,
      boost: 0, distance: 0, bankInput: 0, pitchInput: 0, previousZ: z,
      // Tonneau visuel : la banque reste un état aéro séparé du roulis de
      // l'avion, un tonneau ne fausse donc jamais la portance (juste).
      barrelRoll: 0, barrelActive: false, barrelDir: 1, barrelProgress: 0, barrelCount: 0,
      flame: 0,
      // Inertie réelle : vitesses et taux angulaires sont des états, pas des
      // fonctions instantanées de l'entrée. vy est aliasé dans `vertical`.
      vx: 0, vy: 0, vz: 0, driftX: 0, driftZ: 0,
      rollRate: 0, pitchRate: 0,
    };
    this.windX = 0; this.windY = 0; this.windZ = 0; this.gust = 0;
    this.nearMissCooldown = 0; this.nearMissTimer = 0;
    this.clearance = Infinity; this.minClearance = Infinity;
    this.stallWarnCooldown = 0;
    this.peakBank = 0;
    this.fovVitesse = 0;
    this.derapage = 0;
    this.derapageChain = 0;
    this.propSpeed = 23;
    this.surfaceBank = 0;
    this.surfacePitch = 0;
    // États visuels de pilotage, lus par telemetry / la caméra : facteur de
    // charge réel, pose de came lissée, shake de vol, sillage de condensation.
    this.gLoad = 1;
    this.bankPose = 0;
    this.shakeG = 0;
    this.condensationLoad = 0;
    this.condensationTail = 0;
    this.fovSpeedSmooth = 0;
    this.bankCue = 0;
    this.wingVapor = 0;
    this.stuntStreak = 0;
    this.bestStuntStreak = 0;
    this._lastStuntKind = '';
    this._lastStuntT = 0;
    this.stuntComboMul = 1;
    this.nitroFlameTrail = 0;
    this.nitroFlameLength = 0;
    this.wingVaporLeft = 0;
    this.wingVaporRight = 0;
    this.nitro = 1;
    this.nitroBurst = 0;
    this.nitroFlame = 0;
    this.nitroDrain = 0.45;
    this.nitroRegen = 0.18;
    this.nitroSpent = 0;
    this.barrelRolls = 0;
    this.barrelTarget = 0;
    this.barrelT = 0;
    this.lastStunt = '';
    this.cameraRoll = 0;
    this.recoverFlash = 0;
    this._tankPrev = false;
    this.timeLeft = this.mission.level.seconds;
    this.ringsTaken = 0;
    this.requiredTaken = 0;
    this.bonusTaken = 0;
    this.precisionTaken = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.missed = 0;
    this.score = 0;
    this.elapsed = 0;
    this.finishCrossed = false;
    this.crashCause = '';
    this.respawnFlash = 0;
    this.eventFlash = 0;
    this.respawns = 0;
    this.recordSaved = false;
    this.recordResult = null;
    this.medal = null;
    this.impactCooldown = 0;
    this.wallHits = 0;
    this.nearMisses = 0;
    this.nearMissChain = 0;
    this.ringPressure = 0;
    this.difficulty = this.mission.level.difficulty ?? 0;
    this.message = this.mission.level.brief;
    this.messageAge = 0;
    this.checkpoint = { x: this.air.x, y: this.air.y, z: this.air.z };
  }

  start(levelIndex = this.levelIndex) {
    this.resetAircraft(levelIndex);
    this.mode = 'flying';
    this.message = `DÉPART · ${LEVELS[this.levelIndex].name}`;
    this.messageAge = 0;
    return this.mission.level.code;
  }

  restart() {
    this.start(this.levelIndex);
  }

  proceed() {
    const next = nextLevel(this.levelIndex);
    if (next < 0) {
      this.mode = 'campaignComplete';
      return false;
    }
    this.start(next);
    return true;
  }

  togglePause() {
    if (this.mode === 'flying') this.mode = 'paused';
    else if (this.mode === 'paused') this.mode = 'flying';
  }

  // Chaîne de manœuvres : chaque action de pilotage distincte relance la
  // chaîne; une manœuvre identique dans les 3,5 s enchaîne, une autre la
  // casse. La chaîne multiplie toutes les récompenses de frôlement et
  // d'anneau — le score grimpe avec la suite de stunts du pilote, pas
  // seulement avec son score brut (dernier manœuvre lu au HUD).
  noteStunt(kind) {
    if (!kind) {
      this.stuntStreak = 0;
      this.stuntComboMul = 1;
      return;
    }
    const now = this.elapsed;
    if (kind === this._lastStuntKind && now - (this._lastStuntT || 0) < 3.5) {
      this.stuntStreak++;
    } else {
      this.stuntStreak = 1;
    }
    this._lastStuntKind = kind;
    this._lastStuntT = now;
    this.bestStuntStreak = Math.max(this.bestStuntStreak || 0, this.stuntStreak);
    this.stuntComboMul = 1 + Math.min(this.stuntStreak, 5) * 0.12;
  }

  update(dt, input) {
    if (this.mode !== 'flying') return;
    dt = Math.min(dt, 1 / 30); // pas borné : physique stable même si frame longue
    this.respawnFlash = Math.max(0, this.respawnFlash - dt);
    this.eventFlash = Math.max(0, this.eventFlash - dt);
    this.elapsed += dt;
    // Pression campagne : game.js applique deja dt*(p.timeScale-1) avant
    // update(); ce pas doit donc ne porter que la base unitaire du temps,
    // sinon le composite devient 2*scale-1 (double drain sur la course).
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.messageAge += dt;
    const a = this.air;
    const level = this.mission.level;
    this.difficulty = clamp((level.difficulty ?? 0) + this.elapsed / 140, 0, 1.4);
    this.ringPressure = clamp(this.ringPressure + dt * .06 - (this.combo ? dt * .11 : 0), 0, 1);
    this.nearMissCooldown = Math.max(0, this.nearMissCooldown - dt);
    this.stallWarnCooldown = Math.max(0, this.stallWarnCooldown - dt);
    if (this.nearMissTimer > 0 && (this.nearMissTimer -= dt) <= 0) this.nearMissChain = 0;

    // --- Vent : couches lentes (position + temps) + rafales à enveloppe douce.
    // Le vent cible est lissé (tau ~0,9 s) : il monte, se lit au HUD, puis pousse.
    // Shear près du sol et effet venturi au centre du canyon, plafonnés.
    const floorHere = floorY(a.z);
    const alt = a.y - floorHere;
    const halfWidth = Math.max(40, (canyonRightEdge(a.z) - canyonLeftEdge(a.z)) / 2);
    const offCenter = clamp(Math.abs(a.x - centerX(a.z)) / halfWidth, 0, 1);
    const venturi = 1 + (1 - offCenter) * .35;
    const shear = clamp(alt / 90, .45, 1);
    const gustRaw = Math.sin(this.elapsed * (.31 + this.difficulty * .22) + level.wind * 2.1 + a.z * .0016);
    const gustTarget = clamp((gustRaw - .45) / .55, 0, 1) ** 1.5;
    // Rafales à enveloppe asymétrique : montée lente (tau ~1,1 s), chute plus
    // sèche (tau ~0,5 s) — le vent réel ne bascule pas d'un tick à l'autre.
    const gustTau = this.gust < gustTarget ? 1.1 : 0.55;
    this.gust = lerp(this.gust, gustTarget, 1 - Math.exp(-dt / gustTau));
    // Turbulence bord de canyon : rafales amplifiées quand l'appareil ride le fil.
    const wallTurb = offCenter > .7
      ? this.gust * level.gust * clamp((offCenter - .7) / .3, 0, 1) * .9
      : 0;
    const turb = this.gust * level.gust * clamp(120 / Math.max(60, a.speed), .6, 1.6) + wallTurb;
    // Shake de came piloté par le vol réel : rafale, bourdonnement à haute
    // vitesse et coup d'impact récent. 0 = stable, 1 = secoué (lu en telemetry).
    const impactShake = this.impactCooldown > 0 ? clamp(this.impactCooldown / 1.2, 0, 1) * .8 : 0;
    const speedBuzz = clamp((a.speed - 190) / 70, 0, 1) * .18;
    this.shakeG = clamp(this.gust * .5 + turb * .22 + speedBuzz + impactShake, 0, 1);
    // Couches lentes du vent (position + temps), venturi au centre du canyon,
    // shear près du sol — plafonnés comme avant.
    const crossBase = Math.sin(this.elapsed * .11 + level.wind * 3.7 + a.z * .0021)
      + .55 * Math.sin(this.elapsed * .047 + a.z * .0007);
    const gustSign = Math.sign(crossBase) || 1; // rafale dans le sens du vent dominant : lisible
    const windXTarget = clamp(
      (crossBase * level.wind * 4.0 + gustSign * this.gust * level.gust * 5.4) * venturi * shear,
      -15, 15);
    const thermal = Math.sin(a.z * .0042 + level.wind * 2.6) + .5 * Math.sin(a.z * .0013);
    const windYTarget = clamp(thermal * level.gust * 2.1 - this.gust * level.gust * 1.6, -7, 7);
    const windZTarget = clamp(Math.sin(this.elapsed * .09 + level.wind) * level.wind * 3.2, -8, 8);
    const windK = 1 - Math.exp(-dt / .9);
    this.windX = lerp(this.windX ?? 0, windXTarget, windK);
    this.windY = lerp(this.windY ?? 0, windYTarget, windK);
    this.windZ = lerp(this.windZ ?? 0, windZTarget, windK);

    // --- Commandes : autorité ∝ pression dynamique, mollesse en décrochage.
    const q = clamp((a.speed / 135) ** 2, .22, 1.3); // autorité aéro
    const authority = q * (1 - a.stall * .65);
    // Déflexion des surfaces : intention pilotée (bankInput/pitchInput déjà
    // filtrée) devient l'état aileron/gouverne, avec son propre retard d'inertie.
    const surfaceTau = clamp(1 / (Math.max(.25, authority) * 6.0), .15, .7);
    const surfBank = a.surfaceBank ?? 0;
    const surfPitch = a.surfacePitch ?? 0;
    // Autorité de bord : plus la pression dynamique monte, plus l'aileron
    // déflecte — le roulis devient perceptible dès les virages doux.
    const bankAuthority = clamp(.84 + (q - .22) * .45, .84, 1.55);
    a.surfaceBank = clamp(lerp(surfBank, a.bankInput * bankAuthority,
      1 - Math.exp(-dt / surfaceTau)), -1.12, 1.12);
    a.surfacePitch = clamp(lerp(surfPitch, a.pitchInput * .52,
      1 - Math.exp(-dt / (surfaceTau * .85))), -.58, .58);
    const wantedThrottle = clamp(a.throttle + input.throttle * dt * .55, .1, 1);
    // Spool moteur asymétrique : monter prend ~0,85 s, couper ~0,45 s.
    const spool = wantedThrottle > a.throttle ? .85 : .45;
    a.throttle = lerp(a.throttle, wantedThrottle, 1 - Math.exp(-dt / spool));
    // Entrée adoucie mais réactive : le retard suit la vitesse (tau ~0,3 s à
    // vitesse nominale, plus mou en décrochage lente). Deadzone 4 % + courbe
    // exponentielle : micro-corrigeurs précis, gros entrées en coup sèche.
    const shape = (v) => {
      const s = Math.sign(v) || 1, m = Math.abs(v);
      return m < .04 ? 0 : s * Math.pow((m - .04) / .96, 1.25);
    };
    const turnIn = shape(input.turn), pitchIn = shape(input.pitch);
    const inputTau = clamp(0.30 * (135 / Math.max(60, a.speed)), .15, .6);
    a.bankInput = lerp(a.bankInput, turnIn, 1 - Math.exp(-dt / inputTau));
    a.pitchInput = lerp(a.pitchInput, pitchIn, 1 - Math.exp(-dt / (inputTau * .8)));

    // Ressort-amortisseur angulaire : les surfaces (surfaceBank/surfacePitch)
    // portent l'inertie du roulis et du tangage, l'avion dépasse légèrement.
    // Plafond du roulis suit le nouveau plafond des surfaces (±1,12).
    const rollTarget = clamp(a.surfaceBank, -1.12, 1.12);
    const buffet = a.stall > .15
      ? Math.sin(this.elapsed * 23 + a.z * .05) * a.stall * .55 : 0;
    // Surfaces (a.surfaceBank/a.surfacePitch) portent l'inertie du roulis et
    // du tangage : leur déflexion est filtrée par la vitesse de déplacement.
    const inertiaSlow = clamp(120 / Math.max(60, a.speed), .55, 1.6);
    // Roulis renforcé : plus le facteur de charge monte, plus le roulis
    // s'accélère et s'arrête plus violemment — l'inclinaison avion devient
    // un signal visuel immédiat, pas un décalage sournois.
    // Ricochet de manche : entrée franche (gain 33) mais le neutre recentre
    // l'aile d'un cran sec (rappel +6.5 relatif) — la banque se lit à l'image
    // comme au cinéma, sans dérive molle ni flottement. Plafond 1.40 (~80°).
    const bankBite = Math.abs(a.surfaceBank) < .12 && Math.abs(a.roll) > .25
      ? -a.roll * 6.5 * authority : 0;
    const rollAccel = ((rollTarget - a.roll) * 33 * authority * inertiaSlow
      - a.rollRate * (3.4 + 1.55 * authority) * inertiaSlow
      + bankBite
      + Math.sin(this.elapsed * 2.9 + level.wind * 4) * turb * 1.25
      + Math.sin(this.elapsed * 41.3 + a.z * .03) * turb * .42
      + buffet * Math.sign(a.roll || Math.sin(this.elapsed * 1.7) || 1)); // chute d'aile
    a.rollRate = clamp(a.rollRate + rollAccel * dt, -2.4, 2.4);
    a.roll = clamp(a.roll + a.rollRate * dt, -1.4, 1.4);
    // Signal de banque normalisé (-1..1), lissé : lisible au summum de manœuvre
    // sans clignotement, prêt pour angle caméra / inclinaison HUD.
    this.bankCue = lerp(this.bankCue ?? 0, clamp(a.roll / 1.4, -1, 1),
      1 - Math.exp(-dt / .09));
    a.bankCue = this.bankCue;
    this.peakBank = Math.max(this.peakBank || 0, Math.abs(a.roll));
    // Banking cinématique : le roulis brut saute d'une frame à l'autre, la
    // pose de came lisse (inertie de masse ~0,12 s) — l'inclinaison avion
    // devient lisible comme au cinéma (aile enfoncée, horizon penché).
    this.bankPose = lerp(this.bankPose ?? 0, a.roll, 1 - Math.exp(-dt / .12));

    // Courbe FOV pilotée par la vitesse : vue serrée bas vitesse, vue large
    // à pleine vitesse — lue dans le HUD et la caméra orbitale.
    const fovSpeedN = clamp((a.speed - 100) / 132, 0, 1.3);

    // --- Tonneau : roulis de tonneau déclenché à la touche TONNEAU (Maj / RT /
    // 2e doigt) ou au boost, chaque roulement enregistre dans barrelRolls,
    // relance le nitro et ne déforme jamais la portance (cameraRoll ≠ roll).
    const tankEdge = !!input.tonneau && !this._tankPrev;
    this._tankPrev = !!input.tonneau;
    if (tankEdge || (input.boostEdge && this.nitro > 0.02)) {
      this.barrelRolls++;
      this.lastStunt = 'TONNEAU';
      this.noteStunt('TONNEAU');
      this.barrelTarget = 1;
      this.nitro = Math.min(1, this.nitro + .3);
      this.recoverFlash = .45;
      this.eventFlash = .4;
    }
    this.barrelT += dt;
    if (this.barrelTarget > 0) {
      this.stuntT = Math.min(1, this.stuntT + dt * 1.8);
      this.barrelProgress = lerp(this.barrelProgress ?? 0, 1, 1 - Math.exp(-dt / .18));
      this.cameraRoll = lerp(this.cameraRoll ?? 0,
        Math.sin(this.elapsed * 7) * this.barrelProgress * .9, 1 - Math.exp(-dt / .12));
      if (this.barrelProgress > .4) a.stall = Math.max(0, a.stall - dt * 2.5);
    } else {
      this.barrelProgress = lerp(this.barrelProgress ?? 0, 0, 1 - Math.exp(-dt / .5));
      this.stuntT = Math.max(0, this.stuntT - dt * 2);
      this.cameraRoll = lerp(this.cameraRoll ?? 0, 0, 1 - Math.exp(-dt / .12));
    }
    a.barrelProgress = this.barrelProgress;
    a.barrelActive = this.barrelProgress > .04;
    a.barrelRoll = this.cameraRoll;
    a.lastStunt = this.lastStunt;
    a.barrelCount = this.barrelRolls;

    let pitchTarget = clamp(a.surfacePitch + (input.mousePitch ?? 0), -.58, .62);
    if (a.stall > .3) pitchTarget = Math.min(pitchTarget, -.3 * a.stall); // nez qui tombe
    const pitchAccel = ((pitchTarget - a.pitch) * 11 * authority * inertiaSlow
      - a.pitchRate * (2.4 + 1.7 * authority) * inertiaSlow
      + Math.cos(this.elapsed * 3.7) * turb * .3
      + Math.sin(this.elapsed * 19) * a.stall * .35);
    a.pitchRate = clamp(a.pitchRate + pitchAccel * dt, -1.25, 1.25);
    a.pitch = clamp(a.pitch + a.pitchRate * dt, -.72, .78);

    // Virage coordonné : le rotor répond avec inertie (plus lent en vitesse
    // basse), coordonné au roulis et à la pression dynamique.
    const yawTau = clamp(170 / Math.max(55, a.speed), .35, 1.2);
    const yawTarget = clamp(Math.tan(clamp(a.roll, -.98, .98)) * 112 / Math.max(55, a.speed), -.95, .95)
      * (1 - a.stall * .45);
    a.yawRate = lerp(a.yawRate, yawTarget, 1 - Math.exp(-dt / yawTau));
    a.heading += a.yawRate * dt;

    // --- Énergie : poussée − traînée quadratique − gravité sur la pente.
    // Tirer fort / virer serré coûte de la vitesse (traînée induite).
    const load = 1 / Math.max(.42, Math.cos(a.roll));
    this.gLoad = load; // charge réelle (1 = vol droit, ~3 en virage serré)
    // Traînée induite : le facteur de charge élevé (roulis serré, nez haut)
    // ajoute du carburant perdu en vitesse — gameplay dur juste.
    const induced = 1 + (load - 1) * 1.15 + Math.max(0, a.pitch) * .55 + a.stall * 2.05;
    const rampedSpeed = (level.speed ?? 1) + this.difficulty * .1 + this.elapsed / 1200;
    const boosting = input.boost && a.energy > 4 && this.nitro > 0.02;
    // Courbe FOV pilotée par la vitesse, ouverte encore plus par le nitro
    // BRÛLANT : plus la flamme de nitro est vive, plus le champ s'élargit
    // (look chasseur, lu HUD et caméra orbitale).
    const nitroFov = boosting ? .55 + .25 * clamp(this.nitroFlame ?? 0, 0, 1) : 0;
    const barrelFov = (this.barrelProgress ?? 0) * .2;
    const fovTarget = clamp(fovSpeedN + nitroFov + barrelFov, 0, 1.6);
    this.fovSpeedSmooth = lerp(this.fovSpeedSmooth ?? fovSpeedN, fovTarget,
      1 - Math.exp(-dt / .30));
    this.fovVitesse = Math.round(clamp(this.fovSpeedSmooth, 0, 1.6) * 100);
    let accel = a.throttle * 56 * rampedSpeed
      - .00172 * a.speed * a.speed * induced
      - Math.sin(a.pitch) * 63;
    a.boost = boosting ? 1 : Math.max(0, a.boost - dt * 2.2);
    if (boosting) {
      a.energy = Math.max(0, a.energy - dt * (7 + a.stall * 5));
      accel += 30 * clamp(1 - (a.speed - 190) / 90, .25, 1); // rendement décroissant
    }
    // --- Nitro : réserve bornée, vidée par le boost, rechargée au vol calme.
    // Le burst (kick à l'appui) décroît vite ; la flamme suit le boost réel.
    const nitroBefore = this.nitro;
    if (boosting) this.nitro = Math.max(0, this.nitro - dt * this.nitroDrain);
    else this.nitro = Math.min(1, this.nitro + dt * this.nitroRegen * (a.stall < .2 ? 1 : .3));
    this.nitroSpent += (nitroBefore - this.nitro);
    const nitroEdge = boosting && !this.nitroPrev;
    this.nitroPrev = boosting;
    if (nitroEdge) this.nitroBurst = 1;
    else this.nitroBurst = Math.max(0, this.nitroBurst - dt * 2.6);
    // Flamme : cœur sèche à l'allumage (tau 0,05 s), traînée de flamme qui
    // garde le feu en douceur (tau ~0,55 s) — le moteur ne s'éteint pas
    // d'un tick à l'autre. Le dérapage, le tonneau ou un FRÔLEMENT
    // relancent le feu en plus du boost.
    const flameBoost = boosting ? (.72 + .28 * clamp(this.nitro, 0, 1)) : 0;
    const flameStunt = Math.max(this.barrelProgress ?? 0, this.derapage ?? 0) * .35;
    const flameTarget = Math.max(flameBoost, flameStunt);
    const flameCoreTau = flameTarget > (this.nitroFlame ?? 0) ? .05 : .3;
    this.nitroFlame = lerp(this.nitroFlame ?? 0, flameTarget,
      1 - Math.exp(-dt / flameCoreTau));
    // Traînée : suit le cœur en douceur (tau plus long quand il tombe) — le
    // filet de flammes reste visible après le pic du boost.
    const trailTarget = flameTarget;
    const trailTau = trailTarget > (this.nitroFlameTrail ?? 0) ? .06 : .55;
    this.nitroFlameTrail = lerp(this.nitroFlameTrail ?? 0, trailTarget,
      1 - Math.exp(-dt / trailTau));
    // Longueur du filet de flammes derrière l'appareil : gagne en vitesse
    // et en charge (G) — plus le pilotage est serré, plus le feu s'étire.
    const flameCharge = clamp(a.throttle, 0, 1) * .4 + Math.max(0, this.gLoad - 1) * .3;
    const flameLengthNudge = clamp((a.speed - 170) / 90, 0, 1) * .25;
    this.nitroFlameLength = clamp(
      (this.nitroFlameTrail * (0.85 + flameCharge + flameLengthNudge)
        + this.nitroBurst * .12), 0, 1);
    a.flame = this.nitroFlame;
    a.flameLength = this.nitroFlameLength;
    a.nitroFlameTrail = this.nitroFlameTrail;
    a.nitroKick = this.nitroBurst;
    a.speed = clamp(a.speed + accel * dt, 36, 262);
    // Flou hélice : poussée non linéaire (throttle^1.35) + vitesse + boost +
    // flamme de nitro ; plafonné pour ne jamais geler visuellement.
    this.propSpeed = Math.round(21 + Math.pow(clamp(a.throttle, 0, 1), 1.35) * 30
      + clamp(this.fovSpeedSmooth, 0, 1.6) * 22 + clamp(a.boost || 0, 0, 1) * 16
      + (this.nitroFlame ?? 0) * 20 + (this.nitroBurst ?? 0) * 14);
    a.propellerSpeed = this.propSpeed;
    // Flou d'hélice normalisé 0→1 : opacité du disque rotor lue directement,
    // plus de re-dérivation côté rendu (23 rad/s → 0, 81 rad/s → 1).
    a.propBlur = clamp((this.propSpeed - 23) / 58, 0, 1);
    // Secousse cockpit : turbulence + décrochage + poussée + nitro burst +
    // tonneau, lissée (tau 0,12 s) et plafonnée — l'image tremble au rythme du
    // grain de la matière d'air. 0 = stable, 1,8 = secoué à fond.
    const shakeTarget = clamp(turb * 1.6 + a.stall * 1.1 + a.boost * .35
      + Math.max(0, fovSpeedN - .6) * .4 + (this.nitroBurst ?? 0) * .45
      + (this.barrelProgress ?? 0) * .3
      + Math.abs((this.bankPose ?? 0) - a.roll) * .4, 0, 1.8);
    this.cockpitShake = lerp(this.cockpitShake ?? 0, shakeTarget, 1 - Math.exp(-dt / .12));
    a.cockpitShake = this.cockpitShake;
    a.energy = clamp(a.energy - dt * (1.05 + Math.abs(input.turn) * .55 + Math.max(0, a.pitch) * .7), 0, 100);

    // --- Décrochage : seuil qui monte avec le facteur de charge et le cabré.
    // Avertissement avant la perte de portance ; récupération en piquant.
    const prevStall = a.stall; // repère pour la reprise de décrochage
    a.stallSpeed = 74 * Math.sqrt(load) * (1 + Math.max(0, a.pitch) * .38);
    const margin = a.speed / a.stallSpeed;
    a.stallWarning = margin < 1.14;
    if (margin < 1) {
      a.stall = clamp(a.stall + dt * ((1 - margin) * 3.2 + Math.max(0, a.pitch) * .55), 0, 1);
      a.energy = clamp(a.energy - dt * a.stall * 2.4, 0, 100); // le cabré mange du carburant
    } else {
      const recover = a.pitch < -.08 ? 2.4 : 1.25; // piquer récupère vite, mais à coût
      const recoveryCost = a.pitch < -.08 ? 1.0 : .55;
      a.speed = clamp(a.speed - dt * 20 * recoveryCost, 36, 262);
      a.energy = clamp(a.energy - dt * (6 + a.stall * 4), 0, 100);
      a.stall = clamp(a.stall - dt * recover * clamp(margin - 1 + .25, .25, 1), 0, 1);
    }
    if (a.stall > .3 && this.stallWarnCooldown === 0 && a.stallWarning) {
      this.message = `DÉCROCHAGE · ${Math.round(a.speed * 1.26)} — PIQUE`;
      this.messageAge = 0;
      this.stallWarnCooldown = 3;
    }
    // Reprise du cabré : quand le décrochage cède, le pilote a gagné — flash de
    // reprise et filet de nitro, geste récompensé et visible.
    if (prevStall > .3 && a.stall < .08) {
      this.recoverFlash = Math.max(this.recoverFlash ?? 0, .6);
      this.lastStunt = 'REPRISE';
      this.noteStunt('REPRISE');
      this.nitro = Math.min(1, this.nitro + .2);
    }

    // Condensation des ailes : basse pression sous l'aile en virage serré
    // ou tangage haut — aile mouillée visible, signal d'effort réel. La vapeur
    // n'est pas symétrique : l'aile qui s'enfonce (celle du côté du roulis)
    // vaporise plus, le filet de vapeur lisse la différence sur ses deux
    // bords — l'effet d'aile mouillée lit la banque à l'œil.
    const loadFactor = 1 / Math.max(.42, Math.cos(a.roll));
    const wingAoA = Math.max(0, a.pitch) * .85 + a.stall * .35;
    const vaporCore = clamp((loadFactor - 1) * 1.4 + wingAoA * 1.15
        + Math.max(0, fovSpeedN - .3) * .45 + this.gust * .25, 0, 1);
    const vaporTarget = clamp(vaporCore * (1 + Math.abs(a.roll) * .55), 0, 1);
    const asymRoll = Math.abs(a.roll) * .75;
    const leftTarget = clamp(vaporTarget * (1 + Math.max(0, a.roll) * asymRoll), 0, 1);
    const rightTarget = clamp(vaporTarget * (1 + Math.max(0, -a.roll) * asymRoll), 0, 1);
    // Vapeur d'aile : montée rapide (tau ~0,18 s) dès ~1,1 G, effilochage lent
    // (tau ~1,1 s) — le nuage reste accroché à la pointe après l'effort, comme
    // un vrai filet de condensation derrière le saumon d'aile.
    const vaporTau = vaporTarget > this.wingVapor ? .18 : 1.1;
    this.wingVapor = lerp(this.wingVapor ?? 0, vaporTarget, 1 - Math.exp(-dt / vaporTau));
    const wingTauL = leftTarget > (this.wingVaporLeft ?? 0) ? .18 : 1.1;
    const wingTauR = rightTarget > (this.wingVaporRight ?? 0) ? .18 : 1.1;
    this.wingVaporLeft = lerp(this.wingVaporLeft ?? 0, leftTarget, 1 - Math.exp(-dt / wingTauL));
    this.wingVaporRight = lerp(this.wingVaporRight ?? 0, rightTarget, 1 - Math.exp(-dt / wingTauR));
    a.wingCondensation = this.wingVapor;
    a.wingCondensationLeft = this.wingVaporLeft;
    a.wingCondensationRight = this.wingVaporRight;
    // Longueur de traîne (m) derrière chaque pointe : plus l'effort est élevé,
    // plus le filet de vapeur s'étire dans le sillage.
    a.wingVaporLength = this.wingVapor * (7 + fovSpeedN * 12);
    // Traînée de vapeur : montée rapide (0,08 s) sous le G, dissipation lente
    // (0,9 s) derrière l'aile. Le sillage raconte le virage qui vient de passer.
    const condNow = a.wingCondensation;
    this.condensationLoad = Math.max(condNow, (this.condensationLoad ?? 0) - dt * .5);
    const tailTau = condNow > (this.condensationTail ?? 0) ? .08 : .9;
    this.condensationTail = lerp(this.condensationTail ?? 0,
      Math.max(condNow, this.condensationLoad), 1 - Math.exp(-dt / tailTau));
    // Buffet de décrochage : la came tremble quand la portance lâche.
    this.shakeG = clamp((this.shakeG ?? 0) + a.stall * .7, 0, 1);

    // --- Verticale : vy est un état (inertie), portance ∝ cos(roulis),
    // enfoncement en virage serré / basse vitesse / décrochage.
    const liftSink = (1 - Math.cos(a.roll)) * 17
      + Math.max(0, 105 - a.speed) * .16
      + a.stall * 30;
    const vyTarget = Math.sin(a.pitch) * a.speed * .7 - liftSink + this.windY;
    const vyTau = clamp(95 / Math.max(55, a.speed), .38, 1.15); // lourd à basse vitesse
    a.vy = lerp(a.vy, vyTarget, 1 - Math.exp(-dt / vyTau));
    a.vertical = a.vy;

    // Dérive latérale/longitudinale : le vent déplace la masse d'air,
    // l'appareil la rejoint avec retard (pas de téléportation latérale).
    const driftTau = clamp(150 / Math.max(60, a.speed), .65, 1.9);
    const slip = clamp(-a.yawRate * a.speed * .035, -6, 6); // dérapage en virage
    a.slip = slip;
    // Dérapage (DÉRAPAGE) : un dérapage soutenu dans le canyon vaut un
    // frôlement à combo, relançant la nitro et comptant dans le bestCombo.
    const derapTarget = clamp(Math.abs(slip) / 3.0, 0, 1);
    this.derapage = lerp(this.derapage ?? 0, derapTarget, 1 - Math.exp(-dt / .12));
    if (this.derapage > .5 && this.clearance < 17 && this.nearMissCooldown === 0
        && a.speed > 140 && this.impactCooldown === 0 && a.stall < .3) {
      this.derapageChain = this.nearMissTimer > 0 ? this.derapageChain + 1 : 1;
      const chainD = Math.min(5, this.derapageChain);
      const reward = Math.round((36 + this.derapage * 28 + clamp((a.speed - 140) / 100, 0, 1) * 20) * (1 + (chainD - 1) * .3) * this.stuntComboMul);
      this.score += reward; this.nitro = Math.min(1, this.nitro + .2);
      this.nearMisses++; this.nearMissTimer = 5; this.eventFlash = .45;
      this.lastStunt = 'DÉRAPAGE';
      this.noteStunt('DÉRAPAGE');
      this.recoverFlash = .25;
      this.message = `DÉRAPAGE ${chainD > 1 ? `×${chainD} ` : ''}· +${reward}`;
      this.messageAge = 0;
    } else { this.derapageChain = 0; }
    a.driftX = lerp(a.driftX, this.windX + slip, 1 - Math.exp(-dt / driftTau));
    a.driftZ = lerp(a.driftZ, this.windZ, 1 - Math.exp(-dt / driftTau));

    a.previousZ = a.z;
    const horiz = a.speed * Math.cos(a.pitch);
    a.vx = Math.sin(a.heading) * horiz + a.driftX;
    a.vz = Math.cos(a.heading) * horiz + a.driftZ;
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    a.z += a.vz * dt;
    a.distance += a.speed * dt;
    if (a.z < 12) a.z = 12;
    if (a.z > WORLD_LENGTH - 8) a.z = WORLD_LENGTH - 8;

    // --- Contacts : sévérité = vitesse normale d'impact + attitude.
    const floor = floorY(a.z);
    const left = canyonLeftEdge(a.z), right = canyonRightEdge(a.z);
    this.impactCooldown = Math.max(0, this.impactCooldown - dt);
    this.clearance = Math.min(a.x - left, right - a.x, a.y - floor);
    if (this.impactCooldown === 0 && this.respawnFlash <= 0) {
      if (a.y < floor + 5) this.crash('SOL');
      else if (a.x < left + 6) this.crash('PAROI', -1);
      else if (a.x > right - 6) this.crash('PAROI', 1);
    }
    if (this.mode !== 'flying') return;
    this.trackNearMiss(dt);

    this.checkRings();
    if (this.timeLeft <= 0) this.fail('TEMPS ÉCOULÉ');
    if (a.integrity <= 0) this.fail('APPAREIL PERDU');
    if (this.requiredTaken < this.mission.total && this.elapsed > this.mission.passiveSeconds) {
      const behind = this.mission.rings.find((ring) => !ring.collected && !ring.miss);
      if (behind && behind.z < a.z - 220) this.fail('COURSE PERDUE');
    }
  }

  // Frôlement paroi/sol : récompensé au minimum local de dégagement,
  // seulement vite, dans une bande lisible, avec anti-farm (cooldown+chaîne).
  trackNearMiss(dt) {
    const a = this.air;
    const c = this.clearance;
    if (c < this.minClearance) this.minClearance = c;
    const exited = c > 21 && this.minClearance < 21;
    if (exited) {
      const m = this.minClearance;
      this.minClearance = Infinity;
      if (m >= 6.5 && m <= 17 && a.speed > 148 && this.nearMissCooldown === 0
          && this.impactCooldown === 0 && a.stall < .3) {
        const proximity = clamp((17 - m) / 10.5, 0, 1);
        const speedRisk = clamp((a.speed - 148) / 95, 0, 1);
        this.nearMissChain = this.nearMissTimer > 0 ? this.nearMissChain + 1 : 1;
        this.nearMissTimer = 6;
        this.nearMisses++;
        const chain = Math.min(5, this.nearMissChain);
        const reward = Math.round((26 + proximity * 30 + speedRisk * 22) * (1 + (chain - 1) * .3) * this.stuntComboMul);
        this.score += reward;
        a.energy = clamp(a.energy + 3, 0, 100);
        this.nearMissCooldown = 2.6;
        this.eventFlash = 0.55;
        this.message = `FRÔLEMENT PAROI ${chain > 1 ? `×${chain} ` : ''}· +${reward}`;
        this.messageAge = 0;
      }
    }
  }

  checkRings() {
    const a = this.air;
    const rings = this.mission.rings;
    for (let i = 0; i < rings.length - 1; i++) {
      const ring = rings[i];
      if (ring.collected || ring.miss) continue;
      const dz = ring.z - a.z;
      if (dz < -12 && dz > -60) {
        const distance = Math.hypot(a.x - ring.x, a.y - ring.y);
        if (distance < ring.radius * .98) {
          ring.collected = true;
          this.ringsTaken++;
          if (ring.required) this.requiredTaken++;
          else this.bonusTaken++;
          const precise = distance < ring.radius * .34;
          if (precise) {
            this.precisionTaken++;
            this.combo++;
            this.bestCombo = Math.max(this.bestCombo, this.combo);
            this.noteStunt('ANNEAU PRÉCIS');
          } else {
            this.combo = 0;
          }
          ring.precision = precise;
          this.score += (ring.required ? 100 : 160) + (precise ? 50 + Math.min(100, this.combo * 10) : 0);
          a.energy = clamp(a.energy + 13, 0, 100);
          this.checkpoint = { x: ring.x, y: ring.y, z: ring.z, heading: a.heading };
          const kind = ring.required ? `ANNEAU ${String(this.requiredTaken).padStart(2, '0')}` : `BONUS ${String(this.bonusTaken).padStart(2, '0')}`;
          this.message = precise ? `${kind} · PRÉCIS ×${this.combo}` : `${kind} · +13 SOUFFLE`;
          this.messageAge = 0;
          this.sinceRing = 0;
          this.ringPressure = Math.max(0, this.ringPressure - .25);
        } else {
          ring.miss = true;
          this.missed++;
          this.combo = 0;
          const missRatio = distance / ring.radius;
          // Frôlement d'anneau : bande étroite, seulement vite et en contrôle.
          // La chaîne expire (6 s) au lieu de durer toute la manche.
          if (missRatio < 1.18 && a.speed > 138 && a.stall < .3 && this.nearMissCooldown === 0) {
            const proximity = clamp((1.18 - missRatio) / .18, 0, 1);
            const speedRisk = clamp((a.speed - 138) / 100, 0, 1);
            this.nearMissChain = this.nearMissTimer > 0 ? this.nearMissChain + 1 : 1;
            this.nearMissTimer = 6;
            this.nearMisses++;
            const chain = Math.min(5, this.nearMissChain);
            const reward = Math.round((30 + proximity * 32 + speedRisk * 20) * (1 + (chain - 1) * .3) * this.stuntComboMul);
            this.score += reward;
            a.energy = clamp(a.energy + 3, 0, 100);
            this.nearMissCooldown = 1.6;
            this.eventFlash = 0.4;
            this.lastStunt = 'FRÔLEMENT';
            this.noteStunt('FRÔLEMENT');
            this.message = `FRÔLEMENT ${chain > 1 ? `×${chain}` : ''} · +${reward}`;
          } else {
            this.message = 'ANNEAU MANQUÉ · COMBO PERDU';
            this.nearMissChain = 0;
            this.nearMissTimer = 0;
          }
          this.messageAge = 0;
        }
      }
    }
    if (this.requiredTaken >= this.mission.total) this.mission.gateUnlocked = true;
    const gate = rings[rings.length - 1];
    const crossedGate = gate.z >= Math.min(a.previousZ, a.z) - 18 && gate.z <= Math.max(a.previousZ, a.z) + 18;
    if (this.mission.gateUnlocked && !gate.collected && crossedGate) {
      gate.collected = true;
      this.finishCrossed = true;
      this.medal = this.sectorMedal();
      const clean = this.respawns === 0 ? 200 : 0;
      const medalBonus = this.medal === 'OR' ? 500 : this.medal === 'ARGENT' ? 260 : 100;
      this.score += 450 + clean + medalBonus + this.bestCombo * 25 + Math.round(this.timeLeft * 3) + Math.round(this.air.integrity * 5);
      this.mode = 'levelComplete';
    }
  }

  sectorMedal() {
    if (this.respawns === 0 && this.requiredTaken >= this.mission.total && this.precisionTaken >= this.mission.total && this.bonusTaken > 0) return 'OR';
    if (this.respawns === 0 && this.precisionTaken >= Math.ceil(this.mission.total * .55)) return 'ARGENT';
    return 'BRONZE';
  }

  bearingToNextRing() {
    const rings = this.mission?.rings ?? [];
    const gate = rings[rings.length - 1];
    const ring = this.mission?.gateUnlocked && gate && !gate.collected
      ? gate
      : rings.find((candidate) => !candidate.collected && !candidate.miss);
    if (!ring) return 0;
    const dx = ring.x - this.air.x, dz = ring.z - this.air.z;
    if (Math.abs(dz) < 1) return 0;
    return Math.atan2(Math.sin(Math.atan2(dx, dz) - this.air.heading), Math.cos(Math.atan2(dx, dz) - this.air.heading));
  }

  // Impact proportionnel : frotter doucement coûte peu et dévie,
  // percuter vite/à plat détruit. Aucun crash binaire injuste.
  crash(cause, side = 0) {
    const a = this.air;
    this.crashCause = cause;
    this.stuntStreak = 0;
    this.stuntComboMul = 1;
    this._lastStuntKind = '';
    this.combo = 0;
    this.nearMissChain = 0;
    this.nearMissTimer = 0;
    this.minClearance = Infinity;
    this.eventFlash = cause === 'PAROI' ? 0.9 : 0.7;

    if (cause === 'SOL') {
      const sink = Math.max(0, -a.vy);
      const graze = sink < 15 && a.pitch > -.2 && Math.abs(a.roll) < .7 && a.stall < .55;
      if (graze) {
        const damage = Math.round(5 + sink * .8 + Math.max(0, a.speed - 190) * .05);
        a.integrity = Math.max(0, a.integrity - damage);
        a.y = floorY(a.z) + 7;
        a.vy = Math.abs(a.vy) * .32 + 5;
        a.vertical = a.vy;
        a.pitch = Math.max(a.pitch, .07); a.pitchRate = Math.max(a.pitchRate, .25);
        a.speed *= .89;
        this.impactCooldown = .85;
        this.message = `FROTTEMENT SOL · -${damage}% · ${Math.round(a.integrity)}%`;
        this.messageAge = 0;
        if (a.integrity <= 0) this.fail('IMPACT · SOL');
        return;
      }
      const damage = Math.round(clamp(20 + sink * 1.15 + Math.max(0, -a.pitch) * 55
        + Math.max(0, a.speed - 200) * .12, 20, 78));
      a.integrity = Math.max(0, a.integrity - damage);
      this.impactCooldown = 1.2;
      if (a.integrity <= 0 || sink > 46) { this.fail('IMPACT · SOL'); return; }
      this.message = `SOL · -${damage}% · ${Math.round(a.integrity)}%`;
    } else { // PAROI, side=-1 gauche / +1 droite
      const vn = Math.abs(a.vx); // vitesse normale à la paroi
      const graze = vn < 42 && a.stall < .55;
      if (graze) {
        const damage = Math.round(1 + vn * .12 + Math.max(0, a.speed - 200) * .04);
        a.integrity = Math.max(0, a.integrity - damage);
        a.x = side < 0 ? canyonLeftEdge(a.z) + 12 : canyonRightEdge(a.z) - 12;
        a.driftX = -side * Math.max(4, Math.abs(a.driftX) * .4); // rebond lisible
        a.heading -= side * .22; // déviation vers le centre
        a.rollRate -= side * .55;
        a.speed *= .9;
        this.impactCooldown = 1.1;
        this.message = `FROTTEMENT PAROI · -${damage}% · ${Math.round(a.integrity)}%`;
        this.messageAge = 0;
        if (a.integrity <= 0) this.fail('IMPACT · PAROI');
        return;
      }
      this.wallHits++;
      const damage = Math.round(clamp(8 + vn * .22 + Math.max(0, a.speed - 195) * .05, 8, 30));
      a.integrity = Math.max(0, a.integrity - damage);
      this.impactCooldown = 1.2;
      if (this.wallHits >= 4 || a.integrity <= 0 || vn > 135) {
        this.eventFlash = 1.2;
        this.fail(`PAROI ×${this.wallHits} · CRASH`);
        return;
      }
      this.message = `PAROI ${this.wallHits}/4 · -${damage}% · ${Math.round(a.integrity)}%`;
    }
    this.messageAge = 0;
    if (this.mode === 'flying') this.respawn();
  }

  respawn() {
    const cp = this.checkpoint;
    this.respawns++;
    const a = this.air;
    a.x = cp.x;
    a.y = cp.y;
    a.z = Math.max(12, cp.z - 24);
    a.previousZ = a.z;
    a.heading = cp.heading ?? a.heading;
    a.pitch = .04; a.roll = 0;
    a.pitchRate = 0; a.rollRate = 0; a.yawRate = 0;
    a.vx = 0; a.vy = 0; a.vz = 0; a.vertical = 0;
    a.driftX = 0; a.driftZ = 0;
    a.bankInput = 0; a.pitchInput = 0;
    a.speed = 130; // vitesse de reprise fixe et sûre, pas héritée du crash
    a.throttle = Math.max(a.throttle, .68);
    a.boost = 0;
    a.stall = 0; a.stallWarning = false;
    this.windX = 0; this.windY = 0; this.windZ = 0; this.gust = 0;
    this.clearance = Infinity; this.minClearance = Infinity;
    this.nearMissCooldown = 2; // pas de frôlement offert à la reprise
    this.stuntStreak = 0;
    this._lastStuntKind = '';
    this.stuntComboMul = 1;
    this.respawnFlash = 1.15;
    this.score = Math.max(0, this.score - 60);
    this.timeLeft = Math.max(0, this.timeLeft - 3);
    this.message = `${this.message || this.crashCause} · REPRISE -3 S`;
    this.messageAge = 0;
  }

  fail(reason) {
    if (this.mode !== 'flying') return;
    this.crashCause = reason;
    this.mode = 'failed';
  }

  telemetry() {
    const a = this.air;
    return {
      alt: Math.max(0, Math.round(a.y - floorY(a.z))),
      speed: Math.round(a.speed * 1.26),
      heading: formatHeading(a.heading),
      bank: Math.round((a.roll ?? 0) * 57),
      bankPoseDeg: Math.round((this.bankPose ?? 0) * 57),
      gLoad: Math.round((this.gLoad ?? 1) * 10) / 10,
      shakeG: Math.round((this.shakeG ?? 0) * 100),
      condensationTail: Math.round((this.condensationTail ?? 0) * 100),
      propBlur: Math.round((a.propBlur ?? 0) * 100),
      peakBankDeg: Math.round((this.peakBank || 0) * 57),
      bankCue: +(this.bankCue ?? 0).toFixed(2),
      wingVaporLength: +(a.wingVaporLength ?? 0).toFixed(1),
      shake: +(this.cockpitShake ?? 0).toFixed(2),
      fovVitesse: this.fovVitesse ?? 0,
      nitro: Math.round((this.nitro ?? 1) * 100),
      nitroFlame: Math.round((this.nitroFlame ?? 0) * 100),
      nitroBurst: Math.round((this.nitroBurst ?? 0) * 100),
      nitroSpent: +(this.nitroSpent ?? 0).toFixed(2),
      barrelRolls: this.barrelRolls ?? 0,
      barrelProgress: Math.round((this.barrelProgress ?? 0) * 100),
      cameraRoll: +(this.cameraRoll ?? 0).toFixed(2),
      derapage: Math.round((this.derapage ?? 0) * 100),
      slip: +(a.slip ?? 0).toFixed(2),
      nitroFlameTrail: Math.round((this.nitroFlameTrail ?? 0) * 100),
      nitroFlameLength: Math.round((this.nitroFlameLength ?? 0) * 100),
      wingVaporLeft: Math.round((this.wingVaporLeft ?? 0) * 100),
      wingVaporRight: Math.round((this.wingVaporRight ?? 0) * 100),
      wingCondensationLeft: Math.round((a.wingCondensationLeft ?? 0) * 100),
      wingCondensationRight: Math.round((a.wingCondensationRight ?? 0) * 100),
      stuntStreak: this.stuntStreak ?? 0,
      bestStuntStreak: this.bestStuntStreak ?? 0,
      stuntComboMul: +(this.stuntComboMul ?? 1).toFixed(2),
      lastStunt: this.lastStunt || '',
      stuntT: +(this.stuntT ?? 0).toFixed(2),
      recoverFlash: Math.round((this.recoverFlash ?? 0) * 100),
      condensationAile: Math.round((a.wingCondensation ?? 0) * 100),
      propSpeed: this.propSpeed ?? 23,
      rings: this.ringsTaken,
      ringsRequired: this.requiredTaken,
      bonus: this.bonusTaken,
      precision: this.precisionTaken,
      combo: this.combo,
      bestCombo: this.bestCombo,
      total: this.mission?.total ?? 0,
      time: Math.max(0, this.timeLeft),
    };
  }
}

export { DEG };
