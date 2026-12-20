import {
  WORLD_LENGTH, centerX, floorY, canyonLeftEdge, canyonRightEdge,
  clamp, lerp, turnTo, formatHeading,
} from './world.js';
import { createMission, LEVELS, nextLevel } from './campaign.js';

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
    this.missed = 0;
    this.score = 0;
    this.finishCrossed = false;
    this.crashCause = '';
    this.checkpoint = { x: 0, y: 0, z: 0 };
    this.levelStartScore = 0;
    this.resetAircraft(0);
  }

  resetAircraft(levelIndex) {
    this.levelIndex = clamp(levelIndex, 0, LEVELS.length - 1);
    this.mission = createMission(this.levelIndex);
    const z = this.mission.startZ;
    this.air = {
      x: centerX(z) + 8, y: floorY(z) + 64, z,
      heading: Math.atan2(centerX(z + 100) - centerX(z), 100),
      pitch: 0.015, roll: 0, yawRate: 0, speed: 144,
      throttle: .66, vertical: 0, integrity: 100, energy: 100,
      stall: 0, boost: 0, distance: 0, bankInput: 0, pitchInput: 0,
    };
    this.timeLeft = this.mission.level.seconds;
    this.ringsTaken = 0;
    this.missed = 0;
    this.score = 0;
    this.elapsed = 0;
    this.finishCrossed = false;
    this.crashCause = '';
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

  update(dt, input) {
    if (this.mode !== 'flying') return;
    this.elapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.messageAge += dt;
    const a = this.air;
    const level = this.mission.level;

    const steer = input.turn || a.bankInput;
    const pitchIn = input.pitch || a.pitchInput;
    const wantedThrottle = clamp(a.throttle + input.throttle * dt * .5, .12, 1);
    a.throttle = lerp(a.throttle, wantedThrottle, 1 - Math.exp(-dt * 4));
    a.bankInput = lerp(a.bankInput, input.turn, 1 - Math.exp(-dt * 3.8));
    a.pitchInput = lerp(a.pitchInput, input.pitch, 1 - Math.exp(-dt * 4.2));
    const pitchWanted = clamp(a.pitchInput * .5 + input.mousePitch, -.55, .65);
    a.pitch = lerp(a.pitch, pitchWanted, 1 - Math.exp(-dt * 3.5));
    a.roll = lerp(a.roll, clamp(steer * .71, -.86, .86), 1 - Math.exp(-dt * 5));
    a.yawRate = turnTo(a.heading, a.heading + steer * .95, Math.abs(steer) * dt * .92) - a.heading;
    a.heading += a.yawRate * clamp(.65 + a.speed / 190, .65, 1.45);

    // Bank converts lift into a turn, while pitch trades speed for altitude.
    const speedDrag = 0.0075 + a.throttle * .012;
    a.speed += (a.throttle * 92 - 34 - speedDrag * a.speed) * dt;
    a.speed += -Math.sin(a.pitch) * 74 * dt;
    a.speed += Math.abs(a.roll) * .6 * dt;
    a.speed = clamp(a.speed, 52, 249);
    const sustain = 1 - Math.abs(a.pitch) * .38;
    a.vertical = Math.sin(a.pitch) * a.speed * .68 - Math.cos(a.roll) * 2.1;
    a.vertical += Math.sin(this.elapsed * 1.3 + level.wind) * level.gust;
    a.y += a.vertical * dt;
    a.x += Math.sin(a.heading) * a.speed * dt;
    a.z += Math.cos(a.heading) * a.speed * dt;
    a.distance += a.speed * dt;
    a.stall = a.speed < 68 ? clamp(a.stall + dt * .8, 0, 1) : clamp(a.stall - dt * 1.6, 0, 1);
    a.energy = clamp(a.energy - dt * (1.25 + Math.abs(steer) * .8 + Math.max(0, a.pitch) * .9), 0, 100);
    a.boost = input.boost && a.energy > 4 ? 1 : Math.max(0, a.boost - dt * 2.2);

    if (a.z < 12) a.z = 12;
    if (a.z > WORLD_LENGTH - 8) a.z = WORLD_LENGTH - 8;
    const floor = floorY(a.z);
    const left = canyonLeftEdge(a.z), right = canyonRightEdge(a.z);
    if (a.y < floor + 4) this.crash('SOL');
    if (a.x < left + 8 || a.x > right - 8) this.crash('PAROI');
    if (this.mode !== 'flying') return;

    this.checkRings();
    if (this.timeLeft <= 0) this.fail('TEMPS ÉCOULÉ');
    if (a.integrity <= 0) this.fail('APPAREIL PERDU');
  }

  checkRings() {
    const a = this.air;
    const rings = this.mission.rings;
    for (let i = 0; i < rings.length - 1; i++) {
      const ring = rings[i];
      if (ring.collected) continue;
      const dz = ring.z - a.z;
      if (dz < -12 && dz > -60) {
        const distance = Math.hypot(a.x - ring.x, a.y - ring.y);
        if (distance < ring.radius * .93) {
          ring.collected = true;
          this.ringsTaken++;
          this.score += 100;
          a.energy = clamp(a.energy + 13, 0, 100);
          this.message = `ANNEAU ${String(this.ringsTaken).padStart(2, '0')} · +13 SOUFFLE`;
          this.messageAge = 0;
        } else {
          ring.miss = true;
          this.missed++;
          this.message = 'ANNEAU MANQUÉ';
          this.messageAge = 0;
        }
      }
    }
    if (this.ringsTaken >= this.mission.total) this.mission.gateUnlocked = true;
    const gate = rings[rings.length - 1];
    if (this.mission.gateUnlocked && !gate.collected && a.z > gate.z - 30) {
      gate.collected = true;
      this.finishCrossed = true;
      this.score += 450 + Math.round(this.timeLeft * 3) + Math.round(this.air.integrity * 5);
      this.mode = 'levelComplete';
    }
  }

  crash(cause) {
    this.crashCause = cause;
    this.air.integrity = Math.max(0, this.air.integrity - 45);
    if (this.air.integrity <= 0) this.fail(`IMPACT · ${cause}`);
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
      rings: this.ringsTaken,
      total: this.mission?.total ?? 0,
      time: Math.max(0, this.timeLeft),
    };
  }
}

export { DEG };
