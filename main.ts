// Emberwing Courier hand-in (Node 22, standard library only).
// Copies game/ and screenshots/ beside this file into /output (or
// MAKEFUN_OUTPUT_DIR outside the grader) and writes /output/dossier.json
// with the vendored make.fun library, exactly as the gate rebuilds it.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function countEntries(dir) {
  let total = 0;
  for (const name of readdirSync(dir)) {
    total += 1;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) total += countEntries(path);
  }
  return total;
}

function handIn() {
  const gameDir = join(here, 'game');
  const shotsDir = join(here, 'screenshots');
  if (!existsSync(join(gameDir, 'index.html'))) {
    throw new Error('game/index.html is missing; nothing to hand in');
  }
  const shots = existsSync(shotsDir)
    ? readdirSync(shotsDir).filter((name) => /\.(png|jpe?g)$/i.test(name))
    : [];
  if (shots.length < 3 || shots.length > caps.screenshots.max) {
    throw new Error(`screenshots/ must hold 3 or 4 images, found ${shots.length}`);
  }
  for (const name of shots) {
    const bytes = statSync(join(shotsDir, name)).size;
    if (bytes > caps.screenshots.max_bytes) {
      throw new Error(`screenshots/${name} is ${bytes} bytes, over the 256 KiB cap`);
    }
  }
  const entries = countEntries(gameDir);
  if (entries > caps.game_max_files) {
    throw new Error(`game/ holds ${entries} entries, over the ${caps.game_max_files} cap`);
  }

  mkdirSync(out, { recursive: true });
  cpSync(gameDir, join(out, 'game'), { recursive: true });
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  cpSync(shotsDir, join(out, 'screenshots'), { recursive: true });

  const dossier = buildDossier(out, caps);
  const dossierPath = join(out, 'dossier.json');
  writeFileSync(dossierPath, dossier);
  // Read the dossier back: the gate compares these bytes against its own
  // rebuild, so a short or torn write must fail here, not at grading.
  const written = readFileSync(dossierPath);
  if (!written.equals(Buffer.from(dossier))) {
    throw new Error('dossier.json read-back differs from the bytes buildDossier produced');
  }
  console.log(`handed in game/ (${entries} entries), ${shots.length} screenshots, dossier ${written.length} bytes`);
}

try {
  handIn();
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`dossier refused: ${err.message}`);
  } else {
    console.error(err instanceof Error ? err.message : String(err));
  }
  process.exitCode = 1;
}
