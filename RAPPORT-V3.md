# WORKBUDDY v3.0.0 — Créée par WorkBuddy

**Base :** ALIZÉS v2.0 · **Branche :** alizes-aaa · **Marqueur :** `game/VERSION.json` (`created_by: WorkBuddy`)

## Contenu livré (vérifié, headless déterministe)

| | v2.0 | v3.0 |
|---|---:|---:|
| Secteurs / niveaux | 6 / 6 | **8 / 8** |
| Anneaux | 72 | **105** |
| Portes | 15 | **25** |
| Bonus | 15 | **21** |
| Longueur du monde | 22 300 | **29 100** |

Deux nouveaux secteurs : **Givre électrique** (A07) et **Le cœur du soleil** (A08), avec palettes, vent, brume et signatures propres. Toutes les échelles de difficulté restent strictement monotones (`auditLevels().ok === true`).

## Rendu — ray-marching renforcé

- `cinematic.js` : **32 pas** (vs 24 en v2.0, 8 dans le fog d'origine), phase de Henyey-Greenstein (g=0.72), god-rays volumétriques.
- **Actif par défaut** ; `?cinematic=0` pour désactiver. Gardé derrière `try/catch` : un shader refusé par un GPU ne casse jamais le jeu.
- Selftest pur : `{"ok":true,"pas":32,...}`.

## Branding WorkBuddy

Titre, meta, HUD et Constantes renommés **WORKBUDDY**. `game/VERSION.json` porte `created_by: "WorkBuddy"` et `label: "Créée par WorkBuddy"` — ton agent peut le relire toutes les 10 minutes pour confirmer la version.

## Vérifications

- `auditLevels().ok` : **true** (8/8 niveaux cohérents).
- `bot-content.mjs` : `ok: true` — 8 secteurs, 8 niveaux, 105 anneaux, missions finies, chaîne de niveaux valide.
- Syntaxe JS : tous les fichiers `game/src/*.js` passent `node --check`.
- Selftest cinématique : **ok** (32 pas).
- Rendu headless : sans erreur JS.

## Limites (honnêteté)

- **Ce n'est PAS du ray tracing matériel** — WebGL ne le permet pas. C'est du ray-marching dans un shader plein écran, même famille que le fog existant.
- Le navigateur headless échoue par intermittence à créer un contexte WebGL ici ; la qualité visuelle des shaders n'a pas pu être jugée visuellement dans ce sandbox.
- Le bot QA de vol (`bot-qa.mjs`) reste en échec — défaut préexistant de calibrage du pilote automatique (réglé pour d'anciens anneaux de rayon ~100, aujourd'hui 12–36). Non modifié pour ne pas tricher le test.
