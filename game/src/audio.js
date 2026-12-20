// Procedural audio (ALIZÉS v7): engine, wind, one-shots.
export class AudioEngine {
  constructor() {
    this.ready = false;
    this.muted = false;
    this.speed = 0.5;
    this.boosting = false;
  }

  start() {
    if (this.ready) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ac = new Ctx();
    this.ac = ac;
    this.master = ac.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ac.destination);

    this.engGain = ac.createGain();
    this.engGain.gain.value = 0;
    this.engFilter = ac.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 420;
    this.engFilter.Q.value = 6;
    this.engFilter.connect(this.engGain);
    this.engGain.connect(this.master);

    this.oscA = ac.createOscillator();
    this.oscA.type = 'sawtooth';
    this.oscA.frequency.value = 62;
    this.oscB = ac.createOscillator();
    this.oscB.type = 'square';
    this.oscB.frequency.value = 93;
    const bGain = ac.createGain();
    bGain.gain.value = 0.24;
    this.oscA.connect(this.engFilter);
    this.oscB.connect(bGain);
    bGain.connect(this.engFilter);
    this.oscA.start();
    this.oscB.start();

    const len = 2 * ac.sampleRate;
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      last = 0.98 * last + 0.02 * white;
      data[i] = last * 3.2;
    }
    this.noiseBuf = buf;
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    this.windFilter = ac.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700;
    this.windFilter.Q.value = 0.7;
    this.windGain = ac.createGain();
    this.windGain.gain.value = 0;
    src.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    src.start();

    this.ready = true;
    this.engGain.gain.linearRampToValueAtTime(0.16, ac.currentTime + 1.2);
    this.windGain.gain.linearRampToValueAtTime(0.05, ac.currentTime + 1.6);
  }

  resume() {
    if (this.ac && this.ac.state === 'suspended') this.ac.resume();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  setFlight(ratio, boosting) {
    if (!this.ready) return;
    const t = this.ac.currentTime;
    const r = Math.max(0.2, Math.min(2, ratio));
    this.oscA.frequency.setTargetAtTime(52 + r * 34, t, 0.12);
    this.oscB.frequency.setTargetAtTime(78 + r * 52, t, 0.12);
    this.engFilter.frequency.setTargetAtTime(300 + r * 620 + (boosting ? 400 : 0), t, 0.1);
    this.windFilter.frequency.setTargetAtTime(420 + r * 520, t, 0.15);
    this.windGain.gain.setTargetAtTime(0.03 + r * 0.035 + (boosting ? 0.03 : 0), t, 0.15);
  }

  setIdle() {
    if (!this.ready) return;
    const t = this.ac.currentTime;
    this.oscA.frequency.setTargetAtTime(44, t, 0.3);
    this.oscB.frequency.setTargetAtTime(66, t, 0.3);
    this.windGain.gain.setTargetAtTime(0.012, t, 0.4);
  }

  blip(freq, dur = 0.12, type = 'sine', gain = 0.18, slide = 0) {
    if (!this.ready || this.muted) return;
    const ac = this.ac;
    const t = ac.currentTime;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise(dur = 0.3, gain = 0.22, freq = 900, type = 'bandpass') {
    if (!this.ready || this.muted) return;
    const ac = this.ac;
    const t = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(80, freq * 0.25), t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  ring(gold = false) {
    const base = gold ? 660 : 520;
    this.blip(base, 0.16, 'sine', 0.16, 120);
    setTimeout(() => this.blip(base * 1.5, 0.18, 'sine', 0.12, 80), 55);
  }

  graze() { this.blip(1180, 0.07, 'triangle', 0.09, -260); }

  hit() {
    this.noise(0.42, 0.3, 1100, 'lowpass');
    this.blip(92, 0.32, 'sawtooth', 0.2, -40);
  }

  // --- SFX ------------------------------------------------------------
  star() {
    this.blip(880, 0.1, 'sine', 0.14, 320);
    setTimeout(() => this.blip(1320, 0.14, 'sine', 0.11, 160), 60);
  }

  gate() {
    this.blip(440, 0.14, 'square', 0.1, 220);
    setTimeout(() => this.blip(660, 0.18, 'triangle', 0.12, 180), 70);
  }

  barrel() { this.noise(0.5, 0.16, 2400, 'bandpass'); }

  hull() {
    this.noise(0.55, 0.34, 700, 'lowpass');
    this.blip(70, 0.4, 'sawtooth', 0.24, -30);
  }

  objective() {
    [523, 659, 784].forEach((f, i) => setTimeout(() => this.blip(f, 0.22, 'sine', 0.13), i * 90));
  }

  ui(up = true) { this.blip(up ? 620 : 420, 0.09, 'triangle', 0.12, up ? 120 : -90); }

  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.blip(f, 0.3, 'sine', 0.13), i * 110));
  }
}
