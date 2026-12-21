// The canyon is a ribbon. Every sample carries the centreline, width, rim height,
// and a pair of side offsets used by the renderer. No textures or external data.

export const TAU = Math.PI * 2;
// v2.0 — deux secteurs supplementaires (A05/A06) : le monde passe de 15 500 a
// 29 100 unites. Tout le rendu (murs, sol, anneaux) derive de WORLD_LENGTH et
// SECTORS.length : aucun autre changement de geometrie necessaire.
export const WORLD_LENGTH = 29100;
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
    sky: '#1b2f3d', haze: '#8a6a58', sun: '#ffb37a',
    left: ['#5e2f26', '#7d4530', '#9c5c3c'], right: ['#4a2822', '#673a2c', '#86503a'],
    floor: ['#9c6a44', '#855a3a', '#6f4b34'], seed: 17, wind: 6, mist: .18, pinch: .12, pillars: .30,
  },
  {
    name: 'VALLÉE DES SOUFFLES',
    subtitle: 'La chaleur ment. Les piliers, non.',
    start: 3650, end: 7600, rings: 10, radius: 93,
    sky: '#101f33', haze: '#6d5a63', sun: '#e8a37c',
    left: ['#402a2c', '#5c3a34', '#7d5040'], right: ['#33262c', '#4c3536', '#68474a'],
    floor: ['#7d5a40', '#6a4c38', '#59402f'], seed: 91, wind: 11, mist: .35, pinch: .22, pillars: .44,
  },
  {
    name: 'LAC DE SEL',
    subtitle: 'Vole bas. Le sel marque les erreurs.',
    start: 7600, end: 11700, rings: 11, radius: 82,
    sky: '#0d1b2e', haze: '#7d8698', sun: '#cfe0ff',
    left: ['#3d3340', '#54444c', '#6f5a5e'], right: ['#332b3a', '#483c4c', '#5f4f60'],
    floor: ['#a8a894', '#8f927f', '#767a6c'], seed: 136, wind: 15, mist: .52, pinch: .34, pillars: .57,
  },
  {
    name: 'LAME DU SOLEIL',
    subtitle: 'Dernier passage. Pas de seconde chance.',
    start: 11700, end: 15500, rings: 12, radius: 75,
    sky: '#070f1e', haze: '#4c4a63', sun: '#a8c4ff',
    left: ['#2a202e', '#3e2c3c', '#563c4c'], right: ['#221a2a', '#332536', '#47344a'],
    floor: ['#5c443e', '#4c3836', '#3e2f30'], seed: 222, wind: 18, mist: .72, pinch: .44, pillars: .72,
  },
  {
    name: 'CATHÉDRALE D’OR',
    subtitle: 'Le vent chante entre les piliers. Écoute, puis plonge.',
    start: 15500, end: 18900, rings: 13, radius: 70,
    sky: '#1a0e26', haze: '#9a6a52', sun: '#ffd08a',
    left: ['#3a2030', '#5a3444', '#7d4f5c'], right: ['#2e1a28', '#4c2c3c', '#6a424f'],
    floor: ['#8a5a48', '#74493c', '#5d3a32'], seed: 318, wind: 20, mist: .80, pinch: .50, pillars: .80,
  },
  {
    name: 'LE DERNIER FEU',
    subtitle: 'Plus de vent, plus de silence. Le feu te juge.',
    start: 18900, end: 22500, rings: 14, radius: 64,
    sky: '#0a0614', haze: '#6a4a7a', sun: '#e0d0ff',
    left: ['#241428', '#3a2240', '#523058'], right: ['#1c1020', '#2f1b36', '#45284c'],
    floor: ['#4a3438', '#3c2a30', '#302128'], seed: 404, wind: 23, mist: .88, pinch: .56, pillars: .88,
  },
  {
    name: 'GIVRE ÉLECTRIQUE',
    subtitle: 'Le ciel devient verre. Le vent porte des éclairs.',
    start: 22500, end: 25800, rings: 15, radius: 58,
    sky: '#06121f', haze: '#5f8fa8', sun: '#bfeaff',
    left: ['#1c2c3a', '#2c4657', '#3f6172'], right: ['#162430', '#243a48', '#35505f'],
    floor: ['#6a8a96', '#53707c', '#405862'], seed: 512, wind: 25, mist: .82, pinch: .60, pillars: .82,
  },
  {
    name: 'LE CŒUR DU SOLEIL',
    subtitle: 'Dernier feu, dernière lumière. Tout se joue ici.',
    start: 25800, end: WORLD_LENGTH, rings: 16, radius: 52,
    sky: '#120614', haze: '#a06a5a', sun: '#fff0c0',
    left: ['#30162a', '#4a2536', '#683a44'], right: ['#26101f', '#3a1e2c', '#542e38'],
    floor: ['#5a3a30', '#482e28', '#382420'], seed: 640, wind: 28, mist: .90, pinch: .64, pillars: .90,
  },
];

// Progression des coefficients d'intensite alignee a la difficulte campagne
// (LEVELS.difficulty = 0.08, 0.38, 0.68, 1.0) : avant ce fix, des secteurs
// perdaient en difficulte effective au milieu du parcours (pillars S2 .36 < S1
// .42, mist S3 .42 < S2 .50, vent S2 8 < S1 11, pinch S2 .16 < S1 .22). Maintenant
// chaque champ monte strictement : pillars .30/.44/.57/.72, brume .18/.35/.52/.72,
// vent 6/11/15/18, pinch .12/.22/.34/.44. Le centre jouable reste protege :
// channelHalfWidth clamp [76,124] inchange, obstacles de bord bornes par la cale.
function baseCenter(z) {
  return Math.sin(z * .00047) * 245 + Math.sin(z * .00118 + .8) * 75 + z * .018;
}

export function centerX(z) {
  return baseCenter(z) + Math.sin(z * .0031 + 1.4) * 8 + Math.sin(z * .0019 + .6) * 14;
}

export function centerDX(z) {
  return Math.cos(z * .00047) * .1153 + Math.cos(z * .00118 + .8) * .0885 + .018
    + Math.cos(z * .0031 + 1.4) * .0248 + Math.cos(z * .0019 + .6) * .0266;
}

// Narrow, breathing canyon: wide bowls squeeze into pinch gates (~every 1150 m,
// deeper in later sectors). Edges sit at centerX +/- channelHalfWidth/2, so the
// flyable slot is ~76-124 m across instead of the old ~86-158 m (integrator
// rebalance: merged 66-112 + inertia + 34 m rings was unflyable, bot 1 ring).
export function channelHalfWidth(z) {
  const sector = SECTORS[sectorIndexAt(z)];
  const base = 106 - sectorIndexAt(z) * 4;
  const wave = Math.sin(z * .0016 + 2.1) * 13 + Math.sin(z * .0042) * 6 + Math.sin(z * .00053 + .9) * 7;
  const gatePhase = (z % 1150) - 575;
  const gate = Math.exp(-(gatePhase * gatePhase) / (2 * 150 * 150)) * 30 * (.55 + sector.pinch);
  const slot = Math.exp(-Math.pow((z % 2900) - 2100, 2) / (2 * 260 * 260)) * 10;
  return clamp(base + wave - gate - slot, 76, 124);
}

export function floorY(z) {
  return Math.sin(z * .0023) * 9 + Math.sin(z * .0071 + 1.2) * 3.5 + Math.sin(z * .0009 + 2) * 6;
}

export function sectorIndexAt(z) {
  for (let i = 0; i < SECTORS.length; i++) if (z < SECTORS[i].end) return i;
  return SECTORS.length - 1;
}

export function terrainAlbedo(x, z, side, height, distance) {
  const sector = SECTORS[sectorIndexAt(z)];
  const n = fbm(x * .014, z * .011);
  const strata = Math.floor((height + n * 25) / 11);
  const palette = side > 0 ? sector.right : sector.left;
  const shade = (strata & 1) ? 1 : 0;
  const fade = clamp(distance / 80, 0, 1);
  const lit = blend(palette[(strata + shade) % 3], palette[Math.max(0, (strata + shade - 1) % 3)], .22 + fade * .16);
  // Night falls along the course and mist eats contrast with distance.
  const dim = 1 - nightAt(z) * .42 - mistAt(z).density * fade * .25;
  const [r, g, b] = lit.match(/\d+/g).map(Number);
  return `rgb(${Math.round(r * dim)},${Math.round(g * dim)},${Math.round(b * dim)})`;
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
  const sector = SECTORS[sectorIndexAt(z)];
  const x = Math.floor(z / 26) + (side > 0 ? 401 : 0);
  const pillar = hash2(x, 12) > 1 - sector.pillars ? 1 : 0;
  const arch = pillar && hash2(x, 77) > .78 ? 1 : 0; // more pairs bridged by a stone arch
  const archBoost = arch ? 105 : 0; // taller arch crowns lit by the low sun
  const ledge = 0.5 + .5 * Math.sin(z * .029 + side * 1.7);
  const protrusion = pillar ? (arch ? 18 + hash2(x, 53) * 20 : 6 + hash2(x, 53) * 15)
    : ledge * 3; // metres into the slot
  return {
    pillar, arch, ledge, protrusion,
    height: 110 + hash2(x, 41) * 145 + archBoost,
    spire: hash2(x, 67) > .82 ? 1 : 0,
  };
}

// A slower dusk: twilight settles early over the canyon and deepens to a
// full night by the finish; the sin keeps a faint breathing motion.
export function nightAt(z) {
  const t = clamp(z / WORLD_LENGTH, 0, 1);
  return clamp(.16 + .84 * Math.pow(t, 1.25) + Math.sin(z * .0008) * .04, 0, 1);
}

// Low mist banks, thickest over the salt lake; height is the bank ceiling.
export function mistAt(z) {
  const sector = SECTORS[sectorIndexAt(z)];
  const bank = .65 + .7 * fbm(z * .0016, 7.3);
  return {
    density: clamp(sector.mist * bank, 0, .85),
    height: floorY(z) + 14 + fbm(z * .003, 2.1) * 22,
    color: sector.haze,
  };
}

// Deterministic crosswind: sector base + slow gusts + pinch-gate acceleration.
// x pushes across the slot, y is lift/sink, z is headwind. Units ~m/s.
export function windAt(z, time = 0) {
  const sector = SECTORS[sectorIndexAt(z)];
  const gust = .55 + .45 * Math.sin(time * .35 + z * .0011) + .35 * (fbm(z * .002, time * .05) - .5);
  const gatePhase = (z % 1150) - 575;
  const venturi = 1 + Math.exp(-(gatePhase * gatePhase) / (2 * 150 * 150)) * .8;
  const strength = sector.wind * gust * venturi;
  return {
    x: Math.sin(z * .0013 + time * .22) * strength,
    y: Math.sin(z * .004 - time * .5) * strength * .28,
    z: -strength * .35,
    strength, gust,
  };
}

// Nearest natural arch (deterministic cells ~620 m): span across the slot,
// crown height above the floor. Returns null where no arch stands.
export function archAt(z) {
  const cell = Math.floor(z / 620);
  for (let c = cell - 1; c <= cell + 1; c++) {
    if (c < 1 || hash2(c, 91) < .42) continue;
    const az = c * 620 + 200 + hash2(c, 93) * 220;
    if (Math.abs(az - z) > 310) continue;
    return {
      z: az, x: centerX(az),
      span: channelHalfWidth(az),
      crownY: floorY(az) + 66 + hash2(c, 97) * 30,
      thickness: 7 + hash2(c, 99) * 6,
      distance: az - z,
    };
  }
  return null;
}

export function groundProfile(z, offset) {
  const ridge = Math.sin(offset * .08 + z * .01) * .3;
  const rocks = Math.max(0, fbm(offset * .05 + 9, z * .02) - .60) * 26;
  return floorY(z) + 4 + ridge * 9 + fbm(offset * .05, z * .02) * 2 + rocks;
}

// Fixed obstacle field: rock pillars, spires and arch legs leaning into the
// slot (never on the centreline, so a clean line always exists).
export function makeObstacles() {
  const list = [];
  // Epaisseur du champ : pas régulier de 230-420 m -> on enjambe 150-255 m,
  // donc ~80 obstacles sur 15 km (passe : ~40) avec des archées poussant le
  // plafond, des flèches (spire) et des piliers. Les archées se trouvent sur
  // la ligne centrale en cale : largeur .92 de la cale, jamais sur les parois.
  let lastArchCell = -99;
  for (let z = 420, i = 0; z < WORLD_LENGTH - 320; z += 150 + hash2(i, 131) * 105, i++) {
    if (hash2(i, 137) < .14) continue;
    const typeRoll = hash2(i, 139);
    const type = typeRoll < .28 ? 'spire'
      : typeRoll < .44 ? 'arch'
      : typeRoll < .60 ? 'arch-leg'
      : 'pillar';
    const arch = type === 'arch' ? archAt(z) : null;
    if (type === 'arch' && !arch) continue;
    const cell = arch ? Math.floor(arch.z / 620) : -1;
    if (type === 'arch' && cell === lastArchCell) continue;
    if (type === 'arch') lastArchCell = cell;
    const side = type === 'arch' ? 0 : (typeRoll > .5 ? 1 : -1);
    const edge = side < 0 ? canyonLeftEdge(z) : canyonRightEdge(z);
    const radius = type === 'arch' ? arch.span * .46
      : 6 + hash2(i, 149) * 9;
    const height = type === 'arch' ? arch.crownY - floorY(arch.z)
      : 42 + hash2(i, 151) * 72;
    const x = type === 'arch' ? centerX(z)
      : edge - side * (radius * .35 + hash2(i, 157) * 10);
    const y = type === 'arch'
      ? arch.crownY - height / 2
      : floorY(z) + height / 2;
    list.push({
      x, y, z, radius, height,
      side: type === 'arch' ? 0 : side,
      type,
      lean: (hash2(i, 173) - .5) * .22,
      span: type === 'arch' ? arch.span : 0,
      crownY: type === 'arch' ? arch.crownY : 0,
    });
  }
  return list;
}
export const OBSTACLES = makeObstacles();
export function obstaclesNear(z, range = 320) {
  return OBSTACLES.filter(o => Math.abs(o.z - z) <= range);
}

// Player feedback window: same scan radius as obstaclesNear so the HUD and the
// crash detector agree on which walls are closing in.
export const FEEDBACK_RANGE = 320;

// Immediate feedback: how close the canyon is squeezing the player right now.
// Deterministic in z, no state, no RNG. Returns pressure from the walls
// (obstacle clearance), pinch-gate squeeze, overhead arch, night dim and mist
// dimming, plus cue counts so the HUD can flash a near-wall warning. All cues
// stay on the safe side: centreline is always clear of obstacles by construction.
export function feedbackAt(z) {
  const sector = SECTORS[sectorIndexAt(z)];
  const half = channelHalfWidth(z) / 2;
  const near = obstaclesNear(z, FEEDBACK_RANGE);
  let worstPressure = 0;
  let pillarCues = 0;
  let archCues = 0;
  for (const o of near) {
    if (o.type === 'arch') { archCues++; continue; }
    const clearance = Math.abs(o.x - centerX(z)) - o.radius;
    const pressure = clamp(1 - clearance / Math.max(1, half), 0, 1);
    if (pressure > worstPressure) worstPressure = pressure;
    if (o.type === 'pillar') pillarCues++;
  }
  const gatePhase = (z % 1150) - 575;
  const pinchCue = Math.exp(-(gatePhase * gatePhase) / (2 * 150 * 150)) * (.55 + sector.pinch);
  const arch = archAt(z);
  const archCue = arch ? clamp(arch.span / Math.max(1, channelHalfWidth(z)), 0, 1) : 0;
  let urgency = clamp(worstPressure * .55 + pinchCue * .2 + archCue * .25, 0, 1);
  // Low light hides near misses; heavy mist eats contrast - both deepen the
  // player's dependence on HUD feedback (night/brume angle of this slot).
  urgency = clamp(urgency * (1 + nightAt(z) * .18) - mistAt(z).density * .12, 0, 1);
  return {
    urgency,
    wallPressure: worstPressure,
    pillarCues,
    archCues,
    pinchCue,
    archCue,
    nearWall: worstPressure > .7,
    flash: urgency > .75,
    breath: channelHalfWidth(z),
  };
}

export function feedbackSweep() {
  let samples = 0, urgencySum = 0, nearWallTicks = 0, pinchGates = 0, archCuesTotal = 0, flashTicks = 0;
  for (let z = 0; z < WORLD_LENGTH; z += COURSE_STEP) {
    const f = feedbackAt(z);
    samples++;
    urgencySum += f.urgency;
    if (f.nearWall) nearWallTicks++;
    if (f.pinchCue > .4) pinchGates++;
    archCuesTotal += f.archCues;
    if (f.flash) flashTicks++;
  }
  return {
    samples,
    avgUrgency: urgencySum / samples,
    nearWallTicks,
    pinchGates,
    archCuesTotal,
    flashTicks,
  };
}

export function canyonLeftEdge(z) {
  const wobble = Math.sin(z * .013) * 8 + Math.sin(z * .031 + 2) * 3.5;
  return centerX(z) - channelHalfWidth(z) * .5 + wobble;
}

export function canyonRightEdge(z) {
  const wobble = Math.sin(z * .015 + 1.7) * 9 + Math.sin(z * .026) * 4;
  return centerX(z) + channelHalfWidth(z) * .5 + wobble;
}

export function makeCoursePoints() {
  const rings = [];
  for (let s = 0; s < SECTORS.length; s++) {
    const sector = SECTORS[s];
    const random = mulberry(sector.seed);
    let side = s % 2 ? -1 : 1;
    for (let i = 0; i < sector.rings; i++) {
      const fraction = (i + 1) / (sector.rings + 1);
      const z = lerp(sector.start, sector.end, fraction);
      const half = channelHalfWidth(z) * .5;
      const stagger = side * half * (.28 + random() * .32 + s * .035);
      side = -side;
      const margin = Math.min(sector.radius * .72, channelHalfWidth(z) * .30);
      const x = clamp(centerX(z) + stagger, canyonLeftEdge(z) + margin, canyonRightEdge(z) - margin);
      const band = i % 2 === 0 ? 32 : 49;
      const y = floorY(z) + band + s * 3 + Math.sin(z * .013 + s) * 13 + (random() - .5) * 15;
      rings.push({
        x, y, z, sector: s,
        radius: sector.radius * (.88 + random() * .1 - s * .012),
        bend: Math.cos(z * .007),
        difficulty: s + fraction,
      });
    }
  }
  rings.push({ x: centerX(WORLD_LENGTH - 160), y: floorY(WORLD_LENGTH - 160) + 42,
    z: WORLD_LENGTH - 160, sector: SECTORS.length - 1, radius: 104, finish: true });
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
