import { SECTORS, makeCoursePoints } from './world.js';

export const LEVELS = [
  {
    id: 1, code: 'A01', name: 'LE FIL DU VENT', sector: 0,
    brief: 'Traverse la goulotte et apprends la corde. Les anneaux restaurent ton souffle.',
    target: 7, seconds: 105, wind: 0.15, gust: 0.0,
  },
  {
    id: 2, code: 'A02', name: 'LES DENTS ROUGES', sector: 1,
    brief: 'Les piliers coupent la lumière. Garde de la marge et traverse huit anneaux.',
    target: 8, seconds: 112, wind: 0.3, gust: 0.7,
  },
  {
    id: 3, code: 'A03', name: 'MIROIR DE SEL', sector: 2,
    brief: 'Le sel efface les repères. Vole assez haut pour voir la ligne, assez bas pour la tenir.',
    target: 9, seconds: 118, wind: 0.22, gust: 1.2,
  },
  {
    id: 4, code: 'A04', name: 'LA LAME DU SOLEIL', sector: 3,
    brief: 'La dernière gorge se ferme sur l’horizon. Franchis dix anneaux puis la porte d’arrivée.',
    target: 10, seconds: 130, wind: 0.4, gust: 1.7,
  },
];

export function ringsForSector(sector) {
  return makeCoursePoints().filter((ring) => ring.sector === sector && !ring.finish);
}

export function createMission(levelIndex) {
  const level = LEVELS[levelIndex];
  const sector = SECTORS[level.sector];
  const allRings = ringsForSector(level.sector);
  const source = allRings.slice(-level.target);
  const startZ = sector.start + 170;
  const rings = source.map((ring, index) => ({ ...ring, number: index + 1, collected: false, miss: false }));
  rings.push({
    x: rings[rings.length - 1].x,
    y: rings[rings.length - 1].y,
    z: sector.end - 120,
    sector: level.sector,
    radius: 118,
    finish: true,
    number: rings.length + 1,
    collected: false,
  });
  return {
    level, sector, startZ, rings, total: level.target,
    time: level.seconds, gateUnlocked: false,
  };
}

export function nextLevel(index) {
  return index + 1 < LEVELS.length ? index + 1 : -1;
}
