/**
 * GameRead — canonical color palette (single source of truth for BOTH apps).
 *
 * The parent web app (UserInterface/tailwind.config.js) imports this object so
 * Tailwind compiles real hex values (keeping opacity utilities like `bg-navy/10`
 * working). The child desktop app generates a CSS-variables file from it
 * (ChildClient/scripts/gen-palette.cjs -> dist/palette.css). Edit colors here
 * and only here; never hard-code hex in either app.
 *
 * Structure matches Tailwind's `colors` shape: DEFAULT is the base shade, named
 * keys are variants. The child generator flattens DEFAULT -> `--name` and
 * variants -> `--name-variant`.
 *
 * 60 / 30 / 10 roles (see spec): neutrals (cream/blue/stage) ~60%, structure &
 * text (blue/navy) ~30%, bright accents (accent/coral/mint/pink) combined ~10%.
 */
module.exports = {
  // --- Surfaces & structure (neutrals) ---
  cream: { DEFAULT: '#FFFBEA', dark: '#F1EAC9' }, // app canvas
  blue: { DEFAULT: '#C5E6FF', deep: '#8EC9F2', soft: '#E3F3FF' }, // chips, container tints
  stage: '#E9E4F0', // neutral wells: empty bars, book placeholders
  canvas: '#F0F7FF', // cool sky-blue page canvas — the app background (replaces cream as the canvas)

  // --- Content ---
  navy: { DEFAULT: '#0B4470', soft: '#3C6C94', faint: '#0B447014' }, // all text/icons; faint = hairlines

  // --- Brand & reward ---
  pink: { DEFAULT: '#EDB4E8', deep: '#D98BD3', soft: '#F6D8F3' }, // brand/reward warmth, badge tiles, avatar rings
  accent: { DEFAULT: '#5B6CFF', dark: '#3F4FE0' }, // primary actions, focus rings, bar fills — the only vivid blue
  coral: { DEFAULT: '#F54A3C', deep: '#D8382B', soft: '#FFDAD5' }, // reward pop (continue, earned, celebrate); white text on coral-deep for AA (4.65:1)
  mint: { DEFAULT: '#B8EBD3', deep: '#7FD4AE', soft: '#E0F6EC' }, // success/completion: goal reached, Finished tag
  amber: { DEFAULT: '#FFB800', deep: '#E0A000' }, // marigold accent pop (nav active, chart, highlights); use NAVY text on it for AA (navy/#FFB800 = 5.8:1)

  // --- Semantic aliases & on-colors (AA-checked) ---
  surface: '#FFFFFF', // card / panel surface
  focus: '#5B6CFF', // single focus-ring token (same hue as accent)
  'on-amber': '#0B4470', // navy — text on amber (5.8:1)
  'on-coral': '#FFFFFF', // white — text on coral-deep (4.65:1)
  'on-accent': '#FFFFFF', // white — text on accent-dark

  // --- Status (on soft tints; danger = real problems only) ---
  ok: '#1F7A4D',
  warn: '#9A5B00',
  danger: '#B3261E',
};
