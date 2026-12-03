/**
 * Generates ChildClient/dist/badges.js from the shared catalog
 * (../../design-tokens/badges.cjs) as window.GAMEREAD_BADGES, so the child and
 * parent show identical badge labels/emoji from one source. Runs before tsc.
 */
const { writeFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');
const badges = require('../../design-tokens/badges.cjs');

const outDir = join(__dirname, '..', 'dist');
mkdirSync(outDir, { recursive: true });
writeFileSync(
  join(outDir, 'badges.js'),
  `/* AUTO-GENERATED from design-tokens/badges.cjs — do not edit by hand. */\nwindow.GAMEREAD_BADGES = ${JSON.stringify(badges)};\n`,
  'utf8',
);
process.stdout.write('gen-badges: wrote dist/badges.js\n');
