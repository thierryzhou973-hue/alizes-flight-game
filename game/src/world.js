// The canyon is a ribbon. Every sample carries the centreline, width, rim height,
// and a pair of side offsets used by the renderer. No textures or external data.

export const TAU = Math.PI * 2;
export const WORLD_LENGTH = 15500;
export const COURSE_STEP = 25;
export const HALF_VIEW = Math.PI / 3;

export function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function hash2(x, z) {
  let n = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

export function fbm(x, z) {
  return valueNoise(x, z) * .58 + valueNoise(x * 2.03 + 10, z * 2.03) * .27 + valueNoise(x * 4.1, z * 4.1) * .15;
}

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export const SECTORS = [
  {
    name: 'GOULOTTE DE CUIVRE',
    subtitle: 'Apprends la ligne, garde la corde.',
    start: 0, end: 3650, rings: 9, radius: 108,
    sky: '#2a5960', haze: '#d7aa79', sun: '#ffd9a1',
    left: ['#823f2e', '#a55b39', '#c67a4b'], right: ['#673528', '#8e4b34', '#b5663f'],
    floor: ['#d39357', '#c1814b', '#ad7044'], seed: 17,
  },
  {
    name: 'VALLÉE DES SOUFFLES',
    subtitle: 'La chaleur ment. Les piliers, non.',
    start: 3650, end: 7600, rings: 10, radius: 93,
    sky: '#193f4c', haze: '#be947a', sun: '#ffd49c',
    left: ['#5c3b32', '#824c39', '#b56c48'], right: ['#4a3531', '#6b4839', '#966045'],
    floor: ['#bd8452', '#a66c45', '#93603e'], seed: 91,
  },
  {
    name: 'LAC DE SEL',
    subtitle: 'Vole bas. Le sel marque les erreurs.',
    start: 7600, end: 11700, rings: 11, radius: 82,
    sky: '#234954', haze: '#d7b891', sun: '#ffe1b1',
    left: ['#6b4a42', '#8b5b4b', '#b47b60'], right: ['#59403d', '#77524a', '#9f6959'],
    floor: ['#ddd0ac', '#c8bd9d', '#aea88f'], seed: 136,
  },
  {
    name: 'LAME DU SOLEIL',
    subtitle: 'Dernier passage. Pas de seconde chance.',
    start: 11700, end: WORLD_LENGTH, rings: 12, radius: 75,
    sky: '#102d3b', haze: '#c07b66', sun: '#ffb57a',
    left: ['#4a2d32', '#703b3b', '#9d5546'], right: ['#3d2930', '#5e3438', '#85483f'],
    floor: ['#ad6849', '#965842', '#7d4b3c'], seed: 222,
  },
];

function baseCenter(z) {
  return Math.sin(z * .00047) * 245 + Math.sin(z * .00118 + .8) * 75 + z * .018;
}

export function centerX(z) {
  return baseCenter(z) + Math.sin(z * .0031 + 1.4) * 8;
}

export function centerDX(z) {
  return Math.cos(z * .00047) * .1153 + Math.cos(z * .00118 + .8) * .0885 + .018;
}

export function channelHalfWidth(z) {
  return 122 + Math.sin(z * .0016 + 2.1) * 24 + Math.sin(z * .0042) * 12;
}

export function floorY(z) {
  return Math.sin(z * .0023) * 9 + Math.sin(z * .0071 + 1.2) * 3.5;
}

function sectorAt(z) {
  for (let i = 0; i < SECTORS.length; i++) if (z < SECTORS[i].end) return i;
  return SECTORS.length - 1;
}

export function terrainAlbedo(x, z, side, height, distance) {
  const sector = SECTORS[sectorAt(z)];
  const n = fbm(x * .014, z * .011);
  const strata = Math.floor((height + n * 25) / 11);
  const palette = side > 0 ? sector.right : sector.left;
  const shade = (strata & 1) ? 1 : 0;
  const fade = clamp(distance / 80, 0, 1);
  return blend(palette[(strata + shade) % 3], palette[Math.max(0, (strata + shade - 1) % 3)], .22 + fade * .16);
}

export function blend(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ar = pa >> 16, ag = pa >> 8 & 255, ab = pa & 255;
  const br = pb >> 16, bg = pb >> 8 & 255, bb = pb & 255;
  const r = Math.round(lerp(ar, br, t)), g = Math.round(lerp(ag, bg, t)), bl = Math.round(lerp(ab, bb, t));
  return `rgb(${r},${g},${bl})`;
}

// The visual wall is punctuated by buttresses and eroded pillars. These are stable
// for a position, so no collision mesh has to be rebuilt as the player moves.
export function wallProfile(z, side) {
  const x = Math.floor(z / 34) + (side > 0 ? 301 : 0);
  const pillar = hash2(x, 12) > .76 ? 1 : 0;
  const ledge = 0.5 + .5 * Math.sin(z * .029 + side * 1.7);
  return { pillar, ledge, height: 95 + hash2(x, 41) * 105 };
}

export function groundProfile(z, offset) {
  const ridge = Math.sin(offset * .08 + z * .01) * .3;
  return floorY(z) + 4 + ridge * 9 + fbm(offset * .05, z * .02) * 2;
}

export function canyonLeftEdge(z) {
  const wobble = Math.sin(z * .013) * 14 + Math.sin(z * .031 + 2) * 6;
  return centerX(z) - channelHalfWidth(z) * .5 + wobble;
}

export function canyonRightEdge(z) {
  const wobble = Math.sin(z * .015 + 1.7) * 15 + Math.sin(z * .026) * 7;
  return centerX(z) + channelHalfWidth(z) * .5 + wobble;
}

export function makeCoursePoints() {
  const rings = [];
  for (let s = 0; s < SECTORS.length; s++) {
    const sector = SECTORS[s];
    const random = mulberry(sector.seed);
    for (let i = 0; i < sector.rings; i++) {
      const fraction = (i + 1) / (sector.rings + 1);
      const z = lerp(sector.start, sector.end, fraction);
      const x = centerX(z) + (random() - .5) * channelHalfWidth(z) * .36;
      const y = floorY(z) + 38 + Math.sin(z * .013 + s) * 13 + (random() - .5) * 13;
      rings.push({ x, y, z, sector: s, radius: sector.radius * (.9 + random() * .14), bend: Math.cos(z * .007) });
    }
  }
  rings.push({ x: centerX(WORLD_LENGTH - 160), y: floorY(WORLD_LENGTH - 160) + 42, z: WORLD_LENGTH - 160, sector: 3, radius: 104, finish: true });
  return rings;
}

export function turnTo(target, current, maxStep) {
  let delta = target - current;
  while (delta > Math.PI) delta -= TAU;
  while (delta < -Math.PI) delta += TAU;
  return current + clamp(delta, -maxStep, maxStep);
}

export function formatHeading(radians) {
  return ((Math.round(radians * 180 / Math.PI) % 360) + 360) % 360;
}
