// ALIZÉS Fusion v3 — contenu hérité de l'ancienne version cinéma, réécrit original :
// mode Marathon (TAB), médailles persistées, traînées cosmétiques (T), XP/rang pilote.
// Module autonome : lit window.__alizes.sortie, ne modifie le gameplay que pour
// le bonus Marathon (+30 s par palier de 1 000 m), comme dans l'ancienne version.
const KEY = 'alizes-fusion-v3';
const TRAILS = [
  { name: 'OR', color: '#ffc94d', xp: 0 },
  { name: 'CYAN', color: '#4dd8ff', xp: 1500 },
  { name: 'MAGENTA', color: '#ff4dd2', xp: 4000 },
];
const RANKS = [[0, 'CADET'], [1500, 'PILOTE'], [4000, 'AS'], [9000, 'LÉGENDE']];
const MEDALS = [
  ['premier-anneau', 'Premier anneau', s => s.ringsTaken >= 1],
  ['combo-5', 'Combo ×5', s => s.bestCombo >= 5],
  ['combo-10', 'Combo ×10', s => s.bestCombo >= 10],
  ['sans-choc', 'Sans choc', s => s.ringsTaken >= 5 && s.wallHits === 0],
  ['frisson', 'Frisson ×5', s => s.nearMisses >= 5],
  ['score-5000', '5 000 points', s => s.score >= 5000],
  ['anneaux-10', '10 anneaux', s => s.ringsTaken >= 10],
  ['marathon-2km', 'Marathon 2 km', (s, f) => f.marathonBest >= 2000],
  ['precision', 'Précision ×3', s => s.precisionTaken >= 3],
];
let save = { xp: 0, medals: [], trail: 0, marathonBest: 0 };
try { save = { ...save, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* hors ligne */ }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* ignore */ } };

const chip = document.createElement('div');
chip.id = 'fusion-v3';
chip.style.cssText = 'position:fixed;left:14px;bottom:14px;z-index:30;pointer-events:none;' +
  'font:600 12px/1.5 system-ui,sans-serif;letter-spacing:.08em;color:#ffe9b8;' +
  'background:rgba(20,10,4,.55);border:1px solid rgba(255,201,77,.45);border-radius:10px;padding:6px 10px';
const popup = document.createElement('div');
popup.style.cssText = 'position:fixed;left:50%;top:16%;transform:translateX(-50%);z-index:31;pointer-events:none;' +
  'font:800 20px system-ui,sans-serif;letter-spacing:.12em;color:#ffc94d;text-shadow:0 2px 14px #000;opacity:0;transition:opacity .3s';
document.body.append(chip, popup);

let marathon = false, palier = 0, lastScore = 0, popupUntil = 0;
const rank = () => RANKS.filter(([xp]) => save.xp >= xp).pop()[1];
function show(text) { popup.textContent = text; popup.style.opacity = 1; popupUntil = performance.now() + 2200; }

addEventListener('keydown', e => {
  if (e.key === 'Tab') { e.preventDefault(); marathon = !marathon; palier = 0; show(marathon ? 'MODE MARATHON' : 'MODE DESCENTE'); }
  if (e.key.toLowerCase() === 't') {
    const next = (save.trail + 1) % TRAILS.length;
    if (save.xp >= TRAILS[next].xp) { save.trail = next; persist(); show('TRAÎNÉE ' + TRAILS[next].name); }
    else show('TRAÎNÉE ' + TRAILS[next].name + ' · ' + TRAILS[next].xp + ' XP');
  }
});

setInterval(() => {
  const s = window.__alizes?.sortie;
  if (!s) return;
  if (s.score > lastScore) { save.xp += s.score - lastScore; persist(); }
  lastScore = s.score;
  const dist = Math.max(0, Math.round(s.air?.z || 0));
  if (marathon && s.mode === 'flying') {
    save.marathonBest = Math.max(save.marathonBest, dist);
    const p = Math.floor(dist / 1000);
    if (p > palier) { palier = p; s.timeLeft += 30; show('PALIER ' + p + ' km · +30 s'); persist(); }
  }
  for (const [id, label, test] of MEDALS) {
    if (!save.medals.includes(id) && test(s, save)) {
      save.medals.push(id); persist(); show('🏅 ' + label.toUpperCase());
    }
  }
  if (performance.now() > popupUntil) popup.style.opacity = 0;
  const trail = TRAILS[save.trail];
  chip.style.borderColor = trail.color;
  chip.textContent = `${marathon ? 'MARATHON ' + dist + ' m' : 'DESCENTE'} · ${rank()} · ${save.xp} XP` +
    ` · 🏅 ${save.medals.length}/9 · TRAÎNÉE ${trail.name} · TAB mode · T traînée`;
}, 250);
