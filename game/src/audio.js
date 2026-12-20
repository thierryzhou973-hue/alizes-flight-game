// Small synthesized soundscape: no audio files, no network, no samples.
export class CockpitAudio {
  constructor() {
    this.context = null;
    this.muted = false;
    this.engine = null;
    this.wind = null;
    this.gain = null;
  }

  ensure() {
    if (this.context) return this.context;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    const context = new AC();
    this.context = context;
    this.gain = context.createGain();
    this.gain.gain.value = .17;
    this.gain.connect(context.destination);
    this.startEngine();
    return context;
  }

  startEngine() {
    const c = this.context;
    const engine = c.createOscillator();
    const engineGain = c.createGain();
    const filter = c.createBiquadFilter();
    engine.type = 'sawtooth';
    engine.frequency.value = 122;
    filter.type = 'lowpass';
    filter.frequency.value = 470;
    engineGain.gain.value = .035;
    engine.connect(filter); filter.connect(engineGain); engineGain.connect(this.gain);
    engine.start();
    this.engine = { oscillator: engine, gain: engineGain, filter };

    const bufferSize = c.sampleRate * 2;
    const buffer = c.createBuffer(1, bufferSize, c.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = last * .985 + white * .015;
      data[i] = last * 2.1;
    }
    const wind = c.createBufferSource();
    const windGain = c.createGain();
    const windFilter = c.createBiquadFilter();
    wind.buffer = buffer; wind.loop = true;
    windFilter.type = 'bandpass'; windFilter.frequency.value = 880; windFilter.Q.value = .45;
    windGain.gain.value = .055;
    wind.connect(windFilter); windFilter.connect(windGain); windGain.connect(this.gain);
    wind.start();
    this.wind = { gain: windGain, filter: windFilter };
  }

  update(speed, throttle, flying) {
    if (!this.context || !this.engine) return;
    const now = this.context.currentTime;
    const pitch = 88 + throttle * 84 + speed * .18;
    this.engine.oscillator.frequency.setTargetAtTime(pitch, now, .08);
    this.engine.filter.frequency.setTargetAtTime(310 + throttle * 900, now, .12);
    this.engine.gain.gain.setTargetAtTime(flying ? .018 + throttle * .027 : .006, now, .2);
    this.wind.gain.gain.setTargetAtTime(flying ? .018 + speed / 4200 : .005, now, .3);
    this.wind.filter.frequency.setTargetAtTime(420 + speed * 3.4, now, .2);
  }

  tone(frequency, duration = .16, type = 'triangle', volume = .1) {
    if (this.muted) return;
    const c = this.ensure();
    if (!c) return;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, c.currentTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(55, frequency * .72), c.currentTime + duration);
    g.gain.setValueAtTime(volume, c.currentTime);
    g.gain.exponentialRampToValueAtTime(.0001, c.currentTime + duration);
    osc.connect(g); g.connect(this.gain);
    osc.start(); osc.stop(c.currentTime + duration + .02);
  }

  ring() {
    this.tone(620, .2, 'sine', .12);
    setTimeout(() => this.tone(930, .15, 'sine', .075), 65);
  }

  crash() {
    this.tone(72, .38, 'sawtooth', .17);
  }

  gate() {
    [380, 520, 760, 950].forEach((freq, i) => setTimeout(() => this.tone(freq, .24, 'triangle', .1), i * 90));
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.gain) this.gain.gain.value = this.muted ? 0 : .17;
    return this.muted;
  }
}
