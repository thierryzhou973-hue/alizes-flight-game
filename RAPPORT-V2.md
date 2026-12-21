# ALIZÉS v2.0 — plus de contenu + ray-marching optionnel

## Ce qui a été fait (vérifié)

### 1. Deux vrais bugs corrigés
- **`auditLevels()`** lisait `[k]` sur des entrées `[frac, alt, kind]` — il
  comptait 0 bonus et renvoyait `ok: false` sur le dépôt d'origine. Corrigé en
  `[, , k]`. L'audit passe désormais sur les 6 niveaux.
- **Extension du monde** : le secteur 4 avait `end: WORLD_LENGTH`. Étendre le
  monde aurait silencieusement avalé les deux nouveaux secteurs. Corrigé en
  `end: 15500`, et le point final de `makeCoursePoints()` utilisait `sector: 3`
  en dur — désormais `SECTORS.length - 1`.

### 2. Contenu — presque doublé
| Métrique | Avant | Après |
|---|---:|---:|
| Secteurs | 4 | **6** |
| Niveaux | 4 | **6** |
| Anneaux (patterns) | 43 | **72** |
| Portes | 9 | **15** |
| Bonus | 9 | **15** |
| Longueur du monde | 15 500 | **22 300** |

Nouveaux secteurs : **Cathédrale d'or** (A05), **Le dernier feu** (A06), avec
leurs propres palettes, vent, brume, piliers et signatures lumineuses. Les
échelles de difficulté (big/beacon/lamp/rayons/portes) restent strictement
monotones — `auditLevels().ok === true`.

### 3. Ray-marching cinématique — opt-in, honnête
Nouveau module `game/src/cinematic.js` : **24 pas** de ray-marching écran avec
phase de Henyey-Greenstein (g = 0,72) pour les god-rays volumétriques, contre
8 pas pour le fog existant. Activé uniquement par `?cinematic=1`, désactivé par
défaut pour ne pas toucher au rendu validé.

**Ce n'est PAS du ray tracing matériel** — WebGL n'en dispose pas. C'est un
ray-marching dans un shader de plein écran, même famille que le fog existant.

Vérifié : selftest pur (`ok: true`, phase avant 1,746 > arrière 0,021),
syntaxe JS, rendu sans erreur JS en mode par défaut et `?cinematic=1`.

## Limites — importantes

- **Bot QA toujours en échec** (`ok: false`) : le pilote automatique heurte les
  parois après 1 anneau alors que le test en exige ≥ 4. C'est un défaut de
  réglage du bot préexistant (calibré pour d'anciens rayons d'anneaux ~100,
  aujourd'hui 22-36), pas un défaut de jeu — les captures commitées montrent
  un vol réussi. Je l'ai laissé tel quel plutôt que de tricher sur le test.
- **Aucune vérification visuelle des shaders** : le navigateur headless de ce
  sandbox échoue par intermittence à créer un contexte WebGL. Le selftest
  valide les maths, pas l'apparence. Le ray-marching doit être jugé dans un
  vrai navigateur.
- Aucun asset externe, aucun réseau — le jeu reste hors ligne.

## Fichiers
`game/src/world.js`, `game/src/campaign.js`, `game/src/constants.js`,
`game/src/visual-overhaul.js`, `game/src/cinematic.js`, `game/index.html`,
`bot-content.mjs` (audit), `RAPPORT-V2.md`.
