// Procedural meshes: interleaved [px py pz nx ny nz r g b] (stride 9), Uint16 indices.
// Scenery is rebuilt for a sliding z-window; dynamic objects are rebuilt per frame.
import { clamp, hash01, mulberry32 } from '../core/mathx.js';
import { LANE, pathAt } from '../core/levels.js';

export const VS_STRIDE = 9;

export function hexRGB(hex) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export class MeshBuilder {
  constructor() {
    this.v = [];
    this.i = [];
    this.count = 0;
  }

  vertex(px, py, pz, nx, ny, nz, c) {
    this.v.push(px, py, pz, nx, ny, nz, c[0], c[1], c[2]);
    return this.count++;
  }

  tri(a, b, c) { this.i.push(a, b, c); }

  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }

  /** Axis-aligned box, flat normals, uniform colour. */
  box(cx, cy, cz, sx, sy, sz, color, { top, side } = {}) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2;
    const y0 = cy - sy / 2, y1 = cy + sy / 2;
    const z0 = cz - sz / 2, z1 = cz + sz / 2;
    const t = top || color;
    const s = side || color;
    const face = (quad, n, col) => {
      const [a, b, c, d] = quad;
      const i0 = this.vertex(a[0], a[1], a[2], n[0], n[1], n[2], col);
      const i1 = this.vertex(b[0], b[1], b[2], n[0], n[1], n[2], col);
      const i2 = this.vertex(c[0], c[1], c[2], n[0], n[1], n[2], col);
      const i3 = this.vertex(d[0], d[1], d[2], n[0], n[1], n[2], col);
      this.quad(i0, i1, i2, i3);
    };
    face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], s);
    face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], s);
    face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], s);
    face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], s);
    face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], t);
    face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], s);
  }

  /** Torus in the XY plane (axis = Z): you fly through it along +Z. */
  torus(cx, cy, cz, R, r, color, segU = 14, segV = 6) {
    const base = this.count;
    for (let u = 0; u <= segU; u += 1) {
      const au = (u / segU) * Math.PI * 2;
      const cu = Math.cos(au), su = Math.sin(au);
      for (let v = 0; v <= segV; v += 1) {
        const av = (v / segV) * Math.PI * 2;
        const cv = Math.cos(av), sv = Math.sin(av);
        const nx = cu * cv, ny = su * cv, nz = sv;
        this.vertex(cx + cu * (R + r * cv), cy + su * (R + r * cv), cz + r * sv, nx, ny, nz, color);
      }
    }
    const row = segV + 1;
    for (let u = 0; u < segU; u += 1) {
      for (let v = 0; v < segV; v += 1) {
        const a = base + u * row + v;
        this.quad(a, a + row, a + row + 1, a + 1);
      }
    }
  }

  /** Octahedron (energy star). */
  octa(cx, cy, cz, r, color) {
    const top = this.vertex(cx, cy + r, cz, 0, 1, 0, color);
    const bot = this.vertex(cx, cy - r, cz, 0, -1, 0, color);
    const ring = [];
    for (let k = 0; k < 4; k += 1) {
      const a = (k / 4) * Math.PI * 2;
      ring.push(this.vertex(cx + Math.cos(a) * r, cy, cz + Math.sin(a) * r, Math.cos(a), 0, Math.sin(a), color));
    }
    for (let k = 0; k < 4; k += 1) {
      const a = ring[k], b = ring[(k + 1) % 4];
      this.tri(top, a, b);
      this.tri(bot, b, a);
    }
  }

  /** Tapered rock spire from y0 to y1. */
  spire(cx, cz, y0, y1, radius, color, seed = 1) {
    const rng = mulberry32(seed);
    const n = 7;
    const base = this.count;
    const ringY = [y0, y0 + (y1 - y0) * 0.45, y1];
    const ringR = [radius, radius * 0.72, radius * 0.18];
    const wob = [];
    for (let k = 0; k < n; k += 1) wob.push(0.75 + rng() * 0.5);
    for (let ri = 0; ri < 3; ri += 1) {
      for (let k = 0; k < n; k += 1) {
        const a = (k / n) * Math.PI * 2;
        const rr = ringR[ri] * wob[k];
        const nx = Math.cos(a), nz = Math.sin(a);
        this.vertex(cx + nx * rr, ringY[ri], cz + nz * rr, nx, 0.2, nz, color);
      }
    }
    for (let ri = 0; ri < 2; ri += 1) {
      for (let k = 0; k < n; k += 1) {
        const a = base + ri * n + k;
        const b = base + ri * n + ((k + 1) % n);
        const c = base + (ri + 1) * n + ((k + 1) % n);
        const d = base + (ri + 1) * n + k;
        this.quad(a, b, c, d);
      }
    }
    const tip = this.vertex(cx, y1 + radius * 0.1, cz, 0, 1, 0, color);
    for (let k = 0; k < n; k += 1) {
      const a = base + 2 * n + k;
      const b = base + 2 * n + ((k + 1) % n);
      this.tri(a, b, tip);
    }
  }

  build() {
    return {
      v: new Float32Array(this.v),
      i: this.i.length > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i),
      indices: this.i.length,
      big: this.i.length > 65535,
    };
  }
}

const GROUND_Y = -4.2;
const RIVER_Y = -4.02;
export const SCENERY = { GROUND_Y, RIVER_Y, WALL_INNER: 8.2 };

/**
 * Static scenery for a z-window: canyon walls / city towers + ground + river.
 * Deterministic per (level, z0): rebuild only when the window slides.
 */
export function buildScenery(level, z0, z1) {
  const b = new MeshBuilder();       // walls / towers (matte)
  const bg = new MeshBuilder();      // ground (mirror on salt/city)
  const br = new MeshBuilder();      // river ribbon (mirror on canyon/night)
  const rock = level.rock.map(hexRGB);
  const rockLight = hexRGB(level.rockLight);
  const rockDark = hexRGB(level.rockDark);
  const floor = level.floor.map(hexRGB);
  const riverC = level.river.map(hexRGB);
  const isCity = level.theme === 'city';
  const seg = 8;

  // --- ground -----------------------------------------------------------------
  const groundW = 46;
  for (let z = z0; z < z1; z += seg) {
    const c0 = floor[0], c1 = floor[1];
    const n0 = bg.vertex(-groundW, GROUND_Y, z, 0, 1, 0, c0);
    const n1 = bg.vertex(groundW, GROUND_Y, z, 0, 1, 0, c0);
    const n2 = bg.vertex(groundW, GROUND_Y, z + seg, 0, 1, 0, c1);
    const n3 = bg.vertex(-groundW, GROUND_Y, z + seg, 0, 1, 0, c1);
    bg.quad(n0, n1, n2, n3);
  }

  // --- river ribbon (follows the flight line) ---------------------------------
  if (!level.noRiver) {
    const halfW = 2.6;
    for (let z = z0; z < z1; z += seg) {
      const p0 = pathAt(level, z);
      const p1 = pathAt(level, z + seg);
      const c0 = riverC[0], c1 = riverC[2];
      const a = br.vertex(p0.x - halfW, RIVER_Y, z, 0, 1, 0, c0);
      const bb = br.vertex(p0.x + halfW, RIVER_Y, z, 0, 1, 0, c1);
      const c = br.vertex(p1.x + halfW, RIVER_Y, z + seg, 0, 1, 0, c1);
      const d = br.vertex(p1.x - halfW, RIVER_Y, z + seg, 0, 1, 0, c0);
      br.quad(a, bb, c, d);
    }
  }

  // --- walls or towers --------------------------------------------------------
  const bands = 5;
  const wallTop = 9.5;
  if (!isCity) {
    for (const side of [-1, 1]) {
      for (let z = z0; z < z1; z += seg) {
        const seedA = hash01(Math.floor(z / seg) * 7 + side * 13 + level.seed);
        const inner = SCENERY.WALL_INNER + seedA * 2.6;
        const lean = side * (0.8 + seedA * 1.4); // overhang grows with height
        for (let band = 0; band < bands; band += 1) {
          const y0 = GROUND_Y + ((wallTop - GROUND_Y) * band) / bands;
          const y1 = GROUND_Y + ((wallTop - GROUND_Y) * (band + 1)) / bands;
          const t01 = band / (bands - 1);
          const pal = band === bands - 1 ? rockLight : rock[clamp(Math.round(t01 * (rock.length - 1)), 0, rock.length - 1)];
          const shade = band === 0 ? mix3(pal, rockDark, 0.45) : pal;
          const x0 = side * (inner + lean * (y0 - GROUND_Y) / 6);
          const x1 = side * (inner + lean * (y1 - GROUND_Y) / 6);
          const nx = -side;
          const i0 = b.vertex(x0, y0, z, nx, 0.05, 0, shade);
          const i1 = b.vertex(x0, y0, z + seg, nx, 0.05, 0, shade);
          const i2 = b.vertex(x1, y1, z + seg, nx, 0.05, 0, pal);
          const i3 = b.vertex(x1, y1, z, nx, 0.05, 0, pal);
          if (side < 0) b.quad(i0, i1, i2, i3);
          else b.quad(i1, i0, i3, i2);
        }
      }
    }
  } else {
    // Mega City: two rows of towers on a 15-unit slot grid + lit window bands.
    const win = hexRGB(level.win || '#ffd58a');
    const win2 = hexRGB(level.win2 || '#7fe8ff');
    const towerPal = level.rock.map(hexRGB);
    const slot = 15;
    const startSlot = Math.floor(z0 / slot);
    const endSlot = Math.ceil(z1 / slot);
    for (let sIdx = startSlot; sIdx <= endSlot; sIdx += 1) {
      const zc = sIdx * slot + slot * 0.5;
      for (const side of [-1, 1]) {
        const hSeed = hash01(sIdx * 31 + side * 7 + level.seed);
        if (hSeed < 0.18) continue; // avenue gaps
        const h = 7 + hSeed * 16;
        const w = 6.5 + hash01(sIdx * 17 + side) * 3.5;
        const x = side * (SCENERY.WALL_INNER + 3.2 + hash01(sIdx * 5 + side) * 3);
        const col = towerPal[1 + Math.floor(hSeed * 4)];
        b.box(x, GROUND_Y + h / 2, zc, w, h, 10.5, col, { top: towerPal[6] });
        // window bands as thin emissive boxes on the lane-facing face
        const rows = Math.min(7, Math.floor(h / 2.2));
        for (let r = 0; r < rows; r += 1) {
          if (hash01(sIdx * 101 + r * 13 + side * 3) < 0.35) continue;
          const wy = GROUND_Y + 1.6 + r * 2.2;
          const wcol = (r + sIdx) % 3 === 0 ? win2 : win;
          b.box(x - side * (w / 2 + 0.06), wy, zc, 0.12, 0.85, 8.6, wcol, { top: wcol });
        }
        // rooftop beacon
        if (h > 16) {
          b.box(x, GROUND_Y + h + 0.5, zc, 0.3, 1, 0.3, win2, { top: win2 });
        }
      }
      // occasional sky bridge across the avenue (above the flight line)
      if (hash01(sIdx * 53 + 11) > 0.72) {
        const by = GROUND_Y + 7.5 + hash01(sIdx * 7) * 3;
        b.box(0, by, zc, SCENERY.WALL_INNER * 2 + 4, 1.4, 3.2, towerPal[3], { top: towerPal[5] });
      }
    }
  }

  return { main: b.build(), ground: bg.build(), river: br.build() };
}

function mix3(a, c, t) {
  return [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t];
}

/** Per-frame dynamic objects: rings, gates, stars, hazards, traffic. */
export function buildDynamic(level, field, state, time) {
  const b = new MeshBuilder();
  const ringBody = hexRGB(level.ring.body);
  const ringLit = hexRGB(level.ring.lit);
  const gateCol = hexRGB(level.ring.lit);
  const starCol = hexRGB('#9ff5e8');
  const rockC = hexRGB(level.rock[2]);
  const rockTop = hexRGB(level.rock[4]);
  const trafficBody = hexRGB('#20263a');
  const trafficGlow = hexRGB('#ff5fa8');

  for (const r of field.rings) {
    if (r.judged && r.result === 'thread') continue; // passed: pop with the burst
    const rel = r.z - state.dist;
    if (rel < -8 || rel > 560) continue;
    const c = r.gold ? ringLit : ringBody;
    const accent = r.gold ? hexRGB('#fff2c0') : ringLit;
    b.torus(r.ox, r.oy, r.z, r.r, 0.13, c, 16, 6);
    // inner glow ring (slightly smaller, brighter)
    b.torus(r.ox, r.oy, r.z, r.r * 0.965, 0.05, accent, 16, 4);
  }

  for (const g of field.gates) {
    if (g.judged && g.result === 'thread') continue;
    const rel = g.z - state.dist;
    if (rel < -8 || rel > 560) continue;
    const t = 0.22;
    const hw = g.w / 2, hh = g.h / 2;
    b.box(g.ox - hw, g.oy, g.z, t, g.h + t, t, gateCol, { top: gateCol });
    b.box(g.ox + hw, g.oy, g.z, t, g.h + t, t, gateCol, { top: gateCol });
    b.box(g.ox, g.oy + hh, g.z, g.w + t, t, t, gateCol, { top: gateCol });
    b.box(g.ox, g.oy - hh, g.z, g.w + t, t, t, gateCol, { top: gateCol });
  }

  for (const s of field.stars) {
    if (s.taken) continue;
    const rel = s.z - state.dist;
    if (rel < -8 || rel > 520) continue;
    const bob = Math.sin(time * 3 + s.z * 0.35) * 0.16;
    b.octa(s.ox, s.oy + bob, s.z, 0.42, starCol);
  }

  for (const hz of field.hazards) {
    const rel = hz.z - state.dist;
    if (rel < -14 || rel > 560) continue;
    if (hz.hit && !hz.ghosted) {
      // struck: broken stump remains
      b.spire(hz.ox, hz.z, GROUND_Y, GROUND_Y + hz.h * 0.5, hz.w, rockC, hz.id * 3 + 1);
      continue;
    }
    b.spire(hz.ox, hz.z, GROUND_Y, GROUND_Y + hz.h, hz.w, hz.ghosted ? rockC : rockTop, hz.id * 3 + 1);
  }

  for (const tr of field.traffic) {
    const rel = tr.z - state.dist;
    if (rel < -14 || rel > 520) continue;
    const tx = tr.ox + Math.sin(state.elapsed * tr.freq + tr.phase) * tr.amp;
    b.box(tx, tr.oy, tr.z, tr.w, tr.h, 3.4, trafficBody, { top: trafficBody });
    b.box(tx, tr.oy, tr.z + 1.72, tr.w * 0.7, 0.18, 0.1, trafficGlow, { top: trafficGlow });
    b.box(tx, tr.oy, tr.z - 1.72, tr.w * 0.7, 0.18, 0.1, trafficGlow, { top: trafficGlow });
  }

  return b.build();
}

/** The jet: layered low-poly fighter, built once (model matrix transforms it). */
export function buildJet(accentHex) {
  const b = new MeshBuilder();
  const body = hexRGB('#dfe7ef');
  const dark = hexRGB('#2a3442');
  const accent = hexRGB(accentHex);
  const glass = hexRGB('#7fd6e8');
  // fuselage
  b.box(0, 0, 0, 0.62, 0.5, 3.6, body, { top: body });
  // nose taper
  b.box(0, -0.02, 2.3, 0.34, 0.3, 1.1, body, { top: body });
  // swept wings
  b.box(-1.35, -0.06, -0.35, 2.2, 0.1, 1.15, dark, { top: dark });
  b.box(1.35, -0.06, -0.35, 2.2, 0.1, 1.15, dark, { top: dark });
  // wingtip lights
  b.box(-2.4, -0.06, -0.35, 0.16, 0.14, 0.3, hexRGB('#ff5f6d'), { top: hexRGB('#ff5f6d') });
  b.box(2.4, -0.06, -0.35, 0.16, 0.14, 0.3, hexRGB('#4dff9f'), { top: hexRGB('#4dff9f') });
  // tail fins
  b.box(-0.5, 0.5, -1.5, 0.08, 0.7, 0.8, accent, { top: accent });
  b.box(0.5, 0.5, -1.5, 0.08, 0.7, 0.8, accent, { top: accent });
  b.box(0, 0.34, -1.62, 0.1, 0.55, 0.7, dark, { top: dark });
  // canopy
  b.box(0, 0.3, 0.75, 0.4, 0.26, 1.15, glass, { top: glass });
  // intakes
  b.box(-0.42, -0.14, 0.4, 0.24, 0.3, 1.3, dark, { top: dark });
  b.box(0.42, -0.14, 0.4, 0.24, 0.3, 1.3, dark, { top: dark });
  // nozzle
  b.box(0, 0, -1.95, 0.5, 0.44, 0.5, dark, { top: dark });
  return b.build();
}

/** Afterburner flame (drawn additive when boosting). */
export function buildFlame() {
  const b = new MeshBuilder();
  const core = hexRGB('#fff3d0');
  const mid = hexRGB('#ffb45c');
  b.box(0, 0, -2.55, 0.34, 0.3, 1.0, mid, { top: mid });
  b.box(0, 0, -2.35, 0.44, 0.4, 0.5, core, { top: core });
  return b.build();
}
