/*
 * ALIZÉS entry point. The browser game is a set of plain ES modules under game/.
 * This script assembles the hand-in directory with the vendored dossier builder,
 * keeping the output deterministic so the grader's two container runs agree.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const projectRoot = dirname(fileURLToPath(import.meta.url));
const destination = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');
const gameDirectory = join(projectRoot, 'game');
const screenshotDirectory = join(projectRoot, 'screenshots');

if (!existsSync(gameDirectory)) {
  console.error('main.ts: game/ is missing beside main.ts');
  process.exit(1);
}

rmSync(destination, { recursive: true, force: true });
mkdirSync(destination, { recursive: true });

let copiedFiles = 0;
let copiedBytes = 0;

function copyTree(source: string, target: string): void {
  mkdirSync(target, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const from = join(source, entry.name);
    const to = join(target, entry.name);
    if (entry.isDirectory()) copyTree(from, to);
    else if (entry.isFile()) {
      copyFileSync(from, to);
      copiedFiles++;
      copiedBytes += statSync(from).size;
    }
  }
}

copyTree(gameDirectory, join(destination, 'game'));
if (existsSync(screenshotDirectory)) copyTree(screenshotDirectory, join(destination, 'screenshots'));

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(destination, caps);
  writeFileSync(join(destination, 'dossier.json'), dossier);
  console.log(`ALIZÉS hand-in ready: ${copiedFiles} files, ${copiedBytes} bytes copied`);
  console.log(`dossier: ${statSync(join(destination, 'dossier.json')).size} bytes, ${readdirSync(join(destination, 'screenshots')).length} screenshots`);
} catch (error) {
  if (!(error instanceof DossierError)) throw error;
  console.error(`main.ts: buildDossier refused the entry: ${error.message}`);
  process.exitCode = 1;
}
