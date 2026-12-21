// ALIZÉS — paysage sonore 100 % procédural (WebAudio, aucun asset externe).
// Moteur selon régime, vent selon vitesse, anneau, near-miss, alarme, crash,
// musique de tension légère. API compatible : ensure/update/ring/bonus/
// impact/crash/gate/toggleMute (+ nearMiss/alarm pour branchement futur).
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
const PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51];

export class CockpitAudio {
  constructor() {
    this.context = null;
    this.muted = false;
    this.engine = null;
    this.wind = null;
    this.gain = null; // master (compat)
    this.combo = 0;
    this.lastRingAt = -10;
    this.lastAlarmAt = -10;
    this.lastParamAt = 0;
    this.duckUntil = 0;
    this.nearMissChain = 0;
    this.lastNearMissAt = -10;
    this.lastChainStingAt = -10;
    this.lastStallAt = -10;
    this.situation = 'cruising';
    this.music = { step: 0, nextAt: 0, intensity: 0, flying: false };
    this.state = { speed: 0, throttle: 0, boost: 0, energy: 100 };
  }

  ensure() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume().catch(() => {});
      return this.context;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const c = new AC();
    this.context = c;

    // Master -> compresseur doux (évite l'écrêtage quand tout se superpose).
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 24; comp.ratio.value = 6;
    comp.attack.value = .004; comp.release.value = .24;
    comp.connect(c.destination);
    this.gain = c.createGain();
    this.gain.gain.value = this.muted ? 0 : .9;
    this.gain.connect(comp);

    const bus = (v) => { const g = c.createGain(); g.gain.value = v; g.connect(this.gain); return g; };
    this.engineBus = bus(.8);
    this.windBus = bus(.8);
    this.sfxBus = bus(.9);
    this.musicBus = bus(.5);

    // Réverbération générée (impulsion bruit décroissant) pour les carillons.
    const verb = c.createConvolver();
    const len = Math.floor(c.sampleRate * 1.4);
    const imp = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = imp.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    verb.buffer = imp;
    this.verbIn = c.createGain(); this.verbIn.gain.value = .35;
    const verbOut = c.createGain(); verbOut.gain.value = .5;
    this.verbIn.connect(verb); verb.connect(verbOut); verbOut.connect(this.gain);

    // Écho rythmique léger pour la musique (3/8 de temps à ~100 BPM).
    const delay = c.createDelay(1); delay.delayTime.value = .34;
    const fb = c.createGain(); fb.gain.value = .32;
    const wet = c.createGain(); wet.gain.value = .22;
    this.echoIn = c.createGain(); this.echoIn.gain.value = 1;
    this.echoIn.connect(delay); delay.connect(fb); fb.connect(delay);
    delay.connect(wet); wet.connect(this.musicBus);

    this.noiseBuffer = this.makeNoise(2);
    this.startEngine();
    this.startWind();
    this.music.nextAt = c.currentTime + .1;
    if (c.state === 'suspended') c.resume().catch(() => {});
    return c;
  }

  makeNoise(seconds) {
    const c = this.context;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
    const d = buf.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < d.length; i++) {
      const white = Math.random() * 2 - 1;
      brown = (brown + .02 * white) / 1.02;
      d[i] = white * .55 + brown * 2.4; // blanc + brun : souffle plein, pas agressif
    }
    return buf;
  }

  noiseLoop(dest, type, freq, q) {
    const c = this.context;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer; src.loop = true;
    src.playbackRate.value = .9 + Math.random() * .2;
    const filter = c.createBiquadFilter();
    filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
    const g = c.createGain(); g.gain.value = 0;
    src.connect(filter); filter.connect(g); g.connect(dest);
    src.start(c.currentTime, Math.random() * 1.5);
    return { src, filter, gain: g };
  }

  panner(value) {
    const c = this.context;
    if (!c.createStereoPanner) return null;
    const p = c.createStereoPanner(); p.pan.value = value; return p;
  }

  startEngine() {
    const c = this.context;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420; filter.Q.value = 1.1;
    const g = c.createGain(); g.gain.value = 0;
    filter.connect(g); g.connect(this.engineBus);
    const mk = (type, freq, vol, detune = 0) => {
      const o = c.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = detune;
      const og = c.createGain(); og.gain.value = vol;
      o.connect(og); og.connect(filter); o.start();
      return { osc: o, gain: og };
    };
    // Fondamentale dents de scie + sous-octave + harmonique désaccordée :
    // le régime s'entend comme une vraie montée en tours, pas un bip.
    const main = mk('sawtooth', 96, .5);
    const sub = mk('sine', 48, .85);
    const harm = mk('square', 192, .12, 7);
    // Souffle turbine (bruit passe-bande aigu, suit le régime).
    const turbine = this.noiseLoop(this.engineBus, 'bandpass', 1400, 2.2);
    // Rumble boost + sifflement d'air forcé.
    const boostOsc = mk('triangle', 54, 0);
    const boostHiss = this.noiseLoop(this.engineBus, 'highpass', 2600, .7);
    // Crachotement quand l'énergie est basse : LFO sur le gain moteur.
    const sputter = c.createOscillator(); sputter.frequency.value = 11;
    const sputterDepth = c.createGain(); sputterDepth.gain.value = 0;
    sputter.connect(sputterDepth); sputterDepth.connect(g.gain); sputter.start();
    this.engine = { main, sub, harm, boostOsc, boostRush: null, filter, gain: g, turbine, boostHiss, sputterDepth };
  }

  startWind() {
    // Deux couches de vent décorrélées, panoramique lent opposé : largeur stéréo.
    const layers = [-0.55, 0.55, 0].map((pan) => {
      const p = this.panner(pan);
      const layer = this.noiseLoop(p || this.windBus, pan === 0 ? 'lowpass' : 'bandpass', pan === 0 ? 300 : 700, pan === 0 ? .4 : .5);
      if (p) p.connect(this.windBus);
      const lfo = this.context.createOscillator();
      lfo.frequency.value = .07 + Math.random() * .05;
      const depth = this.context.createGain(); depth.gain.value = p ? .22 : 0;
      if (p) { lfo.connect(depth); depth.connect(p.pan); }
      lfo.start();
      return layer;
    });
    const whistle = this.noiseLoop(this.windBus, 'bandpass', 2400, 6); // sifflement haute vitesse
    this.wind = { layers, whistle };
  }

  update(speed, throttle, flying, boosting = 0, energy = 100) {
    if (!this.context || !this.engine) return;
    const c = this.context, now = c.currentTime;
    speed = clamp(speed, 0, 280); throttle = clamp(throttle, 0, 1);
    boosting = clamp(boosting, 0, 1); energy = clamp(energy, 0, 100);
    this.state = { speed, throttle, boost: boosting, energy };
    // Pression de jeu : enchaînement de near-miss avec décrochage à 2,5 s.
    if (this.nearMissChain > 0 && (this.lastNearMissAt < 0 || now - this.lastNearMissAt > 2.5)) {
      this.nearMissChain = 0;
      this.lastNearMissAt = -10;
    }
    const recentPressure = this.lastNearMissAt > 0 && now - this.lastNearMissAt < 3 ? Math.min(this.nearMissChain || 1, 4) : 0;
    this.music.flying = !!flying;
    this.music.intensity = flying
      ? clamp(.25 + throttle * .35 + (speed / 280) * .3 + boosting * .25 + (energy < 25 ? .2 : 0) + recentPressure * .06, 0, 1)
      : .12;
    this.scheduleMusic(now);

    // Alarme auto : énergie critique (ou décrochage imminent vitesse < 66).
    // Difficulté équilibrée : la pression d'enchaînement serre l'écho de l'alarme,
    // et le vol serein ne déclenche plus l'alarme toutes les 1,7 s.
    if (flying && (energy < 15 || speed < 66)) {
      const cd = (energy < 8 ? .8 : 2.2) / (1 + recentPressure * .25);
      if (now - this.lastAlarmAt > Math.max(.6, cd)) {
        this.alarm();
      }
    }
    if (now - this.lastParamAt < .03) return; // paramètres à ~33 Hz, suffisant et léger
    this.lastParamAt = now;
    const duck = now < this.duckUntil ? .25 : 1;
    const rpm = flying ? .25 + throttle * .75 : .12; // régime 0..1
    const f0 = 62 + rpm * 128 + boosting * 22;
    const set = (p, v, t = .09) => p.setTargetAtTime(v, now, t);
    const e = this.engine;
    set(e.main.osc.frequency, f0); set(e.sub.osc.frequency, f0 / 2);
    set(e.harm.osc.frequency, f0 * 2.005);
    set(e.filter.frequency, 300 + rpm * 1500 + boosting * 700, .12);
    set(e.gain.gain, (flying ? .028 + rpm * .05 : .012) * duck, .15);
    set(e.turbine.filter.frequency, 900 + rpm * 2400, .15);
    set(e.turbine.gain.gain, flying ? .004 + rpm * .02 : .0015, .2);
    set(e.boostOsc.osc.frequency, 50 + boosting * 34, .1);
    set(e.boostOsc.gain.gain, flying ? boosting * .5 : 0, .08);
    set(e.boostHiss.gain.gain, flying ? boosting * .035 : 0, .1);
    set(e.sputterDepth.gain, flying && energy < 18 ? (18 - energy) / 18 * .02 : 0, .3);

    // Variété situationnelle : le cockpit se sent différent selon la situation.
    const boostSit = flying && boosting > .5;
    const stallSit = flying && energy < 12;
    this.situation = boostSit ? 'boost' : stallSit ? 'stalling' : 'cruising';
    this.music.intensity = clamp(this.music.intensity + (boostSit ? .12 : 0) + (stallSit ? .2 : 0), 0, 1);
    if (stallSit && now - this.lastStallAt > 1.0) { this.lastStallAt = now; this.stallSituation(); }
    if (boostSit && !e.boostRush) this.startBoostRush();
    else if (!boostSit && e.boostRush) this.stopBoostRush();
    if (stallSit) this.duck(.2);

    // Vent : gain ~ vitesse², filtre qui s'ouvre, sifflement au-delà de ~190.
    const v = clamp(speed / 268, 0, 1);
    const windGain = flying ? .012 + v * v * .16 : .006;
    for (const layer of this.wind.layers) {
      set(layer.gain.gain, windGain, .25);
      set(layer.filter.frequency, 380 + v * 2100, .2);
      set(layer.filter.Q, .45 + v * .8, .3);
    }
    set(this.wind.whistle.gain.gain, flying ? clamp((speed - 185) / 85, 0, 1) * .028 : 0, .3);
    set(this.wind.whistle.filter.frequency, 1900 + v * 1500, .25);
  }

  // --- Musique de tension procédurale : pulsation grave + pincements épars.
  scheduleMusic(now) {
    const m = this.music;
    if (now < this.duckUntil) { m.nextAt = Math.max(m.nextAt, now + .05); return; }
    const bpm = 88 + m.intensity * 40;
    const stepDur = 60 / bpm / 2; // croches
    if (m.nextAt < now - .25) m.nextAt = now + .05; // rattrapage après pause/onglet
    while (m.nextAt < now + .14) {
      this.playStep(m.step, m.nextAt, stepDur);
      m.step = (m.step + 1) % 64;
      m.nextAt += stepDur;
    }
  }

  playStep(step, t, stepDur) {
    const m = this.music, inten = m.intensity;
    const roots = [55, 55, 43.65, 49]; // La, La, Fa, Sol (mineur tendu)
    const root = roots[Math.floor(step / 16) % 4];
    if (step % 2 === 0) { // pulsation basse sur les temps
      const accent = step % 8 === 0;
      this.note(root, t, stepDur * 1.7, 'triangle', (accent ? .16 : .1) * (.4 + inten), this.musicBus);
      if (inten > .55) this.note(root * 2, t, stepDur, 'sine', .035, this.musicBus);
    }
    if (step % 16 === 0) { // nappe sombre en début de mesure
      this.note(root * 4, t, stepDur * 15, 'sine', .016 + inten * .014, this.musicBus, root * 4 * 1.003);
      this.note(root * 6, t, stepDur * 15, 'sine', .008 + inten * .008, this.musicBus);
    }
    // Pincements pentatoniques déterministes, d'autant plus denses que ça chauffe.
    const pattern = [0, -1, 2, -1, 4, -1, 3, 2, 0, -1, 5, -1, 4, 3, 2, -1];
    const idx = pattern[step % 16];
    if (m.flying && idx >= 0 && inten > .38 && (step % 4 !== 2 || inten > .7)) {
      const freq = PENTA[idx % PENTA.length] * (root > 50 ? 1 : .891);
      this.note(freq, t, .5, 'triangle', .028 + inten * .03, this.echoIn);
    }
    if (m.flying && inten > .75 && step % 2 === 1) { // tic-tac de tension
      this.noiseHit(t, .03, 'highpass', 5200, 5200, .012, 1);
    }
  }

  note(freq, t, dur, type, vol, dest, slideTo = null) {
    const c = this.context;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + .012);
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(dest || this.sfxBus);
    o.start(t); o.stop(t + dur + .05);
  }

  tone(frequency, duration = .16, type = 'triangle', volume = .1, delay = 0, slideTo = null) {
    if (this.muted) return;
    const c = this.ensure(); if (!c) return;
    this.note(frequency, c.currentTime + delay, duration, type, volume, this.sfxBus,
      slideTo ?? Math.max(55, frequency * .72));
  }

  noiseHit(t, dur, type, f0, f1, vol, q = .8, panFrom = null, panTo = null) {
    const c = this.context;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuffer; src.loop = true;
    src.playbackRate.value = .85 + Math.random() * .3;
    const filter = c.createBiquadFilter();
    filter.type = type; filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(30, f0), t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(.04, dur * .25));
    g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    src.connect(filter); filter.connect(g);
    const p = panFrom === null ? null : this.panner(panFrom);
    if (p) {
      p.pan.setValueAtTime(panFrom, t);
      p.pan.linearRampToValueAtTime(panTo ?? -panFrom, t + dur);
      g.connect(p); p.connect(this.sfxBus);
    } else g.connect(this.sfxBus);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + .05);
  }

  duck(seconds) {
    const c = this.context; if (!c) return;
    const now = c.currentTime;
    this.duckUntil = Math.max(this.duckUntil, now + seconds);
    const g = this.musicBus.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(.12, now, .03);
    g.setTargetAtTime(.5, now + seconds, .35);
  }

  chime(freq, vol = .14, delay = 0) {
    const c = this.ensure(); if (!c || this.muted) return;
    const t = c.currentTime + delay;
    // Partiels inharmoniques de cloche + envoi réverbération.
    [[1, 1, .9], [2.76, .35, .45], [5.4, .12, .22]].forEach(([mult, amp, dur]) => {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = freq * mult;
      const g = c.createGain();
      g.gain.setValueAtTime(vol * amp, t);
      g.gain.exponentialRampToValueAtTime(.0001, t + dur);
      o.connect(g); g.connect(this.sfxBus); g.connect(this.verbIn);
      o.start(t); o.stop(t + dur + .05);
    });
  }

  ring() {
    const c = this.ensure(); if (!c) return;
    const now = c.currentTime;
    this.combo = now - this.lastRingAt < 4 ? Math.min(this.combo + 1, PENTA.length - 1) : 0;
    this.lastRingAt = now;
    const base = PENTA[this.combo]; // chaque anneau enchaîné monte d'un degré
    this.chime(base, .15);
    this.chime(base * 1.5, .07, .07);
    this.noiseHit(now, .28, 'bandpass', 900, 2600, .05, 1.4); // souffle de traversée
    this.duck(.35);
  }

  bonus() {
    this.chime(783.99, .13); this.chime(1046.5, .11, .08); this.chime(1567.98, .08, .16);
  }

  chainSting(t, chain) {
    const c = this.context;
    // Arpège pentagone montant : chaque 3 near-miss = situation enchaînement de danger.
    const base = PENTA[(chain - 1) % PENTA.length];
    const notes = [base, base * 1.26, base * 1.5, base * 1.9];
    notes.forEach((f, i) => this.note(f, t + i * .09, .24, 'square', .02 + .016 * Math.min(chain, 5), this.musicBus));
    this.duck(.3);
  }

  stallSituation() {
    const c = this.context; if (!c) return;
    const now = c.currentTime;
    // Situation stall : grondement grave + effondrement de la musique.
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(48, now);
    const g = c.createGain(); g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(.12, now + .05);
    g.gain.exponentialRampToValueAtTime(.0001, now + .8);
    o.connect(g); g.connect(this.musicBus); o.start(now); o.stop(now + .85);
    this.duck(.6);
  }

  startBoostRush() {
    const c = this.context; if (!c || !this.engine) return;
    const src = c.createBufferSource(); src.buffer = this.noiseBuffer; src.loop = true;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = .9;
    const g = c.createGain(); g.gain.value = 0;
    src.connect(f); f.connect(g); g.connect(this.engineBus);
    const lfo = c.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = .5;
    const lg = c.createGain(); lg.gain.value = .012;
    lfo.connect(lg); lg.connect(g.gain); src.start(); lfo.start();
    this.engine.boostRush = { src, gain: g };
  }

  stopBoostRush() {
    const e = this.engine;
    if (e && e.boostRush) { try { e.boostRush.src.stop(); } catch (err) {} e.boostRush = null; }
  }

  gate() {
    [392, 523.25, 659.25, 783.99].forEach((f, i) => this.chime(f, .13, i * .11));
    const c = this.context;
    if (c) this.noiseHit(c.currentTime, .7, 'bandpass', 600, 3200, .06, 1.2);
  }

  nearMiss(chain = 1) {
    const c = this.ensure(); if (!c || this.muted) return;
    const now = c.currentTime;
    const side = Math.random() < .5 ? -1 : 1;
    // Enchaînement persistant : chaque near-miss alimente la pression de jeu.
    this.nearMissChain = clamp((this.nearMissChain || 0) + 1, 0, 8);
    this.lastNearMissAt = now;
    const chainEff = Math.max(1, this.nearMissChain) * Math.max(1, chain || 1);
    // Feedback grandit avec la pression réelle (équilibrage : plus on zig-zague,
    // plus l'enveloppe sonore traduit le danger — sans jamais masquer le vent).
    const power = clamp(.55 + chainEff * .09, .55, 1.8);
    // Whoosh stéréo qui traverse la tête + glissement Doppler.
    this.noiseHit(now, .42, 'bandpass', 420, 500, .16 * power, 1.6, side * .9, -side * .9);
    this.noiseHit(now + .1, .3, 'bandpass', 2600, 700, .09 * power, 2.4, side * .6, -side * .9);
    this.tone(920 * power, .34, 'sine', .035, 0, 480);
    // Pression cumulée : chaque enchaînement de 3 near-miss déclenche un arpège
    // carillon de danger qui élève la musique (situation enchaînement proche).
    if (this.nearMissChain >= 3 && this.nearMissChain % 3 === 0 && now - this.lastChainStingAt > 3) {
      this.lastChainStingAt = now;
      this.chainSting(now, this.nearMissChain);
    }
  }

  alarm() {
    const c = this.context; if (!c || this.muted) return;
    const now = c.currentTime;
    this.lastAlarmAt = now;
    const pressure = Math.min(this.nearMissChain, 6) / 6;
    // Escalade de la situation critique : l'alarme monte avec la pression,
    // et la musique s'effondre plus longtemps sur une énergie critique.
    this.tone(880 * (1 + pressure * .3), .12, 'square', .045 + pressure * .025, 0, 880 * .85);
    this.tone(659.25 * (1 + pressure * .3), .16, 'square', .045 + pressure * .025, .17, 659.25 * .85);
    if (this.state.energy < 8) this.duck(.55);
  }

  impact() {
    const c = this.ensure(); if (!c) return;
    const now = c.currentTime;
    this.noiseHit(now, .4, 'lowpass', 1600, 120, .34, .7);
    this.tone(64, .42, 'sine', .3, 0, 34);
    this.tone(1244, .18, 'square', .03, .02, 830); // tôle qui vibre
    this.duck(.7);
  }

  crash() {
    const c = this.ensure(); if (!c) return;
    const now = c.currentTime;
    this.noiseHit(now, 1.1, 'lowpass', 4200, 70, .5, .6);
    this.noiseHit(now + .08, .7, 'bandpass', 900, 180, .22, 1.1);
    this.tone(82, .9, 'sawtooth', .22, 0, 28);
    this.tone(49, 1.1, 'sine', .34, 0, 24);
    [587, 932, 1479].forEach((f, i) => this.tone(f, .3, 'square', .035, .03 + i * .05, f * .6));
    this.duck(1.6); // moteur et musique s'effondrent, puis reviennent
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.gain && this.context) {
      this.gain.gain.setTargetAtTime(this.muted ? 0 : .9, this.context.currentTime, .04);
    }
    return this.muted;
  }
}
