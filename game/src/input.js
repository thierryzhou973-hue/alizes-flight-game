export class FlightInput {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.turn = 0;
    this.pitch = 0;
    this.throttle = 0;
    this.mousePitch = 0;
    this.dragging = false;
    this.dragX = 0;
    this.dragY = 0;
    this.pointerPitch = 0;
    this.onAction = () => {};
    this.bind();
  }

  bind() {
    window.addEventListener('keydown', (event) => {
      const key = event.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
      if (!this.keys.has(key)) {
        if (key === 'enter' || key === ' ') this.onAction('start');
        if (key === 'r') this.onAction('restart');
        if (key === 'p' || key === 'escape') this.onAction('pause');
        if (key === 'm') this.onAction('mute');
        if (key === 'n') this.onAction('next');
        if (key === 'h') this.onAction('help');
      }
      this.keys.add(key);
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    this.canvas.addEventListener('pointerdown', (event) => {
      this.dragging = true;
      this.dragX = event.clientX;
      this.dragY = event.clientY;
      this.pointerPitch = 0;
      this.canvas.classList.add('dragging');
      this.canvas.setPointerCapture?.(event.pointerId);
      this.onAction('touch');
    });
    window.addEventListener('pointermove', (event) => {
      if (!this.dragging) return;
      const dx = event.clientX - this.dragX;
      const dy = event.clientY - this.dragY;
      this.dragX = event.clientX;
      this.dragY = event.clientY;
      this.mousePitch = Math.max(-.7, Math.min(.7, this.mousePitch - dy / 260));
      this.dragTurn = Math.max(-1, Math.min(1, dx / 150));
    });
    window.addEventListener('pointerup', () => {
      this.dragging = false;
      this.mousePitch = 0;
      this.dragTurn = 0;
      this.canvas.classList.remove('dragging');
    });
    window.addEventListener('wheel', (event) => {
      event.preventDefault();
      this.throttle += event.deltaY > 0 ? -.12 : .12;
      this.throttle = Math.max(-1, Math.min(1, this.throttle));
      this.onAction('wheel');
    }, { passive: false });
  }

  sample() {
    const left = this.keys.has('arrowleft') || this.keys.has('q');
    const right = this.keys.has('arrowright') || this.keys.has('d');
    const up = this.keys.has('arrowup') || this.keys.has('w');
    const down = this.keys.has('arrowdown') || this.keys.has('s');
    const keyboardTurn = (right ? 1 : 0) - (left ? 1 : 0);
    const keyboardPitch = (up ? 1 : 0) - (down ? 1 : 0);
    const drag = this.dragging ? this.dragTurn ?? 0 : 0;
    const pitch = keyboardPitch + (this.dragging ? this.mousePitch : 0);
    const throttleRate = (this.keys.has('shift') ? 1 : 0) - (this.keys.has('control') ? 1 : 0);
    const boost = this.keys.has(' ') || this.keys.has('e');
    return {
      turn: Math.max(-1, Math.min(1, keyboardTurn + drag)),
      pitch: Math.max(-1, Math.min(1, pitch)),
      mousePitch: this.mousePitch,
      throttle: throttleRate + this.throttle,
      boost,
      record: this.keys.has('r'),
    };
  }

  consumeThrottle() {
    this.throttle = 0;
  }
}
