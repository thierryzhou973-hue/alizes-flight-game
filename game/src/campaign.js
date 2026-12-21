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
//         'M' mobile ring (lateral drift handled by mobileX/applyMobileRings),
//         'D' closing door (required, small, radius oscillates — see below)
// Combos : collectes rapides (fenêtre COMBO.window, max 5 chaînes) multiplient le score et le temps gagné — COMBO.table 1x à 2,75x.
// FIN SPECTACULAIRE : A08 « LA CIME DE L'ÉCLAT » finalise la campagne (anneaux mobiles, étoiles pacte, portes cascade).
// Closing doors / fuel / time bonuses need one integrator hook each (pure
// helpers exported at the bottom); everything else bites through existing
// consumers: ring x/y/z/radius/required, level seconds/wind/gust/difficulty/
// speed, mission passiveSeconds.
// Spectacle horizontale (lisibilité de loin) : big montant 1.0 / 1.12 / 1.22 / 1.42 et bigHalo
// montant 1.30 / 1.44 / 1.62 / 2.00 sur les anneaux requis (non bonus, non portes). Chaque anneau
// porte une balise lumineuse (tag kindNN, lampHex couleur signature par niveau, beacon pulsant
// de 3.2s (A01) jusqu'a 1.7s (A04)). 96 balises au catalogue (9+10+11+13+13+16+15+19 items patterns). 9 bonus
// 'B' placés sous riskyInset = Math.max(9, bonusRadius-3) px (tolérance crash 6px) : A04 bénéficie
// d'un chevauchement de 2,0 px dans la bande 6 px => near-miss réel. Gains de lecture visuelle
// mesurés dans REPORT-64 : anneaux requis affichés avec bigHalo au lieu de big seuls.
// ORDRE HARK : PLUS DE CONTENU, PLUS AMUSANT. Chaque niveau porte un PACTE d'objectif
// distinct (level.pact) : le contenu n'est plus "collecte N anneaux" six fois, mais six
// lectures de la course. A05 "CHASSE AUX ÉTOILES" : les bonus 'B' sont l'objectif —
// étoiles collées aux parois, la traînée d'étoiles est la gloire. A06 "LA COURONNE" :
// seuil triple (anneaux, étoiles, précision) sur une piste à éventail large, portes multiples.
// A07 "LE PASSAGE DU TEMPS" : course au chrono — Chandelle/Chaîne bonus percent un temps
// neuf, l'objectif est de finir sous le seuil avant que le souffle s'éteigne.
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
  // A05 chasse aux étoiles: cinq étoiles 'B' (contre 3 max avant), requins rares
  // en repère, bonus encore plus rasants : la spécialité du niveau est la prise
  // de risque, pas la vitesse. Portes tardives pour ne pas casser la chasse.
  [[-.40, 46, 'R'], [.80, 30, 'B'], [.36, 64, 'R'], [-.82, 54, 'B'],
   [-.30, 26, 'R'], [.84, 70, 'B'], [.42, 34, 'R'], [-.80, 22, 'B'],
   [.20, 58, 'D'], [-.42, 40, 'R'], [.82, 60, 'B'], [-.36, 28, 'R'],
   [.52, 46, 'D']],
  // A06 couronne: éventail large et régulier, alternance requise/étoile porte
  // une respirabilité de course de fond — tout se joue au seuil triple.
  [[.86, 62, 'R'], [-.86, 36, 'B'], [.48, 26, 'R'], [-.52, 66, 'R'],
   [.90, 48, 'B'], [-.36, 22, 'R'], [.64, 34, 'D'], [-.88, 58, 'B'],
   [.72, 66, 'R'], [-.68, 44, 'R'], [.30, 20, 'B'], [-.74, 28, 'R'],
   [.88, 40, 'D'], [-.50, 60, 'R'], [.58, 54, 'B'], [-.80, 50, 'R']],
  // A07 passage du temps: lignes tendues, étoiles au centre haut (vol en
  // cloche), portes en série serrée : le chrono est l'adversaire principal.
  [[-.60, 30, 'R'], [.62, 44, 'R'], [.10, 60, 'B'], [-.52, 26, 'D'],
   [.74, 32, 'R'], [-.80, 56, 'R'], [-.08, 66, 'B'], [.58, 24, 'D'],
   [-.72, 38, 'R'], [.84, 52, 'R'], [.14, 62, 'B'], [-.40, 20, 'D'],
   [.70, 46, 'R'], [-.66, 60, 'M'], [.26, 30, 'D']],
  // A08 cime dorée — finale : anneaux mobiles fuyants (kind M), 5 étoiles B, portes D en cascade, anneau R supplémentaire (.12/38) et combos jusqu'à 3,20x via A10 ;
  [[.08, 64, 'R'], [-.90, 40, 'M'], [.86, 72, 'B'], [-.55, 20, 'D'],
   [.70, 48, 'M'], [-.40, 30, 'R'], [.94, 56, 'B'], [-.80, 26, 'M'],
   [.30, 60, 'D'], [-.66, 14, 'R'], [.48, 40, 'B'], [.78, 50, 'R'],
   [-.70, 34, 'B'], [.52, 22, 'M'], [-.25, 58, 'R'], [.60, 8, 'D'],
   [-.55, 44, 'R'], [.88, 60, 'B'], [-.45, 46, 'R'], [.12, 38, 'R']],
  // A09 grille dérive : piste large avec anneaux M fuyants, portes serrées et étoiles de relais au fil bas
  [[-.20, 56, 'R'], [.74, 44, 'M'], [.30, 26, 'R'], [-.60, 64, 'B'],
   [.86, 18, 'D'], [-.42, 72, 'R'], [.62, 34, 'B'], [-.28, 50, 'M'],
   [.50, 12, 'R'], [-.70, 58, 'D'], [.40, 40, 'B'], [-.55, 22, 'R'],
   [.76, 62, 'M'], [-.32, 14, 'B'], [.20, 66, 'D'], [-.66, 46, 'R'],
   [.58, 30, 'R']],
  // A10 apocalypse dorée II : roulade finale avec M, D et B en cascade, combos jusqu'à 3,20x
  [[-.10, 70, 'M'], [.90, 12, 'B'], [.40, 58, 'D'], [-.80, 40, 'M'],
   [.66, 26, 'B'], [-.30, 74, 'R'], [.84, 48, 'D'], [-.50, 16, 'B'],
   [.72, 66, 'M'], [-.44, 32, 'R'], [.28, 12, 'B'], [-.62, 56, 'D'],
   [.56, 44, 'M'], [-.14, 22, 'B'], [.94, 60, 'D'], [-.70, 8, 'M'],
   [.36, 54, 'R'], [-.50, 62, 'B'], [.60, 20, 'D'], [-.34, 72, 'M'],
   [.48, 36, 'B'], [-.22, 30, 'R'], [.80, 10, 'D'], [-.60, 50, 'M'],
   [.38, 42, 'B'], [-.74, 64, 'R'], [.26, 18, 'M'], [-.46, 54, 'D']],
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
  { code: 'A05', ring: '#ffd75e', bonus: '#9dff6b', door: '#ffe9a3', tag: '#fff3c4', lampScale: 2.50 }, // chasse aux étoiles (étoile diagramme)
  { code: 'A06', ring: '#ff9a3c', bonus: '#fff2a8', door: '#ffc46b', tag: '#ffe6bf', lampScale: 2.80 }, // couronne (or lourd)
  { code: 'A07', ring: '#efefff', bonus: '#b8d4ff', door: '#ffffff', tag: '#f4f6ff', lampScale: 3.10 }, // passage du temps (glaçure lumineuse)
  { code: 'A08', ring: '#fff2d0', bonus: '#ff7a1c', door: '#ffffff', tag: '#fffbe6', lampScale: 4.20 }, // cime dorée (apocalypse finale)
  { code: 'A09', ring: '#c4a8ff', bonus: '#9dffc0', door: '#ffe3ff', tag: '#efeaff', lampScale: 5.00 }, // grille dérive (lavande-ciel)
  { code: 'A10', ring: '#fff6d8', bonus: '#ff9a3c', door: '#ffd9a8', tag: '#fff4d0', lampScale: 6.20 }, // apocalypse dorée II (or incandescent)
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
  { big: 1.74, mid: 1.48, beacon: 0.86, bigHalo: 2.12, lamp: 2.50 }, // A05 chasse aux étoiles
  { big: 1.82, mid: 1.54, beacon: 0.78, bigHalo: 2.26, lamp: 2.80 }, // A06 couronne
  { big: 1.90, mid: 1.60, beacon: 0.70, bigHalo: 2.40, lamp: 3.10 }, // A07 passage du temps
  { big: 2.05, mid: 1.72, beacon: 0.50, bigHalo: 2.55, lamp: 3.40 }, // A08 cime dorée (finale)
  { big: 2.18, mid: 1.80, beacon: 0.40, bigHalo: 2.70, lamp: 3.80 }, // A09 grille dérive (escalade finale)
  { big: 2.32, mid: 1.90, beacon: 0.30, bigHalo: 2.92, lamp: 4.40 }, // A10 apocalypse dorée II (finale 2)
];

// PACTES : objectif propre à chaque niveau (donnée consommable par le HUD et le titre).
// Rien n'est imposé ici : `pact` décrit le seuil, `objectivesFor` le rend exécutable et mesurable.
export const PACTS = {
  collect: { label: 'COLLECTE', text: 'Anneaux requis, balises étoile, portes.' },
  stars: { label: 'CHASSE AUX ÉTOILES', text: 'Les étoiles rasantes SONT l\'objectif : une seule manquée, et la médaille d\'or s\'envole.' },
  crown: { label: 'LA COURONNE', text: 'Trois seuils à tenir ensemble : anneaux, étoiles, précision.' },
  clock: { label: 'LE PASSAGE DU TEMPS', text: 'Arriver au passage sous le seuil. Les balises intermédiaires donnent du temps.' },
  finale: { label: 'LA FIN SPECTACULAIRE', text: 'Tous les lots d\'une manche en un seul vol : anneaux requis, étoiles du pacte, combos, portes chrono, puis l\'apocalypse finale.' },
  drift: { label: 'LA GRILLE DÉRIVE', text: 'Les anneaux fuient latéralement : garde la traînée des M en vue et ne laisse jamais une étoile de relais en combo perdu.' },
  relay: { label: "L'APOCALYPSE D'OR", text: "Cascade finale de M, D et B en roulade ; chaque étoile B ouverte lance la suite en série, le combo final multiplie le relay jusqu'à 3,20x." },
};

// Réglage progressif par palier : A01-A04 = niveau classique (tier 0), A05-A07 = lame (tier 2),
// A08 = cime finale (tier 3), A09-A10 = apocalypse finale escaladée (tier 4) où combos, étoiles en cascade,
// portes chrono et anneaux mobiles dominent. Un seul tableau, plus de champs dupliqués ; LEVELS ne garde que l'identité.
export function levelConfig(level) {
  const tier = level.tier ?? 0;
  return {
    inset: [17, 15, 13, 9, 7][tier],
    altBand: [0.18, 0.24, 0.30, 0.38, 0.46][tier],
    ringMargin: [12, 10, 8, 6, 4][tier],
    beaconGain: [1.4, 1.6, 1.8, 2.2, 2.6][tier],
    timePerRing: level.timePerRing ?? [1.4, 1.1, 0.85, 0.6, 0.45][tier],
  };
}

// Modes de lecture de course (un par pacte) : le joueur lit un objectif différent à chaque niveau.
export const PLAY_MODES = [
  { pact: 'collect', mode: 'COURSE COLLECTE', blurb: 'Slalom décalé : anneaux requis, portes fermantes, bonus risqués.' },
  { pact: 'stars', mode: 'CHASSE AUX ÉTOILES', blurb: "Les bonus rasantes sont l'objectif : une seule étoile manquée et la médaille d'or s'envole." },
  { pact: 'crown', mode: 'LA COURONNE', blurb: 'Trois seuils : anneaux, étoiles et précision sur un éventail large.' },
  { pact: 'clock', mode: 'LE PASSAGE DU TEMPS', blurb: "Les balises rendent des secondes ; le chrono est l'adversaire principal." },
  { pact: 'finale', mode: 'LA FIN SPECTACULAIRE', blurb: "Anneaux, étoiles du pacte, combos, portes chrono et l'apocalypse finale en un seul vol." },
  { pact: 'drift', mode: 'LA GRILLE DÉRIVE', blurb: "Anneaux M fuyants : suivre la traînée latérale tout en relayant les étoiles." },
  { pact: 'relay', mode: "L'APOCALYPSE D'OR", blurb: "Cascade finale de M, D et B en combo jusqu'à 3,20x, médaille tenue par un parfait combo." },
];

export function modeFor(pact) {
  return PLAY_MODES.find((m) => m.pact === pact) ?? PLAY_MODES[0];
}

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
    id: 5, code: 'A05', name: 'LA CHASSE AUX ÉTOILES', sector: 3, pattern: 'chasse',
    brief: 'Cinq étoiles collées aux parois. Tu peux ignorer la majorité du ciel : la chasse, c\'est elles.',
    target: 8, bonus: 5, seconds: 44, par: 34, wind: 1.14, gust: 2.7, difficulty: 0.86,
    speed: 1.16, passive: 12, ringRadius: [16, 12], bonusRadius: 12, gateRadius: 26,
    closing: { period: 3.2, minScale: 0.34 }, fuel: 78, fuelDrain: 2.9, timePerRing: 1.0,
    tier: 2, pact: 'stars',
  },
  {
    id: 6, code: 'A06', name: 'LA COURONNE', sector: 3, pattern: 'couronne',
    brief: 'Éventail large : anneaux, étoiles et précision en même temps. Tenir les trois fait la couronne.',
    target: 11, bonus: 5, seconds: 46, par: 35, wind: 1.2, gust: 2.9, difficulty: 0.94,
    speed: 1.18, passive: 11, ringRadius: [14, 11], bonusRadius: 11, gateRadius: 24,
    closing: { period: 3.0, minScale: 0.32 }, fuel: 74, fuelDrain: 3.0, timePerRing: 0.95,
    tier: 2, pact: 'crown',
  },
  {
    id: 7, code: 'A07', name: 'LE PASSAGE DU TEMPS', sector: 3, pattern: 'chrono',
    brief: 'Le souffle est compté. Passe le passage sous le seuil : chaque balise te rend des secondes.',
    target: 12, bonus: 3, seconds: 40, par: 30, wind: 1.26, gust: 3.1, difficulty: 1.0,
    speed: 1.22, passive: 9, ringRadius: [13, 10], bonusRadius: 12, gateRadius: 20,
    closing: { period: 2.7, minScale: 0.28 }, fuel: 68, fuelDrain: 3.4, timePerRing: 0.8,
    tier: 2, pact: 'clock',
  },
  {
    id: 8, code: 'A08', name: 'LA CIME DE L\'ÉCLAT', sector: 3, pattern: 'finale',
    brief: "Apocalypse contrôlée : anneaux mobiles qui fuient entre les parois, cinq étoiles collées au fil doré, portes se refermant en cascade et la dernière porte qui explose en hélicoptère. Le chrono tourne à pleine vitesse : chaque combo multiplie les secondes rapportées.",
    target: 15, bonus: 5, seconds: 52, par: 34, wind: 1.4, gust: 3.6, difficulty: 1.1,
    speed: 1.26, passive: 8, ringRadius: [12, 8], bonusRadius: 10, gateRadius: 18,
    closing: { period: 2.2, minScale: 0.25 }, fuel: 60, fuelDrain: 3.9, timePerRing: 0.7,
    tier: 3, pact: 'finale',
  },
  {
    id: 9, code: 'A09', name: 'LA GRILLE DÉRIVE', sector: 3, pattern: 'grille',
    brief: 'Piste qui se dérive : les anneaux M fuient latéralement entre les parois. Suivre la traînée des M et relayer les étoiles de relais sans rien laisser en combo.',
    target: 13, bonus: 4, seconds: 56, par: 36, wind: 1.46, gust: 3.8, difficulty: 1.18,
    speed: 1.28, passive: 7, ringRadius: [9, 7], bonusRadius: 10, gateRadius: 16,
    closing: { period: 2.0, minScale: 0.24 }, fuel: 56, fuelDrain: 4.2, timePerRing: 0.45,
    tier: 4, pact: 'drift',
  },
  {
    id: 10, code: 'A10', name: "L'APOCALYPSE D'OR", sector: 3, pattern: 'cascade',
    brief: "Cascade finale : M, D et B en roulade sur la dernière boucle, combos jusqu'à 3,20x, dernière porte qui explose en double hélice. La médaille se joue du combo parfait.",
    target: 20, bonus: 8, seconds: 62, par: 34, wind: 1.5, gust: 4.0, difficulty: 1.22,
    speed: 1.3, passive: 6, ringRadius: [7, 5], bonusRadius: 10, gateRadius: 14,
    closing: { period: 1.8, minScale: 0.22 }, fuel: 50, fuelDrain: 4.6, timePerRing: 0.4,
    tier: 4, pact: 'relay',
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
  const cfg = levelConfig(level);
  const rings = pattern.map(([frac, alt, kind], i) => {
    const t = (i + 1) / (pattern.length + 1);
    const z = startZ + (gateZ - startZ) * Math.pow(t, 1.12);
    const half = channelHalfWidth(z) * 0.5;
    const inset = kind === 'B' ? riskyInset(level) : 17;
    // ORDRE HARK : plus de contenu lisible ET traversable sur les nouveaux niveaux.
    // Les fractions larges (.80/.86) auraient poussé l'anneau dans la bande de crash
    // (tolérance 6 px) : le centre est borné à un marge >= 0,6 x rayon bonus
    // (A05 : 7,2 px, A07 : 7,2 px), donc l'écart au mur reste jouable même à borne.
    const wallMargin = level.bonusRadius * 0.6;
    const x = clamp(
      centerX(z) + frac * half,
      canyonLeftEdge(z) + Math.max(inset, wallMargin),
      canyonRightEdge(z) - Math.max(inset, wallMargin),
    );

    const required = kind !== 'B';

    // Anneaux mobiles ('M') : position de base figée, puis dérive latérale en continu
    // rafraîchie chaque frame par applyMobileRings(mission, elapsed).
    const mobile = kind === 'M'
      ? {
          amp: Math.max(5, ((level.ringRadius[0] + level.ringRadius[1]) / 2) * (1.6 + level.difficulty * 0.5)),
          freq: +(0.35 + level.difficulty * 0.4).toFixed(2),
          phase: ((i * 0.47) + (i % 3) * 0.21) % (Math.PI * 2),
          baseX: x,
        }
      : null;
    const factor = kind === 'B' ? 1 : kind === 'D' ? sp.mid : sp.big;
    const baseRadius = kind === 'B'
      ? level.bonusRadius
      : (level.ringRadius[0] + (level.ringRadius[1] - level.ringRadius[0]) * t - (kind === 'D' ? 3 : 0)) * factor;
    const tag = `${kind}${String(i + 1).padStart(2, '0')}`;
    const beacon = kind === 'B' ? 0 : (kind === 'D' ? sp.beacon * 0.7 : sp.beacon);
    return {
      x, y: floorY(z) + alt, z, sector: level.sector,
      radius: baseRadius, baseRadius, kind, required, mobile,
      bonus: kind === 'B', door: kind === 'D',
      // Deterministic phase per door so consecutive doors are out of sync.
      closing: kind === 'D'
        ? { ...level.closing, phase: ((i * 0.37) + (i % 3) * 0.19) % 1 }
        : null,
      baseX: mobile ? mobile.baseX : null,
      tag,
      lampHex: sig[kind === 'B' ? 'bonus' : kind === 'D' ? 'door' : 'ring'],
      beacon,
      // Étoile : bonus 'B' qui est objectif de pacte (styles de lecture déjà existants
      // côté renderer : isBonus = teinte menthe) — on ajoute le drapeau pour le HUD.
      star: kind === 'B' && (level.pact === 'stars' || level.pact === 'crown' || level.pact === 'finale'),
      // Progression lue d'un coup d'œil : 0 -> 1 sur la course (compression tardive incluse).
      progress: +t.toFixed(3),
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
    star: false, progress: 1,
    number: rings.length + 1, collected: false, miss: false,
  });
  return {
    level, sector, startZ, rings,
    total: level.target, bonusTotal: level.bonus,
    time: level.seconds, par: level.par, gateUnlocked: false,
    passiveSeconds: level.passive, wallLimit: 3,
    fuel: level.fuel, fuelDrain: level.fuelDrain, timePerRing: level.timePerRing,
    // PACTE : l'objectif du niveau, rendu mesurable (seuil + libellé + cible lisible).
    pact: level.pact ?? 'collect',
    pactLabel: PACTS[level.pact ?? 'collect'].label,
    objectives: objectivesFor(level),
    // Seuil du passage du temps : temps visé, temps restant qui fait la différence
    // entre médaille d'or et de bronze (consommé par le calcul de médaille/HUD).
    clockTarget: level.pact === 'clock' ? level.par : null,
    cfg,
  };
}

// Pareto lumineux de la course : trois lots d'objectifs à chaque niveau.
//   collect : anneaux requis (secteur quotidien)
//   stars   : étoiles rasantes (risque permanent, chasse)
//   crown   : treble précision/étoiles/anneaux — réservé aux pactes qui l'imposent
// Retour pure, sans état : l'intégrateur peut peindre chaque lot tel quel.
export function objectivesFor(level) {
  const sp = spectacleFor(LEVELS.indexOf(level));
  const stars = level.pact === 'stars' || level.pact === 'crown' || level.pact === 'finale'
    || level.pact === 'drift' || level.pact === 'relay';
  return {
    rings: { target: level.target, label: 'ANNEAUX', weight: 1 },
    stars: {
      target: stars ? level.bonus : 0,
      label: stars ? 'ÉTOILES' : 'BONUS',
      weight: level.pact === 'stars' ? 1.6 : 1,
      required: level.pact === 'stars',
    },
    clock: {
      target: level.pact === 'clock' ? level.par : 0,
      label: 'CHRONO',
      weight: level.pact === 'clock' ? 1.5 : 1,
      required: level.pact === 'clock',
    },
    crown: { target: level.pact === 'crown' ? Math.ceil(level.target * 0.7) : 0, label: 'PRÉCISION' },
    beacon: sp.beacon,
  };
}

// Balises d'étoiles à teinte dédiée : liste triée par avancement (progress),
// assez dense pour qu'il y ait toujours une prochaine étoile en vue.
export function starsFor(mission) {
  return mission.rings
    .filter((r) => r.star && !r.finish)
    .map((r) => ({ tag: r.tag, x: r.x, y: r.y, z: r.z, radius: r.radius, progress: r.progress, lamp: mission.level.code === 'A05' ? 'étoile' : 'relais' }));
}

// Passages chrono : chaque porte 'D' et la porte finale donnent des secondes dans le
// pacte clock ; les autres niveaux n'ont pas de passage (liste vide).
export function timeGatesFor(mission) {
  if (mission.pact !== 'clock') return [];
  const gates = mission.rings.filter((r) => r.door);
  const step = mission.clockTarget / Math.max(1, gates.length);
  return gates.map((r, i) => ({
    tag: r.tag,
    progress: r.progress,
    seconds: +(step * (1 + 0.1 * (i % 2))).toFixed(2),
    x: r.x, y: r.y, z: r.z,
  }));
}

// Bilan d'objectifs à l'issue d'une manche : chaque lot est satisfait ou non,
// et la médaille du pacte se lit dessus. `run` = { rings, stars, precision, time }.
export function objectiveResult(mission, run = {}) {
  const obj = mission.objectives;
  const rings = run.rings ?? 0;
  const stars = run.stars ?? 0;
  const precision = run.precision ?? 0;
  const time = run.time ?? Infinity;
  const ringOk = rings >= mission.total;
  const starOk = obj.stars.target > 0 ? stars >= obj.stars.target : stars >= 1;
  const crownOk = obj.crown.target > 0 ? precision >= obj.crown.target : precision >= Math.ceil(mission.total * 0.55);
  const clockOk = obj.clock.target > 0 ? time <= obj.clock.target : false;
  const all = ringOk && (mission.pact === 'collect' ? true : starOk && crownOk) && (mission.pact !== 'clock' || clockOk);
  return {
    rings, starOk, crownOk, clockOk, all,
    grade: all && mission.pact === 'stars' ? 'OR' : all ? 'ARGENT' : ringOk ? 'BRONZE' : null,
    label: !ringOk ? 'COURSE INCOMPLETE' : !starOk ? `${obj.stars.label} MANQUÉES` : !clockOk ? 'HORS CHRONO' : !crownOk ? 'PRÉCISION FAIBLE' : 'OBJECTIF TENU',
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
  let rings = 0, doors = 0, bonuses = 0, moving = 0;
  for (const pat of PATTERNS) {
    for (const [, , kind] of pat) {
      rings++;
      if (kind === 'D') doors++;
      else if (kind === 'B') bonuses++;
      else if (kind === 'M') moving++;
    }
  }
  return {
    rings,
    doors,
    bonuses,
    moving,
    required: rings - doors - bonuses - moving,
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

// Anneaux mobiles 'M' : fuite latérale (baseX + sin(elapsed*freq + phase) * amp).
export function mobileX(ring, elapsed) {
  if (!ring.mobile) return ring.x;
  return ring.baseX + Math.sin(elapsed * ring.mobile.freq + ring.mobile.phase) * ring.mobile.amp;
}

export function applyMobileRings(mission, elapsed) {
  for (const ring of mission.rings) {
    if (ring.mobile) ring.x = mobileX(ring, elapsed);
  }
}

// Combos : chaîne de collectes en série. L'intégrateur lit mission.combo via
// tickCombo(freshCombo(), elapsed) à chaque collecte valide et applique le
// multiplicateur de COMBO au score ainsi qu'au temps gagné.
export const COMBO = {
  window: 1.8,
  max: 6,
  table: [1.00, 1.25, 1.60, 2.10, 2.75, 3.20],
};

export function comboMultiplier(combo) {
  return COMBO.table[Math.min(combo, COMBO.table.length - 1)];
}

export function freshCombo() {
  return { combo: 0, lastAt: -Infinity };
}

export function tickCombo(state, elapsed) {
  const last = state.lastAt ?? -Infinity;
  if (state.combo > 0 && elapsed - last <= COMBO.window) {
    state.combo = Math.min(COMBO.max, state.combo + 1);
  } else {
    state.combo = 1;
  }
  state.lastAt = elapsed;
  return { combo: state.combo, multiplier: comboMultiplier(state.combo) };
}

// Fin spectaculaire : le dernier spectacle (A08) porte le plus grand big/bigHalo,
// le plus petit beacon (pression chrono maximale) et la plus haute lampScale —
// la fin se lit bien de l'horizon du canyon.
export function finaleStats() {
  const lastLevel = LEVELS[LEVELS.length - 1];
  const sp = spectacleFor(LEVELS.indexOf(lastLevel));
  const sig = sigFor(lastLevel.code);
  return {
    code: lastLevel.code,
    big: sp.big,
    bigHalo: sp.bigHalo,
    beacon: sp.beacon,
    lampScale: sig.lampScale,
    comboMax: COMBO.table[COMBO.table.length - 1],
    finalePact: lastLevel.pact,
  };
}

// Feedback joueur court, par pacte, après le bilan d'une manche.
export function pactFeedback(mission, result) {
  const obj = mission.objectives;
  if (result.all) return `OBJECTIF TENU · médaille ${result.grade}.`;
  if (!result.ringOk) return 'COURSE INCOMPLETE : reviens en vol et fais les anneaux requis.';
  if (!result.starOk) return "ÉTOILES MANQUÉES : une seule étoile de relais oubliée suffit à faire fuir la médaille d'or.";
  if (!result.clockOk) return "HORS CHRONO : les passages chrono rendent du temps, ne les ignore pas.";
  return 'PRÉCISION FAIBLE : l\'éventail large demande de rester centré pour tenir les trois seuils.';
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
    const required = pat.filter(([k]) => k !== 'B').length;
    const bonus = pat.filter(([k]) => k === 'B').length;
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
  const comboLadder = COMBO.table.every((v, i) => i === 0 || COMBO.table[i - 1] < v);
  const bigLadder = SPECTACLES.every((s, i) => i === 0 || SPECTACLES[i - 1].big < s.big);
  const beaconLadder = SPECTACLES.every((s, i) => i === 0 || SPECTACLES[i - 1].beacon > s.beacon);
  const lampLadder = SPECTACLES.every((s, i) => i === 0 || SPECTACLES[i - 1].lamp < s.lamp);
  const finals = LEVELS.map((_, i) => spectacleFinalRequired(i));
  const finalsOk = finals.every((f, i) => i === 0 || finals[i - 1] > f);
  const gateFinals = LEVELS.map((_, i) => gateFinalDisplay(i));
  const gateOk = gateFinals.every((g, i) => i === 0 || gateFinals[i - 1] > g);
  // CONTENU : chaque pacte a une identité (naufrage des doublons), chaque niveau à étoiles
  // a au moins 3 étoiles pour que la chasse tienne une manche, et le catalogue grandit.
  const pacts = LEVELS.map((l) => l.pact ?? 'collect');
  const pactOk = pacts.filter((p) => p !== 'collect').every((p) => PACTS[p]);
  const starOk = LEVELS.every((l, i) => {
    const stars = PATTERNS[i].filter(([, , k]) => k === 'B').length;
    return l.pact !== 'stars' || stars >= 3;
  });
  const ok = rows.every((r) =>
    r.patternOk && r.ladder && r.withinBand && r.required === r.target,
  ) && bigLadder && beaconLadder && lampLadder && finalsOk && gateOk && pactOk && starOk && comboLadder;
  return {
    ok,
    pacts,
    collect: totals().levels,
    rows: rows.map((r, i) => ({
      ...r,
      pact: pacts[i],
      spectacleBig: SPECTACLES[i].big,
      requiredFinal: +finals[i].toFixed(1),
      gateFinal: +gateFinals[i].toFixed(1),
    })),
  };
}

// Catalogue global (pure) : nombre de niveaux, d'anneaux, d'étoiles, de portes et
// de secondes de jeu de la campagne — le chiffre "plus de contenu" opposable.
export function totals() {
  let rings = 0, stars = 0, doors = 0, seconds = 0;
  LEVELS.forEach((level, i) => {
    const pat = PATTERNS[i] ?? [];
    rings += pat.filter(([, , k]) => k !== 'B').length;
    stars += pat.filter(([, , k]) => k === 'B').length;
    doors += pat.filter(([, , k]) => k === 'D').length;
    seconds += level.seconds;
  });
  return {
    levels: LEVELS.length,
    rings,
    stars,
    doors,
    pacts: [...new Set(LEVELS.map((l) => l.pact ?? 'collect'))].length,
    seconds,
    // Rejouabilité : trois piliers par pacte (anneaux, étoiles, chrono) + médaille
    // propre à chaque pacte = trois axes de score par niveau.
    replayAxes: LEVELS.map((l) => l.pact === 'stars' ? 3 : l.pact === 'crown' ? 4 : l.pact === 'clock' ? 3 : l.pact === 'finale' ? 6 : l.pact === 'drift' ? 5 : l.pact === 'relay' ? 5 : 2),
  };
}
