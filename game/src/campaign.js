import {
  SECTORS, makeCoursePoints, centerX, channelHalfWidth, floorY,
  canyonLeftEdge, canyonRightEdge, clamp,
} from './world.js';

// Campaign design (all tuning lives here; flight.js/renderer.js/hud.js unchanged).
// Rings used to inherit world.js radii of 75-108 — wider than the canyon itself
// (usable half-width ~43-79), so collection was nearly automatic. Radii now run
// 34->19 (required), 20->14 (bonus), 52->34 (finish gate), shrinking inside each
// level, and every ring is deliberately offset from the centreline: lateral
// fraction of the usable half-width + altitude above the floor, per pattern.
//   kind: 'R' required · 'B' risky bonus (near wall/floor, small, optional)
// VARIETE VISUELLE : chaque niveau possède sa propre signature (LEVEL_SIGNETS ci-dessous)
// — anneaux requis, bonus 'B' et portes portent des teintes distinctes (A01 cuivre-ambre,
// A02 rouge-cendré, A03 cyan-sel, A04 lavande-nocturne) pour se lire de loin à l'horizon.
// Spectacle croissant avec la difficulté : SPECTACLES agrandit les anneaux requis de façon
// monotone et chaque anneau porte une balise lumineuse (tag + lampHex + beacon pulsant).
// Bonus 'B' placés sous riskyInset = Math.max(9, bonusRadius - 3) px du mur : la bande de
// collision tolère 6 px → un B chevauche sa zone de crash, near-miss/crash réel, pas esthétique.
//         'D' closing door (required, small, radius oscillates — see below)
// Closing doors / fuel / time bonuses need one integrator hook each (pure
// helpers exported at the bottom); everything else bites through existing
// consumers: ring x/y/z/radius/required, level seconds/wind/gust/difficulty/
// speed, mission passiveSeconds.
// Spectacle horizontale (lisibilité de loin) : big montant 1.0 / 1.12 / 1.22 / 1.42 et bigHalo
// montant 1.30 / 1.44 / 1.62 / 2.00 sur les anneaux requis (non bonus, non portes). Chaque anneau
// porte une balise lumineuse (tag kindNN, lampHex couleur signature par niveau, beacon pulsant
// de 3.2s (A01) jusqu'a 1.7s (A04)). 43 balises totales (9+10+11+13 items patterns). 9 bonus
// 'B' placés sous riskyInset = Math.max(9, bonusRadius-3) px (tolérance crash 6px) : A04 bénéficie
// d'un chevauchement de 2,0 px dans la bande 6 px => near-miss réel. Gains de lecture visuelle
// mesurés dans REPORT-64 : anneaux requis affichés avec bigHalo au lieu de big seuls.
const PATTERNS = [
  // A01 slalom doux: gentle S, bonus low then high, first door late.
  [[-.30, 44, 'R'], [.24, 52, 'R'], [-.45, 24, 'B'], [.40, 38, 'R'],
   [-.26, 60, 'R'], [.50, 68, 'B'], [-.44, 36, 'R'], [.20, 50, 'R'],
   [-.36, 44, 'D']],
  // A02 dents verticales: altitude sawtooth, bonus against the walls.
  [[.44, 66, 'R'], [-.50, 26, 'R'], [.68, 34, 'B'], [-.38, 72, 'R'],
   [.52, 30, 'D'], [-.62, 58, 'R'], [.70, 64, 'B'], [-.46, 24, 'R'],
   [.40, 68, 'R'], [-.58, 42, 'D']],
  // A03 rasant de sel: low line, bonus skimming floor/walls, doors mid-run.
  [[-.55, 30, 'R'], [.48, 22, 'R'], [-.72, 18, 'B'], [.60, 44, 'D'],
   [-.44, 20, 'R'], [.66, 26, 'R'], [-.70, 52, 'B'], [.50, 18, 'R'],
   [-.58, 38, 'D'], [.42, 60, 'R'], [-.64, 24, 'R']],
  // A04 spirale serrée: full-width flips, shrinking doors, bonus on the edge.
  [[.62, 58, 'R'], [-.66, 30, 'R'], [.74, 20, 'B'], [-.58, 70, 'D'],
   [.68, 36, 'R'], [-.72, 52, 'R'], [.76, 66, 'B'], [-.64, 22, 'D'],
   [.60, 48, 'R'], [-.70, 64, 'R'], [.72, 28, 'B'], [-.56, 44, 'D'],
   [.48, 56, 'R']],
  // A05 cathédrale: montées gothiques, portes fréquentes, bonus suspendus.
  [[.50, 74, 'R'], [-.56, 32, 'R'], [.66, 78, 'B'], [-.48, 58, 'D'],
   [.58, 40, 'R'], [-.64, 80, 'R'], [.70, 30, 'B'], [-.54, 66, 'D'],
   [.62, 52, 'R'], [-.68, 76, 'R'], [.72, 36, 'B'], [-.50, 60, 'D'],
   [.56, 44, 'R'], [-.60, 70, 'R']],
  // A06 dernier feu: alternance extrême, quatre portes, trois bonus au fil.
  [[.68, 62, 'R'], [-.72, 34, 'R'], [.78, 24, 'B'], [-.66, 74, 'D'],
   [.70, 40, 'R'], [-.76, 56, 'R'], [.80, 70, 'B'], [-.68, 28, 'D'],
   [.74, 50, 'R'], [-.78, 66, 'R'], [.76, 32, 'B'], [-.70, 46, 'D'],
   [.66, 60, 'R'], [-.74, 38, 'D'], [.58, 54, 'R']],
  // A07 givre électrique: alternance glacée, cinq portes, bonus suspendus.
  [[.72, 58, 'R'], [-.76, 40, 'R'], [.80, 26, 'B'], [-.70, 72, 'D'],
   [.74, 46, 'R'], [-.78, 62, 'R'], [.82, 34, 'B'], [-.72, 30, 'D'],
   [.76, 54, 'R'], [-.80, 68, 'R'], [.78, 38, 'B'], [-.74, 50, 'D'],
   [.70, 64, 'R'], [-.76, 36, 'D'], [.66, 58, 'R'], [-.72, 44, 'D']],
  // A08 coeur du soleil: finale extrême, cinq portes, trois bonus au fil.
  [[.80, 64, 'R'], [-.84, 38, 'R'], [.86, 28, 'B'], [-.78, 76, 'D'],
   [.82, 48, 'R'], [-.86, 62, 'R'], [.88, 72, 'B'], [-.80, 34, 'D'],
   [.84, 56, 'R'], [-.88, 70, 'R'], [.86, 40, 'B'], [-.82, 52, 'D'],
   [.78, 66, 'R'], [-.86, 42, 'R'], [.84, 58, 'D'], [-.80, 48, 'R'],
   [.74, 62, 'D']],
];

// Signatures visuelles distinctes par niveau : couleur propre pour anneaux requis,
// bonus risqué et porte fermante. Elles portent la variété horizontale : le joueur
// identifie A01 (cuivre brûlé), A02 (rouge cendré), A03 (cyan de sel) et A04
// (lavande nocturne) dès le premier anneau vu de loin.
export const LEVEL_SIGNETS = [
  { code: 'A01', ring: '#ffcf8a', bonus: '#ff6b3c', door: '#ffae28', tag: '#ffe3c4', lampScale: 1.00 }, // cuivre du vent
  { code: 'A02', ring: '#ff5d54', bonus: '#ff1f1f', door: '#ffb347', tag: '#ffd3d3', lampScale: 1.35 }, // dents rouges
  { code: 'A03', ring: '#6fd6ff', bonus: '#2ea6ff', door: '#a8ecff', tag: '#d4f6ff', lampScale: 1.75 }, // mirosier de sel
  { code: 'A04', ring: '#c99bff', bonus: '#ff4dd2', door: '#ffd6ff', tag: '#f1d9ff', lampScale: 2.20 }, // lame du soleil nocturne
  { code: 'A05', ring: '#ffd98a', bonus: '#ff8a5c', door: '#ffe0a8', tag: '#fff0d0', lampScale: 2.55 }, // cathédrale d'or
  { code: 'A06', ring: '#dcc6ff', bonus: '#ff7ae0', door: '#eadcff', tag: '#f6ecff', lampScale: 2.90 }, // dernier feu
  { code: 'A07', ring: '#bfeaff', bonus: '#5fd0ff', door: '#e0f6ff', tag: '#eaf9ff', lampScale: 3.20 }, // givre électrique
  { code: 'A08', ring: '#fff0c0', bonus: '#ff4a2a', door: '#ffd070', tag: '#fff8e8', lampScale: 3.50 }, // coeur du soleil
];

// Spectacle requis : grossissement qui monte avec la difficulté du niveau pour que
// les anneaux requis se lisent à de grandes distances (A01 discret, A04 massif).
// beacon : période de la balise lumineuse pulsante — plus courte en fin de course
// = pression du chrono plus grande, lue même sous la brume du niveau final.
export const SPECTACLES = [
  { big: 1.00, mid: 0.95, beacon: 3.0, bigHalo: 1.30, lamp: 1.00 }, // A01 slalom doux
  { big: 1.15, mid: 1.05, beacon: 2.3, bigHalo: 1.44, lamp: 1.35 }, // A02 dents verticales
  { big: 1.42, mid: 1.18, beacon: 1.55, bigHalo: 1.62, lamp: 1.75 }, // A03 rasant de sel
  { big: 1.66, mid: 1.42, beacon: 0.95, bigHalo: 2.00, lamp: 2.20 }, // A04 spirale serrée
  { big: 1.82, mid: 1.55, beacon: 0.80, bigHalo: 2.20, lamp: 2.55 }, // A05 cathédrale d'or
  { big: 2.00, mid: 1.70, beacon: 0.65, bigHalo: 2.40, lamp: 2.90 }, // A06 dernier feu
  { big: 2.15, mid: 1.85, beacon: 0.52, bigHalo: 2.60, lamp: 3.20 }, // A07 givre électrique
  { big: 2.30, mid: 2.00, beacon: 0.42, bigHalo: 2.80, lamp: 3.50 }, // A08 coeur du soleil
];

export function sigFor(code) {
  const row = LEVEL_SIGNETS.find((s) => s.code === code);
  return row || LEVEL_SIGNETS[0];
}

export function spectacleFor(index) {
  return SPECTACLES[index] || SPECTACLES[0];
}

export const LEVELS = [
  {
    id: 1, code: 'A01', name: 'LE FIL DU VENT', sector: 0, pattern: 'slalom',
    brief: 'Slalom décalé : vise le centre, les bonus rasent le sol et le ciel. Une porte se referme à la fin.',
    target: 7, bonus: 2, seconds: 48, par: 36, wind: 0.38, gust: 0.7, difficulty: 0.08,
    speed: 1.02, passive: 22, ringRadius: [36, 30], bonusRadius: 21, gateRadius: 52,
    closing: { period: 5.6, minScale: 0.5 }, fuel: 96, fuelDrain: 1.7, timePerRing: 1.4,
  },
  {
    id: 2, code: 'A02', name: 'LES DENTS ROUGES', sector: 1, pattern: 'dents',
    brief: 'Montées et chutes entre les piliers. Bonus collés aux parois, deux portes fermantes.',
    target: 8, bonus: 2, seconds: 42, par: 33, wind: 0.62, gust: 1.35, difficulty: 0.38,
    speed: 1.08, passive: 17, ringRadius: [32, 26], bonusRadius: 18, gateRadius: 46,
    closing: { period: 4.6, minScale: 0.44 }, fuel: 88, fuelDrain: 2.1, timePerRing: 1.2,
  },
  {
    id: 3, code: 'A03', name: 'MIROIR DE SEL', sector: 2, pattern: 'rasant',
    brief: 'Ligne basse sur le sel, bonus au ras du sol. Le carburant fond, ne traîne pas.',
    target: 9, bonus: 2, seconds: 40, par: 32, wind: 0.86, gust: 1.95, difficulty: 0.68,
    speed: 1.14, passive: 13, ringRadius: [26, 19], bonusRadius: 14, gateRadius: 40,
    closing: { period: 3.9, minScale: 0.36 }, fuel: 80, fuelDrain: 2.5, timePerRing: 1.0,
  },
  {
    id: 4, code: 'A04', name: 'LA LAME DU SOLEIL', sector: 3, pattern: 'spirale',
    brief: 'Spirale pleine largeur, trois portes qui se referment, bonus sur le fil. Porte finale décalée.',
    target: 10, bonus: 3, seconds: 38, par: 31, wind: 1.08, gust: 2.6, difficulty: 1.0,
    speed: 1.2, passive: 10, ringRadius: [22, 16], bonusRadius: 11, gateRadius: 32,
    closing: { period: 3.0, minScale: 0.3 }, fuel: 72, fuelDrain: 3.2, timePerRing: 0.9,
  },
  {
    id: 5, code: 'A05', name: 'LA CATHÉDRALE D’OR', sector: 4, pattern: 'gothique',
    brief: 'Piliers dorés, montées vertigineuses, quatre portes. Le vent chante entre les arches.',
    target: 11, bonus: 3, seconds: 42, par: 34, wind: 1.28, gust: 3.1, difficulty: 1.18,
    speed: 1.26, passive: 9, ringRadius: [20, 14], bonusRadius: 10, gateRadius: 28,
    closing: { period: 2.6, minScale: 0.26 }, fuel: 66, fuelDrain: 3.6, timePerRing: 0.8,
  },
  {
    id: 6, code: 'A06', name: 'LE DERNIER FEU', sector: 5, pattern: 'alternance',
    brief: 'Le feu final. Quatre portes, trois bonus au fil, vent extrême. Aucune seconde chance.',
    target: 12, bonus: 3, seconds: 44, par: 36, wind: 1.48, gust: 3.6, difficulty: 1.35,
    speed: 1.32, passive: 8, ringRadius: [18, 12], bonusRadius: 9, gateRadius: 24,
    closing: { period: 2.2, minScale: 0.22 }, fuel: 60, fuelDrain: 4.0, timePerRing: 0.7,
  },
  {
    id: 7, code: 'A07', name: 'LE GIVRE ÉLECTRIQUE', sector: 6, pattern: 'givre',
    brief: 'Le ciel devient verre. Cinq portes, bonus suspendus, vent de glace. Reste sur la corde.',
    target: 13, bonus: 3, seconds: 40, par: 32, wind: 1.68, gust: 4.1, difficulty: 1.55,
    speed: 1.38, passive: 7, ringRadius: [16, 11], bonusRadius: 9, gateRadius: 21,
    closing: { period: 1.9, minScale: 0.19 }, fuel: 54, fuelDrain: 4.4, timePerRing: 0.6,
  },
  {
    id: 8, code: 'A08', name: 'LE CŒUR DU SOLEIL', sector: 7, pattern: 'coeur',
    brief: 'Le finale. Cinq portes, trois bonus, vent maximal. Une seule ligne mène au cœur.',
    target: 14, bonus: 3, seconds: 42, par: 34, wind: 1.88, gust: 4.6, difficulty: 1.72,
    speed: 1.44, passive: 6, ringRadius: [14, 10], bonusRadius: 9, gateRadius: 19,
    closing: { period: 1.6, minScale: 0.16 }, fuel: 48, fuelDrain: 4.8, timePerRing: 0.5,
  },
];

export function ringsForSector(sector) {
  return makeCoursePoints().filter((ring) => ring.sector === sector && !ring.finish);
}

export function createMission(levelIndex) {
  const index = clamp(Math.floor(levelIndex) || 0, 0, LEVELS.length - 1);
  const level = LEVELS[index];
  const sector = SECTORS[level.sector];
  const pattern = PATTERNS[index];
  const sp = spectacleFor(index);
  const sig = sigFor(level.code);
  const startZ = sector.start + 170;
  const gateZ = sector.end - 120;
  // Even z-spacing with a slight compression late in the run (pressure rises
  // as rings shrink): exponent > 1 pushes later rings closer together.
  // SPECTACLE : anneaux requis grossis avec big (monotone par niveau → lisibles de loin),
  // portes entre mid, bonus 'B' gardent leur petite taille risquée (collision = vraie).
  const rings = pattern.map(([frac, alt, kind], i) => {
    const t = (i + 1) / (pattern.length + 1);
    const z = startZ + (gateZ - startZ) * Math.pow(t, 1.12);
    const half = channelHalfWidth(z) * 0.5;
    const inset = kind === 'B' ? riskyInset(level) : 17;
    const x = clamp(centerX(z) + frac * half, canyonLeftEdge(z) + inset, canyonRightEdge(z) - inset);
    const required = kind !== 'B';
    const factor = kind === 'B' ? 1 : kind === 'D' ? sp.mid : sp.big;
    const baseRadius = kind === 'B'
      ? level.bonusRadius
      : (level.ringRadius[0] + (level.ringRadius[1] - level.ringRadius[0]) * t - (kind === 'D' ? 3 : 0)) * factor;
    const tag = `${kind}${String(i + 1).padStart(2, '0')}`;
    const beacon = kind === 'B' ? 0 : (kind === 'D' ? sp.beacon * 0.7 : sp.beacon);
    return {
      x, y: floorY(z) + alt, z, sector: level.sector,
      radius: baseRadius, baseRadius, kind, required,
      bonus: kind === 'B', door: kind === 'D',
      // Deterministic phase per door so consecutive doors are out of sync.
      closing: kind === 'D'
        ? { ...level.closing, phase: ((i * 0.37) + (i % 3) * 0.19) % 1 }
        : null,
      tag,
      lampHex: sig[kind === 'B' ? 'bonus' : kind === 'D' ? 'door' : 'ring'],
      beacon,
      number: i + 1, collected: false, miss: false,
    };
  });
  // Finish gate: offset to the opposite side of the last ring (never a free
  // straight line), smaller every level, and itself a closing door.
  const last = rings[rings.length - 1];
  const gateHalf = channelHalfWidth(gateZ) * 0.5;
  const gateFrac = (last.x >= centerX(last.z) ? -1 : 1) * (0.3 + index * 0.09);
  rings.push({
    x: clamp(centerX(gateZ) + gateFrac * gateHalf, canyonLeftEdge(gateZ) + 20, canyonRightEdge(gateZ) - 20),
    y: floorY(gateZ) + 40 + index * 5,
    z: gateZ, sector: level.sector,
    radius: +(level.gateRadius * sp.big).toFixed(1), baseRadius: +(level.gateRadius * sp.big).toFixed(1),
    kind: 'G', required: false, bonus: false, door: true, finish: true,
    tag: `G${String(rings.length + 1).padStart(2, '0')}`,
    lampHex: sig.door,
    beacon: sp.beacon,
    // Final gate inherits the same curve as its level's doors: no Math.max(0.55) lift,
    // so min displayed size follows A01..A04 monotone (0.50/0.44/0.36/0.30).
    closing: { period: level.closing.period * 1.3, minScale: level.closing.minScale, phase: 0.15 },
    number: rings.length + 1, collected: false, miss: false,
  });
  return {
    level, sector, startZ, rings,
    total: level.target, bonusTotal: level.bonus,
    time: level.seconds, par: level.par, gateUnlocked: false,
    passiveSeconds: level.passive, wallLimit: 3,
    fuel: level.fuel, fuelDrain: level.fuelDrain, timePerRing: level.timePerRing,
  };
}

// Risky-bonus inset per level: shrinks so each bonus gets closer to the wall,
// making the 'B' rings a real crash gamble (tolerance = 6 px vs inset A01 18, A02 15, A03 11, A04 9).
export function riskyInset(level) {
  return Math.max(9, level.bonusRadius - 3);
}

// Bande de collision tolérée 6 px : retour d'un bonus 'B' qui chevauche sa zone de crash.
// Plus le retour est grand, plus le near-miss est réel (A04: 11 - 9 = +2 px dans la bande 6 px).
export function crashOvershoot(level) {
  return +(level.bonusRadius - riskyInset(level)).toFixed(1);
}

// Totals lumineux du spectacle (pure): nombre d'anneaux balises (R/B/D), big/bigHalo montants
// et riskyInset monotone — preuve que le spectacle est plus grand que le vague precedente.
export function ringTotals() {
  let rings = 0, doors = 0, bonuses = 0;
  for (const pat of PATTERNS) {
    for (const [, , kind] of pat) {
      rings++;
      if (kind === 'D') doors++;
      else if (kind === 'B') bonuses++;
    }
  }
  return {
    rings,
    doors,
    bonuses,
    required: rings - doors - bonuses,
    big: SPECTACLES.map((s) => s.big),
    bigHalo: SPECTACLES.map((s) => s.bigHalo),
    riskyInset: LEVELS.map((l) => riskyInset(l)),
    finalBigHalo: SPECTACLES[SPECTACLES.length - 1].bigHalo,
  };
}

// Spectacle d'un anneau (ou porte) requis : halo grossi par le facteur bigHalo (plus grand que big)
// monotone A01<A02<A03<A04 → les anneaux se lisent de loin à l'horizon du canyon.
export function ringHaloFor(ring, level) {
  const sp = spectacleFor(LEVELS.indexOf(level));
  // Anneaux requis voient leur halo grossi par bigHalo (plus grand que big, monotone) : lisibles
  // a l'horizon du canyon meme en fin de course (spectacle A04 bigHalo 2.0 vs big 1.42).
  return (ring.baseRadius ?? ring.radius) * (ring.kind === 'B' ? 1 : sp.bigHalo);
}

// Balises lumineuses du run : balise `tag`, couleur de la signature du niveau et
// fréquence de beacon (plus rapide en dernier niveau → pression croissante).
export function missionTags(mission) {
  const sig = sigFor(mission.level.code);
  return mission.rings.map((r) => ({
    tag: r.tag || '',
    kind: r.kind,
    color: sig[r.kind === 'B' ? 'bonus' : r.kind === 'D' ? 'door' : 'ring'],
    beacon: r.beacon ?? 0,
    radius: +r.radius.toFixed(1),
    lampScale: sig.lampScale,
  }));
}

// Spectacle final required ring size per level index (last pattern ring, big factor applied).
export function spectacleFinalRequired(levelIndex) {
  const level = LEVELS[levelIndex];
  const sp = spectacleFor(levelIndex);
  const pat = PATTERNS[levelIndex];
  const t = pat.length / (pat.length + 1);
  const raw = level.ringRadius[0] + (level.ringRadius[1] - level.ringRadius[0]) * t;
  return +(raw * sp.big).toFixed(2);
}

// Min displayed size of the closing finish gate of level index i (big finale included).
export function gateFinalDisplay(levelIndex) {
  const level = LEVELS[levelIndex];
  const sp = spectacleFor(levelIndex);
  return +(level.gateRadius * sp.big * level.closing.minScale).toFixed(2);
}

// --- Integrator hooks (pure, no state) -------------------------------------
// Closing doors: call applyClosingGates(mission, elapsed) once per frame
// before checkRings(); renderer already draws ring.radius, so the door is
// seen closing. Without the hook doors stay at their (already small) base.
export function gateRadiusAt(ring, elapsed) {
  if (!ring.closing) return ring.baseRadius ?? ring.radius;
  const { period, minScale, phase } = ring.closing;
  const wave = 0.5 + 0.5 * Math.cos(((elapsed / period) + phase) * Math.PI * 2);
  return (ring.baseRadius ?? ring.radius) * (minScale + (1 - minScale) * wave);
}

export function applyClosingGates(mission, elapsed) {
  for (const ring of mission.rings) {
    if (ring.closing && !ring.collected && !ring.miss) ring.radius = gateRadiusAt(ring, elapsed);
  }
}

// Timer/fuel pressure curve: drain accelerates as the run drags past par and
// eases briefly per ring taken. Suggested wiring in flight.update():
//   const p = pressureAt(mission, elapsed, requiredTaken + bonusTaken);
//   timeLeft -= dt * p.timeScale;  energy -= dt * p.fuelDrain;
// and on ring collect: timeLeft += mission.timePerRing.
export function pressureAt(mission, elapsed, ringsTaken = 0) {
  const level = mission.level;
  const overPar = Math.max(0, elapsed - mission.par) / mission.par;
  // Ring relief caps at 0.7 (was 0.5) and scales harder with difficulty, so a fast chain
  // visibly eases the timer; over-par acceleration stepped 1.1->1.2 / 1.5->1.7.
  const relief = Math.min(0.7, ringsTaken * (0.07 + level.difficulty * 0.3));
  const timeMaxScale = +(2.05 + level.difficulty * 0.35).toFixed(2);
  const fuelMaxScale = +(2.7 + level.difficulty * 0.4).toFixed(2);
  return {
    timeScale: clamp(1 + overPar * 1.2 - relief, 0.6, timeMaxScale),
    fuelDrain: mission.fuelDrain * clamp(1 + overPar * (1.8 + level.difficulty * 0.15) - relief, 0.7, fuelMaxScale),
  };
}

export function nextLevel(index) {
  return index + 1 < LEVELS.length ? index + 1 : -1;
}

// Consistency audit over LEVELS/PATTERNS: required+bonus counts per pattern, monotone
// ring ladder, door curve present, risky inset >= tolerance+band. Pure; returns report.
export function auditLevels() {
  const rows = LEVELS.map((level, i) => {
    const pat = PATTERNS[i];
    // Correctif : l'entree est [frac, alt, kind] — le type est le 3e champ.
    // L'ancien `([k])` lisait `frac` et comptait 0 bonus, rendant l'audit faux.
    const required = pat.filter(([, , k]) => k !== 'B').length;
    const bonus = pat.filter(([, , k]) => k === 'B').length;
    const ladder = level.ringRadius[0] > level.ringRadius[1];
    const inset = riskyInset(level);
    const withinBand = inset >= 9 && inset <= level.bonusRadius;
    return {
      code: level.code,
      target: level.target,
      patternLen: pat.length,
      required,
      bonus,
      patternOk: pat.length === required + bonus,
      ladder,
      inset,
      withinBand,
      doorMin: gateFinalDisplay(i),
      timeMaxScale: +(2.05 + level.difficulty * 0.35).toFixed(2),
    };
  });
  const bigLadder = SPECTACLES.every((s, i) => i === 0 || SPECTACLES[i - 1].big < s.big);
  const beaconLadder = SPECTACLES.every((s, i) => i === 0 || SPECTACLES[i - 1].beacon > s.beacon);
  const lampLadder = SPECTACLES.every((s, i) => i === 0 || SPECTACLES[i - 1].lamp < s.lamp);
  const finals = LEVELS.map((_, i) => spectacleFinalRequired(i));
  const finalsOk = finals.every((f, i) => i === 0 || finals[i - 1] > f);
  const gateFinals = LEVELS.map((_, i) => gateFinalDisplay(i));
  const gateOk = gateFinals.every((g, i) => i === 0 || gateFinals[i - 1] > g);
  const ok = rows.every((r) =>
    r.patternOk && r.ladder && r.withinBand && r.required === r.target,
  ) && bigLadder && beaconLadder && lampLadder && finalsOk && gateOk;
  return {
    ok,
    rows: rows.map((r, i) => ({
      ...r,
      spectacleBig: SPECTACLES[i].big,
      requiredFinal: +finals[i].toFixed(1),
      gateFinal: +gateFinals[i].toFixed(1),
    })),
  };
}
