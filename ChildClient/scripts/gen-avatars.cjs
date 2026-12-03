/**
 * Generates ChildClient/dist/avatars.js from the shared preset list
 * (../../design-tokens/avatars.cjs), exposing it to the plain-DOM renderer as
 * window.GAMEREAD_AVATARS. Runs in the build before tsc. Keeps the child and
 * parent avatar sets identical from one source.
 */
const { writeFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');
const avatars = require('../../design-tokens/avatars.cjs');

const outDir = join(__dirname, '..', 'dist');
mkdirSync(outDir, { recursive: true });
const js = `/* AUTO-GENERATED from design-tokens/avatars.cjs — do not edit by hand. */\n`
  + `window.GAMEREAD_AVATARS = ${JSON.stringify(avatars)};\n`;
writeFileSync(join(outDir, 'avatars.js'), js, 'utf8');
process.stdout.write('gen-avatars: wrote dist/avatars.js\n');
