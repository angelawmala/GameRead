/**
 * GameRead — reading badge catalog (single source of truth for both apps).
 *
 * Keys match public.evaluate_badges. Cosmetic only (no playtime effect). The
 * child app reads these via a generated dist/badges.js; the parent imports this
 * module directly. Weekly tiers are one-time; Challenge Climber is for reading a
 * book above the child's level.
 */
module.exports = [
  { key: 'page_sprout',      label: 'Page Sprout',      emoji: '🌱', hint: '50 pages in a week' },
  { key: 'bookworm',         label: 'Bookworm',         emoji: '🐛', hint: '100 pages in a week' },
  { key: 'story_sprinter',   label: 'Story Sprinter',   emoji: '🏃', hint: '150 pages in a week' },
  { key: 'library_legend',   label: 'Library Legend',   emoji: '📚', hint: '200 pages in a week' },
  { key: 'challenge_climber', label: 'Challenge Climber', emoji: '🧗', hint: 'Read a harder book' },
];
