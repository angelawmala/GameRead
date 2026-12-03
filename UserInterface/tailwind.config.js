/** GameRead design tokens — colors come from the shared palette (single source
 *  of truth for both the web app and the child desktop app). Edit colors in
 *  ../design-tokens/palette.cjs, never here. */
import palette from '../design-tokens/palette.cjs';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: palette,
      fontFamily: {
        sans: ['Jost', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        serif: ['Lora', 'Georgia', 'serif'],
      },
      borderRadius: { card: '28px', pill: '999px' },
      boxShadow: {
        soft: '0 6px 24px -8px rgba(11, 68, 112, 0.25)',
        window: '0 24px 60px -20px rgba(11, 68, 112, 0.45)',
      },
    },
  },
  plugins: [],
};
