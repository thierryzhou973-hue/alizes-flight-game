import {
  TAU, WORLD_LENGTH, HALF_VIEW, SECTORS, centerX, centerDX,
  channelHalfWidth, floorY, canyonLeftEdge, canyonRightEdge,
  wallProfile, groundProfile, fbm, clamp, lerp, blend, hash2,
} from './world.js';

const DRAW_DISTANCE = 690;
const Z_NEAR = 1.1;
const MAX_VISIBLE = 128;

function projectPoint(x, y, z, cam) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const cos = Math.cos(cam.yaw), sin = Math.sin(cam.yaw);
  const side = dx * cos - dz * sin;
  const forward = dx * sin + dz * cos;
  if (forward < Z_NEAR) return null;
  const scale = cam.focal / forward;
  return { x: cam.horizon + side * scale, y: cam.horizon + (cam.camY - dy) * scale, depth: forward, scale };
}

function lerpPoint(a, b, t) {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), depth: lerp(a.depth, b.depth, t), scale: lerp(a.scale, b.scale, t) };
}

export class CanyonPainter {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    this.width = canvas.width;
    this.height = canvas.height;
    this.horizon = this.height * .48;
    this.focal = this.width / (2 * Math.tan(HALF_VIEW));
    this.stars = [];
    for (let i = 0; i < 120; i++) this.stars.push({ x: hash2(i, 2), y: hash2(i, 5) * .46, size: .4 + hash2(i, 8) * 1.4 });
    this.dust = [];
    for (let i = 0; i < 70; i++) this.dust.push({ x: hash2(i, 11), y: hash2(i, 17), v: .3 + hash2(i, 29) });
  }

  draw(sortie, dt, shotMode) {
    const ctx = this.ctx;
    const w = this.width, h = this.height;
    const a = sortie.air;
    const z = a.z;
    const sector = SECTORS[Math.min(SECTORS.length - 1, Math.floor(z / WORLD_LENGTH * SECTORS.length))];
    const camera = {
      x: a.x - Math.sin(a.heading) * 12,
      y: a.y + 10.5,
      z: a.z - Math.cos(a.heading) * 12,
      yaw: a.heading,
      camY: a.y + 10.5 - (a.y + 10.5),
      focal: this.focal,
      horizon: this.horizon + clamp(a.pitch * 45, -22, 22),
    };
    camera.camY = camera.y;
    this.paintSky(sector, z, camera, dt);
    this.paintGround(sector, z, camera);
    this.paintWalls(sector, z, camera, 'left');
    this.paintFarWalls(sector, z, camera, 'right');
    this.paintRings(sortie, camera);
    this.paintDust(camera, dt, a.speed);
    return { camera, sector };
  }

  paintSky(sector, z, cam, dt) {
    const ctx = this.ctx, w = this.width, h = this.height;
    const top = saturateShade(sector.sky, -.35);
    const low = sector.haze;
    const gradient = ctx.createLinearGradient(0, 0, 0, cam.horizon + 25);
    gradient.addColorStop(0, top);
    gradient.addColorStop(.58, sector.sky);
    gradient.addColorStop(1, low);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, Math.max(0, cam.horizon + 30));
    for (const star of this.stars) {
      if (star.y > .38) continue;
      const alpha = .25 + .4 * Math.sin(star.x * 14 + z * .001);
      ctx.fillStyle = `rgba(231,219,181,${alpha * (1 - star.y * 1.8)})`;
      ctx.fillRect(star.x * w, star.y * cam.horizon, star.size, star.size);
    }
    const sunX = w * (.63 + Math.sin(z * .0003) * .09);
    const sunY = cam.horizon - h * .24;
    const glow = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, h * .28);
    glow.addColorStop(0, 'rgba(255,230,176,.72)');
    glow.addColorStop(.1, 'rgba(255,196,126,.33)');
    glow.addColorStop(1, 'rgba(255,147,102,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, cam.horizon + 30);
    ctx.beginPath();
    ctx.arc(sunX, sunY, h * .043, 0, TAU);
    ctx.fillStyle = 'rgba(255,237,184,.82)';
    ctx.fill();
    // Layered mesas on the horizon, drawn as flat silhouettes for the canyon's scale.
    const far = ctx.createLinearGradient(0, cam.horizon - 90, 0, cam.horizon + 20);
    far.addColorStop(0, 'rgba(46,68,65,.06)');
    far.addColorStop(1, 'rgba(62,59,53,.35)');
    ctx.fillStyle = far;
    ctx.beginPath();
    ctx.moveTo(0, cam.horizon + 20);
    for (let i = 0; i <= 30; i++) {
      const x = i / 30 * w;
      const n = fbm(i * .5 + z * .00015, 7.7);
      const y = cam.horizon - 18 - n * 100 - Math.sin(i * .67 + z * .0008) * 19;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, cam.horizon + 20);
    ctx.closePath();
    ctx.fill();
  }

  paintGround(sector, z, cam) {
    const ctx = this.ctx, w = this.width, h = this.height;
    const ground = ctx.createLinearGradient(0, cam.horizon, 0, h);
    ground.addColorStop(0, sector.haze);
    ground.addColorStop(.18, sector.floor[1]);
    ground.addColorStop(1, sector.floor[0]);
    ctx.fillStyle = ground;
    ctx.fillRect(0, cam.horizon, w, h - cam.horizon);
    // Banded floor contours moving in the direction opposite the flight.
    ctx.save();
    ctx.globalAlpha = .22;
    for (let row = 0; row < 26; row++) {
      const depth = 60 + ((row * 31 + (z * .65) % 31) % 620);
      const y = cam.horizon + (cam.focal * 3.2) / depth + 18;
      if (y < cam.horizon || y > h) continue;
      const width = (w * 1.8) / (1 + depth / 170);
      ctx.fillStyle = row % 3 === 0 ? sector.floor[2] : sector.floor[1];
      ctx.fillRect((w - width) / 2, y, width, 1 + depth * .006);
    }
    ctx.restore();
    // The dry riverbed catches the sun like a pale ribbon.
    const river = ctx.createLinearGradient(0, cam.horizon, 0, h);
    river.addColorStop(0, 'rgba(216,198,156,0)');
    river.addColorStop(.35, 'rgba(208,191,155,.45)');
    river.addColorStop(1, 'rgba(220,202,160,.6)');
    ctx.fillStyle = river;
    const center = this.width / 2 + Math.sin(z * .003) * 40;
    ctx.beginPath();
    ctx.moveTo(center - 8, cam.horizon);
    ctx.lineTo(center + 8, cam.horizon);
    ctx.lineTo(center + w * .18, h);
    ctx.lineTo(center - w * .17, h);
    ctx.closePath();
    ctx.fill();
  }

  paintWalls(sector, z, cam, side) {
    const ctx = this.ctx, w = this.width, h = this.height;
    const sign = side === 'left' ? -1 : 1;
    const segments = [];
    let prev = null;
    for (let distance = 9; distance < DRAW_DISTANCE; distance += 5.5) {
      const zz = z + distance;
      const edge = side === 'left' ? canyonLeftEdge(zz) : canyonRightEdge(zz);
      const profile = wallProfile(zz, sign);
      const inset = 8 + profile.ledge * 2;
      const baseX = edge + sign * inset;
      const top = floorY(zz) + profile.height + profile.pillar * 42;
      const bottom = floorY(zz) - 3;
      const nearBottom = projectPoint(baseX, bottom, zz, cam);
      const nearTop = projectPoint(baseX, top, zz, cam);
      if (!nearBottom || !nearTop) {
        prev = null;
        continue;
      }
      if (!prev) {
        prev = { bottom: nearBottom, top: nearTop, zz, profile };
        continue;
      }
      if (segments.length < MAX_VISIBLE) segments.push({ prev, now: { bottom: nearBottom, top: nearTop, zz, profile } });
      prev = { bottom: nearBottom, top: nearTop, zz, profile };
    }
    // Paint from far to near so the eroded silhouettes overlap correctly.
    for (let i = segments.length - 1; i >= 0; i--) {
      const seg = segments[i];
      const a = seg.prev, b = seg.now;
      if (Math.max(a.bottom.x, b.bottom.x) < 0 || Math.min(a.bottom.x, b.bottom.x) > w) continue;
      const distance = (a.zz + b.zz) * .5 - z;
      const layer = segments.length - i;
      const alpha = clamp(1 - distance / DRAW_DISTANCE, .12, 1);
      const strata = Math.floor((a.zz + b.zz) * .025) & 1;
      const pal = side === 'left' ? sector.left : sector.right;
      const tone = blend(pal[strata], pal[2], .08 + layer / segments.length * .28);
      const fog = blend(tone, sector.haze, clamp(distance / DRAW_DISTANCE * .56, 0, .56));
      ctx.beginPath();
      ctx.moveTo(a.top.x, a.top.y);
      ctx.lineTo(b.top.x, b.top.y);
      ctx.lineTo(b.bottom.x, b.bottom.y);
      ctx.lineTo(a.bottom.x, a.bottom.y);
      ctx.closePath();
      ctx.fillStyle = fog;
      ctx.fill();
      // Copper bands and shadow gaps keep the walls legible even in silhouette.
      ctx.beginPath();
      ctx.moveTo(a.top.x, a.top.y);
      ctx.lineTo(b.top.x, b.top.y);
      const bandY = lerpPoint(a.top, b.top, .35);
      ctx.lineTo(b.bottom.x, b.bottom.y - (b.top.y - b.bottom.y) * .34);
      ctx.lineTo(a.bottom.x, a.bottom.y - (a.top.y - a.bottom.y) * .34);
      ctx.closePath();
      ctx.fillStyle = `rgba(31,29,30,${.12 + .12 * (1 - alpha) + (strata ? .07 : 0)})`;
      ctx.fill();
      if (b.top.depth < 110) {
        ctx.beginPath();
        ctx.moveTo(b.top.x, b.top.y);
        ctx.lineTo(b.bottom.x, b.bottom.y);
        ctx.strokeStyle = `rgba(255,221,174,${.16 * alpha})`;
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
    }
    // Close dark canyon floor wedge to anchor the near wall.
    const nearL = canyonLeftEdge(z + 8), nearR = canyonRightEdge(z + 8);
    const floorNear = projectPoint(nearL, floorY(z + 8), z + 8, cam);
    const floorR = projectPoint(nearR, floorY(z + 8), z + 8, cam);
    if (floorNear && floorR) {
      ctx.fillStyle = sector.floor[2];
      ctx.beginPath();
      ctx.moveTo(floorNear.x, floorNear.y);
      ctx.lineTo(floorR.x, floorR.y);
      ctx.lineTo(floorR.x + sign * w, h);
      ctx.lineTo(floorNear.x + sign * w, h);
      ctx.closePath();
      ctx.fill();
    }
  }

  paintFarWalls(sector, z, cam, side) {
    // A low, broken skyline of mesas one ridge beyond the playable canyon.
    this.paintWalls(sector, z, cam, side);
  }

  paintRings(sortie, cam) {
    const ctx = this.ctx;
    const rings = sortie.mission?.rings ?? [];
    for (let i = rings.length - 1; i >= 0; i--) {
      const ring = rings[i];
      if (ring.collected) continue;
      const distance = ring.z - sortie.air.z;
      if (distance < -20 || distance > DRAW_DISTANCE) continue;
      const center = projectPoint(ring.x, ring.y, ring.z, cam);
      if (!center) continue;
      const radius = ring.radius * center.scale;
      if (radius < 2) continue;
      const isGate = ring.finish;
      const next = i === 0 || rings.slice(0, i).every((r) => r.collected);
      const alpha = clamp(1 - distance / DRAW_DISTANCE * .5, .25, 1);
      ctx.save();
      ctx.translate(center.x, center.y);
      ctx.rotate(ring.bend * .11);
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, TAU);
      ctx.strokeStyle = isGate ? `rgba(238,169,92,${alpha})` : `rgba(255,221,169,${alpha * .76})`;
      ctx.lineWidth = Math.max(1.5, radius * (isGate ? .055 : .035));
      ctx.shadowColor = isGate ? '#f2a65c' : '#f7d69b';
      ctx.shadowBlur = Math.min(18, radius * .12);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(0, 0, radius * .78, 0, TAU);
      ctx.strokeStyle = `rgba(202,231,212,${alpha * .24})`;
      ctx.lineWidth = Math.max(1, radius * .012);
      ctx.stroke();
      if (isGate) {
        ctx.beginPath();
        ctx.arc(0, 0, radius * .64, 0, TAU);
        ctx.fillStyle = `rgba(244,192,112,${alpha * .075})`;
        ctx.fill();
      }
      if (next) {
        const marker = clamp(radius * .85, 7, 25);
        ctx.fillStyle = `rgba(255,244,214,${alpha})`;
        for (let n = 0; n < 4; n++) {
          ctx.save();
          ctx.rotate(n * Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(0, -radius - marker * .65);
          ctx.lineTo(-marker * .2, -radius - marker);
          ctx.lineTo(marker * .2, -radius - marker);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.restore();
    }
  }

  paintDust(cam, dt, speed) {
    const ctx = this.ctx;
    for (const mote of this.dust) {
      mote.y += dt * mote.v * (.12 + speed / 500);
      if (mote.y > 1.1) {
        mote.y = -.1;
        mote.x = Math.random();
      }
      const x = mote.x * this.width, y = mote.y * this.height;
      ctx.fillStyle = `rgba(255,225,172,${.08 + .13 * (1 - mote.y)})`;
      ctx.fillRect(x, y, 1.2, 1.2);
    }
  }
}

function saturateShade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round((n >> 16) * (1 + amount)), 0, 255);
  const g = clamp(Math.round((n >> 8 & 255) * (1 + amount)), 0, 255);
  const b = clamp(Math.round((n & 255) * (1 + amount)), 0, 255);
  return `rgb(${r},${g},${b})`;
}
