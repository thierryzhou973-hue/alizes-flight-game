// v2.0 — Audit de contenu (headless, déterministe).
// Mesure ce qui est réellement livré : nombre de secteurs/niveaux/anneaux,
// audit de cohérence, et robustesse de createMission sur tous les niveaux.
import { LEVELS, createMission, auditLevels, nextLevel, ringTotals } from './game/src/campaign.js';
import { SECTORS, WORLD_LENGTH, makeCoursePoints } from './game/src/world.js';

const audit = auditLevels();
const totals = ringTotals();
const missions = LEVELS.map((_, i) => {
  const m = createMission(i);
  const bad = m.rings.filter((r) => !Number.isFinite(r.x) || !Number.isFinite(r.y) ||
    !Number.isFinite(r.z) || r.radius <= 0);
  return { code: m.level.code, rings: m.rings.length, required: m.total,
    bonus: m.bonusTotal, invalid: bad.length,
    sector: m.level.sector, zStart: Math.round(m.startZ), zGate: Math.round(m.rings.at(-1).z) };
});

const allFinite = missions.every((m) => m.invalid === 0);
const chain = LEVELS.map((_, i) => nextLevel(i));
const chainOk = chain.slice(0, -1).every((v, i) => v === i + 1) && chain.at(-1) === -1;
const course = makeCoursePoints();
const result = {
  type: 'alizes_content_audit_v3_workbuddy',
  sectors: SECTORS.length,
  worldLength: WORLD_LENGTH,
  levels: LEVELS.length,
  rings: totals.rings,
  doors: totals.doors,
  bonuses: totals.bonuses,
  coursePoints: course.length,
  auditOk: audit.ok,
  missionFinite: allFinite,
  levelChainOk: chainOk,
  missions,
  ok: audit.ok && allFinite && chainOk && LEVELS.length === 8 && SECTORS.length === 8,
};
console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exitCode = 1;
