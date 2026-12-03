/**
 * Generates ChildClient/dist/palette.css from the shared canonical palette
 * (../../design-tokens/palette.cjs), so the child app and the parent web app
 * always use identical colors. Runs before tsc in `npm run build`.
 *
 * DEFAULT -> `--name`, variants -> `--name-variant`. The child's stylesheets
 * reference these as var(--navy), var(--accent), etc. — never hard-coded hex.
 */
const { writeFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');
const palette = require('../../design-tokens/palette.cjs');

const lines = [];
for (const [name, value] of Object.entries(palette)) {
  if (typeof value === 'string') {
    lines.push(`  --${name}: ${value};`);
  } else {
    for (const [variant, hex] of Object.entries(value)) {
      lines.push(variant === 'DEFAULT' ? `  --${name}: ${hex};` : `  --${name}-${variant}: ${hex};`);
    }
  }
}

const css = `/* AUTO-GENERATED from design-tokens/palette.cjs — do not edit by hand. */\n:root {\n${lines.join('\n')}\n}\n`;
const outDir = join(__dirname, '..', 'dist');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'palette.css'), css, 'utf8');
process.stdout.write('gen-palette: wrote dist/palette.css\n');
