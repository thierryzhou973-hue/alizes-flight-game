import { Sortie } from './flight.js';
import { FlightInput } from './input.js';
import { CanyonPainter } from './renderer.js';
import { drawHud, drawPlaneOverlay, drawTitle, drawPause, drawResult } from './hud.js';
import { CockpitAudio } from './audio.js';
import { LEVELS } from './campaign.js';
import { SECTORS, WORLD_LENGTH, clamp } from './world.js';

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

function setShot(mode) {
  if (mode === 'title') {
    sortie.resetAircraft(0);
    sortie.mode = 'title';
    sortie.air.x = SECTORS[0] ? sortie.air.x : 0;
    return;
  }
  const levelIndex = mode === 'bank' ? 1 : mode === 'ring' ? 2 : 0;
  sortie.start(levelIndex);
  if (mode === 'ring') {
    const target = sortie.mission.rings[0];
    sortie.air.z = target.z - 170;
    sortie.air.x = target.x - 30;
    sortie.air.y = target.y + 12;
    sortie.air.speed = 155;
    sortie.ringsTaken = Math.floor(sortie.mission.total * .45);
    for (let i = 0; i < Math.floor(sortie.mission.rings.length * .4); i++) sortie.mission.rings[i].collected = true;
    sortie.mission.rings[Math.floor(sortie.mission.rings.length * .4)].collected = false;
    sortie.score = 1930;
  } else if (mode === 'bank') {
    sortie.air.roll = -.55;
    sortie.air.pitch = .08;
    sortie.air.z += 500;
    sortie.ringsTaken = 5;
    sortie.score = 2470;
  } else {
    sortie.air.z += 620;
    sortie.ringsTaken = 4;
    sortie.score = 1680;
    sortie.air.y += 5;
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
  } else if (action === 'restart' && sortie.mode !== 'title') {
    sortie.restart();
  } else if (action === 'pause') {
    if (sortie.mode === 'paused') sortie.togglePause();
    else if (sortie.mode === 'flying') sortie.togglePause();
    else if (sortie.mode === 'title') sortie.start(titleLevel);
    else if (sortie.mode === 'failed' || sortie.mode === 'levelComplete') sortie.mode = 'title';
  } else if (action === 'next') {
    titleLevel = (titleLevel + 1) % LEVELS.length;
    if (sortie.mode === 'title') sortie.resetAircraft(titleLevel);
  } else if (action === 'touch' && sortie.mode === 'title') {
    sortie.start(titleLevel);
    hint?.classList.add('hidden');
  }
};

window.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() === 'enter') audio.ensure();
});

function step(now) {
  const dt = Math.min(.045, Math.max(.001, (now - last) / 1000));
  last = now;
  clock += dt;
  const controls = input.sample();
  if (!shot) sortie.update(dt, controls);
  input.consumeThrottle();
  const before = sortie.mode;
  if (sortie.mode === 'flying' && before === 'flying') {
    for (const ring of sortie.mission.rings) {
      if (ring.justTaken) delete ring.justTaken;
    }
  }
  const scene = painter.draw(sortie, dt, shot);
  if (sortie.mode === 'title' || sortie.mode === 'campaignComplete') {
    drawTitle(painter.ctx, { time: clock, levelIndex: titleLevel });
  } else {
    drawPlaneOverlay(painter.ctx, sortie, clock);
    drawHud(painter.ctx, sortie);
    if (sortie.mode === 'paused') drawPause(painter.ctx, sortie);
    if (sortie.mode === 'levelComplete' || sortie.mode === 'failed') drawResult(painter.ctx, sortie, sortie.mode === 'levelComplete');
  }
  if (sortie.mode === 'flying' && !shot) {
    const mission = sortie.mission;
    const nowRings = sortie.ringsTaken;
    if (nowRings !== step.lastRings) {
      step.lastRings = nowRings;
      audio.ring();
    }
    if (mission.gateUnlocked && !step.gateChime) { step.gateChime = true; audio.gate(); }
    if (!mission.gateUnlocked) step.gateChime = false;
  }
  audio.update(sortie.air.speed, sortie.air.throttle, sortie.mode === 'flying');
  if (shot) {
    // The shot URLs are deterministic game renders for the dossier screenshots.
    setTimeout(() => { window.__alizesReady = true; }, 120);
  } else {
    requestAnimationFrame(step);
  }
}

if (shot) {
  painter.draw(sortie, 0, shot);
  if (shot === 'title') drawTitle(painter.ctx, { time: 2.2, levelIndex: 0 });
  else drawHud(painter.ctx, sortie);
  if (shot !== 'title') drawPlaneOverlay(painter.ctx, sortie, 2.2);
  window.__alizesReady = true;
} else {
  requestAnimationFrame(step);
}

window.__alizes = { sortie, input, painter, shot };
