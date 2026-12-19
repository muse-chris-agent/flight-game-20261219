// Aurora Vale — Ring Runner: make.fun flight-game entry hand-in program.
//
// The game itself is the static site under game/ (game/index.html plus its ES modules,
// no libraries and no network requests, playable offline in a desktop browser).
// This program is only the delivery step: it copies game/ and screenshots/ from beside
// this file into the output directory and writes dossier.json there with the vendored
// make.fun library, which is the summary the judge reads.
//
// Local check (MAKEFUN_OUTPUT_DIR stands in for /output outside the grader):
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it locally with:  node serve.ts   then open http://localhost:8080

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Caps mirror the scorer's gate: at most 4 screenshots of at most 256 KiB each,
// a bounded game tree, and a bounded dossier text payload.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(name: string): number {
  const src = join(here, name);
  if (!existsSync(src)) throw new Error(`${name}/ is missing beside main.ts`);
  cpSync(src, join(out, name), { recursive: true });
  let files = 0;
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(dir, entry.name));
      else if (entry.isFile()) files++;
    }
  };
  walk(src);
  return files;
}

// Pre-flight: fail loudly here rather than handing the judge a broken entry.
const indexHtml = join(here, 'game', 'index.html');
if (!existsSync(indexHtml)) throw new Error('game/index.html is missing');
if (statSync(indexHtml).size > 1024 * 1024) throw new Error('game/index.html exceeds 1 MiB');
const shotNames = readdirSync(join(here, 'screenshots')).filter((n) => !n.startsWith('.')).sort();
if (shotNames.length < 3 || shotNames.length > 4) {
  throw new Error(`screenshots/ must hold 3 or 4 images, found ${shotNames.length}`);
}
for (const name of shotNames) {
  const bytes = statSync(join(here, 'screenshots', name)).size;
  if (bytes > caps.screenshots!.max_bytes!) throw new Error(`screenshots/${name} is ${bytes} bytes, over the 256 KiB cap`);
}

mkdirSync(out, { recursive: true });
const gameFiles = copyTree('game');
const shotFiles = copyTree('screenshots');

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const shots = readdirSync(join(out, 'screenshots')).sort();
  const shotBytes = shots.reduce((sum, n) => sum + statSync(join(out, 'screenshots', n)).size, 0);
  console.log(`aurora-vale: copied ${gameFiles} game files and ${shotFiles} screenshots (${shots.join(', ')})`);
  console.log(`aurora-vale: cover is screenshots/${shots[0]}; screenshots total ${shotBytes} bytes`);
  console.log(`aurora-vale: dossier.json written (${dossier.length} bytes) to ${out}`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`aurora-vale: dossier refused: ${err.message}`);
  for (const name of readdirSync(join(here, 'screenshots')).sort()) {
    const bytes = statSync(join(here, 'screenshots', name)).size;
    console.error(`  screenshots/${name}: ${bytes} bytes`);
  }
  process.exitCode = 1;
}
