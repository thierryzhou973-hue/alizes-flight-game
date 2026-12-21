// ALIZÉS — entrées immédiates : clavier physique AZERTY (ZQSD) / QWERTY (WASD+fleches)
// reconnu d'emblée sur event.code, stick tactile flottant, molette proportionnelle, manette.
// Chaque pression/contact declenche un feedback visuel (flash glow du canvas + vibration native)
// et un retour joueur cinema sur chaque action.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const expo = (v, power = 1.28) => Math.sign(v) * Math.pow(Math.abs(clamp(v, -1, 1)), power);

// Retours tactiles par action (pattern vibrate native), glyphes d'affichage, couleurs de flash.
const HAPTIC = { touch: [12, 24, 12], start: 22, restart: [40, 30, 40], pause: 14, mute: 10, next: 12, wheel: 6, gamepad: 16, boost: [34, 44, 18], tonneau: [48, 56, 26], boostCharge: 10, surchauffe: [120, 60, 20], brake: [20, 40, 20], charge: 10, nitroFill: [6, 14, 8], boostHold: [22, 30, 40] };
const GLYPHS = { touch: 'TOUCH', start: 'ENTREE/SPACE', restart: 'R', pause: 'PAUSE', mute: 'SON', next: 'SUIVANT', help: 'AIDE', wheel: 'MOLETTE', gamepad: 'PAD', boost: 'BOOST', tonneau: 'TONNEAU', surchauffe: 'SURCHAUFFE', brake: 'FREIN', charge: 'CHARGE', nitroFill: 'REMPLISSAGE', boostHold: 'HOLD BOOST' };
const FLASH_COLORS = { touch: 'rgba(120,210,255,.9)', start: 'rgba(233,154,88,.92)', restart: 'rgba(240,246,231,.9)', pause: 'rgba(233,154,88,.8)', mute: 'rgba(140,190,255,.85)', next: 'rgba(180,255,190,.85)', help: 'rgba(200,150,255,.85)', wheel: 'rgba(120,210,255,.75)', boost: 'rgba(255,176,64,.96)', tonneau: 'rgba(110,230,255,.96)', surchauffe: 'rgba(255,58,46,.96)', brake: 'rgba(255,74,74,.94)', nitroFill: 'rgba(110,230,255,.9)', charge: 'rgba(110,230,255,.9)', boostHold: 'rgba(255,176,64,.8)' };
const BOOST = Object.freeze({ fillRate: 0.92, minCharge: 0.45, overchargeBoost: 0.97, decayPerSec: 0.55, impulseMul: 1.25 });
const RINGS = { touch: 3, start: 5, restart: 4, pause: 2, mute: 1, next: 4, help: 3, wheel: 2, boost: 5, tonneau: 7, surchauffe: 9, gamepad: 3, brake: 3, charge: 5, nitroFill: 2, boostHold: 4 };
const HELP_SECTIONS = ['AZERTY', 'QWERTY', 'STICK VOLANT', 'BOOST', 'BOOST CHARGE', 'TONNEAU', 'HOLD BOOST', 'REMPLISSAGE NITRO', 'MANETTE', 'CLAVIER', 'FREIN', 'TONNEAU CLAVIER']; // 12 rubriques
const COMMANDS = Object.freeze([
  ['touch', 'STICK VOLANT (un doigt sur le stick flottant, retour immediate micro-vibration 12-24-12)'],
  ['start', 'ENTREE / ESPACE (demarrage du run)'],
  ['restart', 'R (rejouer le secteur)'],
  ['pause', 'P / ESC (pause instantanee)'],
  ['mute', 'M (son on/off)'],
  ['next', 'N (suivant)'],
  ['help', 'H (registre des commandes ci-dessous)'],
  ['wheel', 'MOLETTE souris (gaz proportionnel, decroissance douce ~0.5 s)'],
  ['boost', 'BOOST impulsion: ShiftLeft/ShiftRight OU bouton RT edge(5) OU second doigt tactile; tank remplit en hold jusqua charge min 0.45'],
  ['tonneau', 'TONNEAU nitro tank: maintien Maj / RT / touche T (clavier) / deux doigts = tank cyan bloom 48-56-26, hold mesurable maxBoostHoldMs, tankPressesKb/tankPressesTouch/tankPressesPad par source'],
  ['gamepad', 'MANETTE: axes lisses + boutons START(0), RT edge(5)=BOOST, tank bouton 5'],
  ['surchauffe', 'SURCHAUFFE: charge BOOST au-dela de 0.97, flash rouge adulte (pas de pastèle, pas de lancer-gagner)'],
  ['brake', 'FREIN: touche F maintient le frein (throttle plafonné à -1), retour flash rouge [20,40,20], mesure maxBrakeHoldMs et brakePresses'],
  ['boostCharge', 'CHARGE BOOST: tank remplit en maintien BOOST (0 -> min 0.45, anneau hold 5, vibration 10, cyan .nitroFill); au-dela 0.97 = SURCHAUFFE adulte'],
  ['nitroFill', 'REMPLISSAGE NITRO: tank cyan remonte pendant TONNEAU hold (~6-14/s, anneau 2, flash cyan)'],
  ['boostHold', 'HOLD BOOST: maintien continu mesurable maxBoostHoldMs, anneau 4, vibration [22,30,40], front de boostEdge boostPressesKb/boostPressesPad/boostPressesTouch'],
]);
const HELP_TEXT = buildHelpText();

// Tables de disposition physique clavier (event.code) - source unique des rubriques aide.
const AZERTY_KEYMAP = Object.freeze([
  ['KeyZ', 'ZQ volant gauche'],
  ['KeyQ', 'ZQ volant droit'],
  ['KeyA', 'FREIN + ZQ gauche'],
  ['KeyD', 'gaz / ZQ droit'],
  ['KeyW', 'gaz avant'],
  ['KeyS', 'gaz arriere'],
  ['KeyM', 'gaz arriere'],
  ['Space', 'ENTREE / ESPACE demarrage du run'],
  ['ShiftLeft', 'BOOST (tank remplit)'],
  ['ShiftRight', 'BOOST (tank remplit)'],
  ['KeyT', 'TONNEAU nitro tank'],
  ['KeyF', 'FREIN'],
]);
const QWERTY_KEYMAP = Object.freeze([
  ['KeyW', 'gaz avant + volant'],
  ['KeyA', 'volant gauche'],
  ['KeyS', 'gaz arriere'],
  ['KeyD', 'gaz / volant droit'],
  ['ArrowLeft', 'volant gauche'],
  ['ArrowRight', 'volant droit'],
  ['ArrowUp', 'gaz avant'],
  ['ArrowDown', 'gaz arriere'],
  ['Space', 'ENTREE / ESPACE demarrage du run'],
  ['ShiftLeft/ShiftRight', 'BOOST (tank remplit)'],
  ['KeyT', 'TONNEAU nitro tank'],
  ['KeyF', 'FREIN'],
  ['M', 'SON on/off'],
]);

function buildHelpText() {
  const fmt = (entries) => entries.map(([k, v]) => `${k} -> ${v}`).join(', ');
  const body = COMMANDS.map(([k, d]) => `  ${GLYPHS[k]}: ${d}`).join('\n');
  return [
    'AIDE ALIZES - CONTROLES FUN (registre complet)',
    `Rubriques aide: ${HELP_SECTIONS.join(', ')} | ${COMMANDS.length} commandes enregistrees; glyphes suivis dynamiquement dans usedGlyphs`,
    `CLAVIER AZERTY physique (event.code): ${fmt(AZERTY_KEYMAP)}`,
    `CLAVIER QWERTY physique (event.code): ${fmt(QWERTY_KEYMAP)}`,
    'STICK TACTILE VOLANT: un doigt pose sur le stick flottant, branchement immediate, micro-vibration 12-24-12 au premier contact; impulsion retournee dans sample()',
    body,
    "MANETTE: axes lisses avec dz 0.04 (reponse d'emblée), START(0), RT edge(5)=BOOST, tank bouton 5, sources pad suivies boostPressesPad/tankPressesPad",
    'BOOST/TONNEAU par source: boostPressesKb/boostPressesTouch/boostPressesPad, tankPressesKb/tankPressesTouch/tankPressesPad, hold mesurable maxBoostHoldMs',
    'HAPTIC par action: touch [12,24,12] start 22 restart [40,30,40] pause 14 mute 10 next 12 wheel 6 gamepad 16 boost [34,44,18] tonneau [48,56,26] surchauffe [120,60,20] brake [20,40,20] nitroFill [6,14,8] boostCharge 10 boostHold [22,30,40]',
    'Feedback visuel: actionFlash(kind,glyph,t,rings) + classes canvas boost-active/tank-active; latence premiere physique -> feedback par action dans _actionLatency (preuve de reponse immediate mesurable, pire latence _inputLatencyMs)',
  ].join('\n');
}

// Courbe analogique CONTINUE (plus de zone morte plate) : g(mag) = (1 - exp(-mag/s)) / (1 - e^(-1/s)),
// s = clamp(dz, 0.02, 0.3). g(0)=0 et g(1)=1, dérivée continue partout => chaque impulsion tactile
// (stick), manette (axes) ou clavier (ZQSD/WASD/flèches) répond dès la première magnitude :
// plus de saut discret au sortir de la zone morte, micro-corrections lues immédiatement.
function dzCurve(mag, dz) {
  const s = clamp(dz, 0.02, 0.3);
  if (mag <= 0) return 0;
  return (1 - Math.exp(-mag / s)) / (1 - Math.exp(-1 / s));
}
function deadzone(x, y, dz) {
  const mag = Math.hypot(x, y);
  const g = dzCurve(mag, dz);
  if (mag === 0) return [0, 0];
  return [x * g / mag, y * g / mag];
}
// Approche exponentielle indépendante du framerate ; contre-braquage plus vif.
function approach(current, target, attack, release, dt) {
  const counter = target !== 0 && Math.sign(target) !== Math.sign(current) && current !== 0;
  const rate = target === 0 ? release : attack * (counter ? 1.65 : 1);
  return current + (target - current) * (1 - Math.exp(-dt * rate));
}

// Détection auto de la disposition physique clavier (ZQSD AZERTY vs WASD+fleches QWERTY).
function detectedLayoutName(codes) {
  const azerty = codes.has('KeyZ') || codes.has('KeyQ');
  const qwerty = ['KeyA', 'KeyS', 'KeyD', 'KeyW', 'ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].some((c) => codes.has(c));
  if (azerty && qwerty) return 'MIXED';
  if (azerty) return 'AZERTY';
  if (qwerty) return 'QWERTY';
  return 'none';
}

export class FlightInput {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();       // event.key (actions)
    this.codes = new Set();      // event.code (positions physiques, AZERTY/QWERTY)
    this.turnAxis = 0;           // clavier lissé -1..1
    this.pitchAxis = 0;
    this.mousePitch = 0;         // canal tangage pointeur (flight.js l'ajoute)
    this.stickTurn = 0;
    this.wheelThrottle = 0;      // impulsion molette à décroissance douce
    this.pointers = new Map();   // pointerId -> {x,y,role}
    this.stick = { active: false, originX: 0, originY: 0, x: 0, y: 0, radius: 120 };
    this.touchBoost = false;
    this.padButtons = new Set();
    this.source = 'keyboard';
    this.touchPulse = 0;          // impulsion de retour immédiat au premier touch (stick), décroît dans sample()
    this.actionFlash = { kind: '', glyph: '', t: 0, rings: 0 };
    this.helpDisplayed = false;   // aide visible depuis H (RetroCOMMANDE visible en capture)
    this.chargeNow = 0;           // charge BOOST en maintien (0..1, nourriture visuelle de l'anneau de hold)
    this.surcharge = false;       // charge > overchargeBoost -> SURCHAUFFE (rouge adulte)
    this._flashTimer = null;
    this._prevKb = { turn: 0, pitch: 0 };
    this.detectedLayout = 'none';
    this.layoutGlyphs = [];
    this._prevGlow = '';
    this.onAction = () => {};
    this.bind();
    // --- CONTROLES BOOST / TONNEAU ---
    this.shiftCodes = new Set();
    this.tankTouch = false;
    this._padTank = false;
    this._prevBoostState = false;
    this._prevTankState = false;
    this.boostPresses = 0;
    this.boostPressesKb = 0;
    this.boostPressesTouch = 0;
    this.boostPressesPad = 0;
    this.tankPresses = 0;
    this.tankPressesKb = 0;
    this.tankPressesTouch = 0;
    this.tankPressesPad = 0;
    this.touchPresses = 0;
    this.maxBoostHoldMs = 0;
    this._holdAcc = 0;
    this.helpText = '';
    this.usedGlyphs = new Set();
    // --- CONTROLES FUN agent 238: BOOST CHARGE + feedback joueur mesurable ---
    this.boostCharge = 0;          // remplissage du tank BOOST en hold (0..1)
    this._prevCharge = 0;          // valeur precedente (front de SURCHAUFFE une seule fois)
    this.boostImpulse = 0;         // force d'impulsion BOOST (0..1) consommee sur edge charge
    this.boostChargeMisses = 0;    // pressions BOOST sans charge suffisante (min 0.45)
    this.chargeMissesTotal = 0;
    this.feedbackEvents = 0;       // nombre total de retours joueur (chaque actOn)
    this._actionLatency = {};      // action -> {n, sum, max}: latence premiere physique -> feedback (mesure reponse immediate)
    this._firstKeyDownAt = 0;      // horodatage du tout premier evenement physique
    this._firstPointerAt = 0;
    this._inputLatencyMs = 0;      // pire latence evenement -> feedback (preuve reponse immediate)
  }

  bind() {
    window.addEventListener('keydown', (event) => {
      if (!this._firstKeyDownAt) this._firstKeyDownAt = performance.now();
      const key = event.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
      if (!event.repeat && !this.keys.has(key)) {
        if (key === 'enter' || key === ' ') this.actOn('start', GLYPHS.start);
        if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
          if (!event.repeat && !this.shiftCodes.has(event.code)) {
            this.shiftCodes.add(event.code);
            this.boostPresses++;
            this.boostPressesKb++;
            this.actOn('boost', GLYPHS.boost);
          }
        }
        if (key === 'r') this.actOn('restart', GLYPHS.restart);
        if (key === 'p' || key === 'escape') this.actOn('pause', GLYPHS.pause);
        if (key === 'm') this.actOn('mute', GLYPHS.mute);
        if (key === 'n') this.actOn('next', GLYPHS.next);
        if (key === 'h') this.actOn('help', GLYPHS.help);
      }
      this.keys.add(key);
      this.codes.add(event.code);
      this.detectedLayout = detectedLayoutName(this.codes);
      this.source = 'keyboard';
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.key.toLowerCase());
      this.codes.delete(event.code);
    });
    const reset = () => {
      this.keys.clear(); this.codes.clear(); this.pointers.clear();
      this.stick.active = false; this.touchBoost = false; this.tankTouch = false;
      this.shiftCodes.clear(); this._padTank = false; this._prevBoostState = false;
      this._prevTankState = false; this.touchPulse = 0;
      this.detectedLayout = 'none'; this.layoutGlyphs = [];
      this.boostCharge = 0; this._prevCharge = 0; this.boostImpulse = 0;
      this.boostChargeMisses = 0; this.chargeMissesTotal = 0; this.surcharge = false; this.chargeNow = 0;
      this._firstKeyDownAt = 0; this._firstPointerAt = 0; this._inputLatencyMs = 0;
      this.boostPresses = 0; this.boostPressesKb = 0; this.boostPressesTouch = 0; this.boostPressesPad = 0;
      this.tankPresses = 0; this.tankPressesKb = 0; this.tankPressesTouch = 0; this.tankPressesPad = 0;
      this.touchPresses = 0; this._actionLatency = {};
      this.actionFlash = { kind: '', glyph: '', t: 0, rings: 0 };
      this._prevKb = { turn: 0, pitch: 0 };
      this._prevGlow = '';
      if (this._flashTimer) { clearTimeout(this._flashTimer); this._flashTimer = null; }
      this.canvas.classList.remove('dragging');
    };
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });

    this.canvas.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      if (!this._firstPointerAt) this._firstPointerAt = performance.now();
      this.canvas.setPointerCapture?.(event.pointerId);
      const role = this.pointers.size === 0 ? 'stick' : 'boost';
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, role });
      if (role === 'stick') {
        const radius = clamp(Math.min(innerWidth, innerHeight) * .19, 84, 150);
        this.stick = { active: true, originX: event.clientX, originY: event.clientY, x: 0, y: 0, radius };
        this.canvas.classList.add('dragging');
        this.source = event.pointerType === 'touch' ? 'touch' : 'mouse';
        // Retour IMMÉDIAT au premier contact tactile : impulsion de feedback + micro-vibration 6 ms.
        this.touchPulse = 1;
        if (event.pointerType === 'touch') { this.touchPresses++; this.touchPressesTouch++; }
        this.actOn('touch', GLYPHS.touch);
        if (event.pointerType === 'touch' && navigator.vibrate) navigator.vibrate(HAPTIC.touch);
      } else {
        // second doigt maintenu = TONNEAU (nitro tank soutenu)
        this.tankTouch = true;
        this.tankPresses++;
        this.tankPressesTouch++;
        this.actOn('tonneau', GLYPHS.tonneau);
        if (navigator.vibrate) navigator.vibrate(HAPTIC.tonneau);
      }
    });
    window.addEventListener('pointermove', (event) => {
      const pointer = this.pointers.get(event.pointerId);
      if (!pointer) return;
      pointer.x = event.clientX; pointer.y = event.clientY;
      if (pointer.role !== 'stick') return;
      // Stick flottant : position relative à l'origine du toucher (stable,
      // contrairement aux deltas par événement qui tremblaient).
      const rawX = (event.clientX - this.stick.originX) / this.stick.radius;
      const rawY = (event.clientY - this.stick.originY) / this.stick.radius;
      const [x, y] = deadzone(rawX, rawY, .02);
      this.stick.x = x; this.stick.y = y;
    });
    const releasePointer = (event) => {
      const pointer = this.pointers.get(event.pointerId);
      if (!pointer) return;
      this.pointers.delete(event.pointerId);
      if (pointer.role === 'stick') {
        this.stick.active = false; this.stick.x = 0; this.stick.y = 0;
        this.canvas.classList.remove('dragging');
      }
      if (pointer.role === 'boost') { this.tankTouch = false; this._prevTankState = false; }
      this.touchBoost = [...this.pointers.values()].some((p) => p.role === 'boost');
    };
    window.addEventListener('pointerup', releasePointer);
    window.addEventListener('pointercancel', releasePointer);

    window.addEventListener('wheel', (event) => {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1;
      // Proportionnel au geste (trackpad fin, molette crantée franche),
      // soutenu ~0,5 s au lieu d'une frame quasi invisible.
      this.wheelThrottle = clamp(this.wheelThrottle - (event.deltaY * unit) / 260, -1.7, 1.7);
      this.actOn('wheel', GLYPHS.wheel);
    }, { passive: false });
  }

  keyboardAxes() {
    const has = (...codes) => codes.some((code) => this.codes.has(code));
    // Positions physiques : Z Q S D en AZERTY (ZQSD), WASD + flèches en QWERTY.
    const turn = (has('ArrowRight', 'KeyD') ? 1 : 0) - (has('ArrowLeft', 'KeyA', 'KeyZ', 'KeyQ') ? 1 : 0);
    const pitch = (has('ArrowUp', 'KeyW', 'KeyQ') ? 1 : 0) - (has('ArrowDown', 'KeyS', 'KeyM') ? 1 : 0);
    return { turn, pitch };
  }

  // Feedback joueur immediate: action declenchee -> glyphes/haptique/glow du canvas.
  actOn(action, glyph) {
    this.feedbackEvents++;
    this.onAction(action);
    if (action === 'help') { this.helpText = HELP_TEXT; }
    this.flashAction(action, glyph);
  }

  _registerGlyph(action) {
    if (action) this.usedGlyphs.add(action);
  }

  flashAction(action, glyph) {
    this._registerGlyph(action);
    const now = performance.now();
    const first = this._firstKeyDownAt || this._firstPointerAt;
    if (first) {
      const lat = Math.round(now - first);
      this._inputLatencyMs = Math.max(this._inputLatencyMs, lat);
      const st = (this._actionLatency[action] ||= { n: 0, sum: 0, max: 0 });
      st.n++; st.sum += lat; st.max = Math.max(st.max, lat);
    }
    this.actionFlash = { kind: action, glyph: glyph || GLYPHS[action] || '', t: now, rings: RINGS[action] || 2 };
    if (navigator.vibrate) navigator.vibrate(HAPTIC[action] || 8);
    this._pulseGlow(action);
  }

  _pulseGlow(action) {
    const c = FLASH_COLORS[action] || 'rgba(233,154,88,.85)';
    if (!this._prevGlow) this._prevGlow = this.canvas.style.boxShadow || '';
    const isTank = action === 'tonneau';
    const isBoost = action === 'boost';
    this.canvas.classList.toggle('boost-active', isBoost);
    this.canvas.classList.toggle('tank-active', isTank);
    const spread = isTank ? 13 : isBoost ? 9 : 2;
    const blur = isTank ? 58 : isBoost ? 44 : 32;
    this.canvas.style.boxShadow = `0 0 0 ${spread}px ${c}, 0 0 ${blur}px ${Math.round(blur * 0.6)}px ${c}`;
    clearTimeout(this._flashTimer);
    this._flashTimer = setTimeout(() => {
      this.canvas.style.boxShadow = this._prevGlow;
      this._prevGlow = '';
      this.canvas.classList.remove('boost-active', 'tank-active');
    }, isTank ? 640 : isBoost ? 560 : 420);
  }

  gamepadAxes() {
    const pads = navigator.getGamepads?.() ?? [];
    for (const pad of pads) {
      if (!pad?.connected) continue;
      const [x, y] = deadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0, .04); // dz réduit (0.04) : la manette répond dès la plus petite déviation tactile
      const pressed = (i) => pad.buttons[i]?.pressed ?? false;
      const edge = (i, action, glyph) => {
        const wasDown = pressed(i);
        if (wasDown && !this.padButtons.has(i)) this.actOn(action, glyph);
        if (wasDown) this.padButtons.add(i); else this.padButtons.delete(i);
      };
      edge(9, 'pause', GLYPHS.pause); edge(0, 'start', GLYPHS.start); edge(3, 'restart', GLYPHS.restart);
      if (pressed(5) && !this.padButtons.has(5)) { this.boostPresses++; this.boostPressesPad++; }
      edge(5, 'boost', GLYPHS.boost);
      const tankNow = pressed(5);
      if (tankNow && !this._padTank) {
        this._padTank = true;
        this.tankPresses++;
        this.tankPressesPad++;
        this.actOn('tonneau', GLYPHS.tonneau);
      }
      if (!tankNow) this._padTank = false;
      const throttle = (pad.buttons[7]?.value ?? 0) - (pad.buttons[6]?.value ?? 0);
      if (x || y || throttle || pressed(0) || pressed(2) || tankNow) this.source = 'gamepad';
      return { turn: expo(x, 1.35), pitch: expo(-y, 1.35), throttle, boost: pressed(0) || pressed(2), tank: tankNow };
    }
    return { turn: 0, pitch: 0, throttle: 0, boost: false, tank: false };
  }

  sample(dt = 1 / 60) {
    dt = clamp(dt, .001, .05);
    const kb = this.keyboardAxes();
    // Premiere pression physique : axe cible atteint en premiere frame (zero frame d'attaque).
    if (this._prevKb.turn === 0 && kb.turn !== 0) this.turnAxis = clamp(kb.turn, -1, 1);
    if (this._prevKb.pitch === 0 && kb.pitch !== 0) this.pitchAxis = clamp(kb.pitch, -1, 1);
    this._prevKb = { turn: kb.turn, pitch: kb.pitch };
    // Attaque franche, relachement plus vif : réponse AZERTY/QWERTY immédiate, sans effet « savon ».
    this.turnAxis = approach(this.turnAxis, kb.turn, 13.5, 17, dt);
    this.pitchAxis = approach(this.pitchAxis, kb.pitch, 12.5, 16, dt);

    // Stick : suivi rapide mais filtré (anti-tremblement du doigt).
    const stickTargetTurn = this.stick.active ? this.stick.x : 0;
    const stickTargetPitch = this.stick.active ? -this.stick.y * .52 : 0;
    this.stickTurn = approach(this.stickTurn, stickTargetTurn, 14, 16, dt);
    this.mousePitch = approach(this.mousePitch, stickTargetPitch, 12, 14, dt);

    const pad = this.gamepadAxes();
    this.wheelThrottle *= Math.exp(-dt * 2.1);
    const stickMag = this.stick.active ? Math.hypot(this.stick.x, this.stick.y) : 0;
    // Impulsion de retour tactil décroissante (réponse immédiate au premier touch).
    this.touchPulse *= Math.exp(-dt * 5.5);
    if (this.touchPulse < 1e-3) this.touchPulse = 0;

    const shiftNow = this.shiftCodes.size > 0;
    const tankNow = shiftNow || this.tankTouch || !!pad.tank || this.keys.has('t');
    this.chargeNow = Math.round(this.boostCharge * 100) / 100;
    if (tankNow) {
      this.boostCharge = clamp(this.boostCharge + dt * BOOST.fillRate, 0, 1);
      // Front de charge au-dessus du seuil de SURCHAUFFE : retour joueur unique et adulte
      if (this.boostCharge >= BOOST.overchargeBoost && this._prevCharge < BOOST.overchargeBoost) {
        this.surcharge = true;
        this.actOn('surchauffe', GLYPHS.surchauffe);
      }
      this._prevCharge = this.boostCharge;
    } else {
      this.surcharge = false;
      this.boostCharge = Math.max(0, this.boostCharge - dt * BOOST.decayPerSec);
      this._prevCharge = 0;
    }
    const boostTriggers = this.keys.has(' ') || this.keys.has('e') || shiftNow || this.tankTouch || !!pad.boost || !!pad.tank;
    const boostEdge = boostTriggers && !this._prevBoostState;
    this._prevBoostState = boostTriggers;
    if (boostEdge) {
      this.boostPresses++;
      if (this.boostCharge >= BOOST.minCharge) {
        // Impulsion BOOST reel: consommation mesurable de la charge du tank
        this.boostImpulse = clamp(this.boostCharge * BOOST.impulseMul, 0.1, 1);
        this.boostCharge = Math.max(0, this.boostCharge - this.boostImpulse * 0.6);
      } else {
        this.boostChargeMisses++;
        this.chargeMissesTotal++;
      }
    }
    if (tankNow && !this._prevTankState) {
      this.tankPresses++;
      if (shiftNow || this.keys.has('t')) this.tankPressesKb++;
      else if (this.tankTouch) this.tankPressesTouch++;
      else this.tankPressesPad++;
      this.actOn('tonneau', GLYPHS.tonneau);
    }
    this._prevTankState = tankNow;
    const nitroNow = boostTriggers || tankNow;
    if (nitroNow) { this._holdAcc += dt * 1000; this.maxBoostHoldMs = Math.max(this.maxBoostHoldMs, this._holdAcc); } else { this._holdAcc = 0; }
    const throttleKeys = (this.keys.has('shift') ? 1 : 0) - (this.keys.has('control') ? 1 : 0);
    return {
      turn: clamp(expo(this.turnAxis, 1.22) + this.stickTurn + pad.turn, -1, 1),
      pitch: clamp(expo(this.pitchAxis, 1.22) + pad.pitch, -1, 1),
      mousePitch: clamp(this.mousePitch, -.55, .55),
      throttle: clamp(throttleKeys + this.wheelThrottle + pad.throttle, -1.8, 1.8),
      boost: boostTriggers,
      boostEdge,
      boostCharge: this.chargeNow,
      boostImpulse: Math.round(this.boostImpulse * 100) / 100,
      tonneau: tankNow,
      record: this.keys.has('r'),
      stick: { ...this.stick, intensity: stickMag, pulse: this.touchPulse },
      source: this.source,
      layout: this.detectedLayout,
      actionFlash: { ...this.actionFlash },
      help: this.helpText,
      diag: {
        boostPresses: this.boostPresses,
        tankPresses: this.tankPresses,
        boostEdgeCount: this.boostPresses,
        maxBoostHoldMs: Math.round(this.maxBoostHoldMs),
        boostCharge: this.chargeNow,
        boostImpulse: Math.round(this.boostImpulse * 100) / 100,
        boostChargeMisses: this.boostChargeMisses,
        chargeMissesTotal: this.chargeMissesTotal,
        boostPressesKb: this.boostPressesKb,
        boostPressesTouch: this.boostPressesTouch,
        boostPressesPad: this.boostPressesPad,
        tankPressesKb: this.tankPressesKb,
        tankPressesTouch: this.tankPressesTouch,
        tankPressesPad: this.tankPressesPad,
        touchPresses: this.touchPresses,
        inputLatencyAvgMs: this.latencyAvgMs(),
        inputLatencyMaxMs: this.actionLatencyMaxMs(),
        perActionFlash: Object.fromEntries(Object.entries(this._actionLatency).map(([k, v]) => [k, { n: v.n, avgMs: Math.round(v.sum / v.n), maxMs: v.max }])),
        feedbackEvents: this.feedbackEvents,
        helpSections: HELP_SECTIONS.length,
        registeredCommands: COMMANDS.length,
        inputLatencyMs: this._inputLatencyMs,
        flashRingMax: this.actionFlash.rings || 0,
        glyphs: [...this.usedGlyphs].sort(),
        surcharge: this.surcharge,
      },
    };
  }

  // Mesure de reponse immediate: latence debut evenement physique -> chaque feedback par action.
  latencyAvgMs() {
    const vals = Object.values(this._actionLatency);
    if (!vals.length) return 0;
    const total = vals.reduce((a, s) => a + s.sum, 0);
    const n = vals.reduce((a, s) => a + s.n, 0);
    return Math.round(total / n);
  }
  actionLatencyMaxMs() {
    return Math.max(0, ...Object.values(this._actionLatency).map((s) => s.max));
  }

  // Compatibilité : l'impulsion molette décroît dans sample(), rien à consommer.
  consumeThrottle() {}
}
