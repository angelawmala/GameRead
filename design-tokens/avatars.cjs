/**
 * GameRead — preset child avatars (single source of truth for both apps).
 *
 * No uploads: a child picks one of these keys; both the child app and the parent
 * dashboard render the same emoji + soft background for that key. The child app
 * reads these via a generated dist/avatars.js (scripts/gen-avatars.cjs); the
 * parent web app imports this module directly.
 *
 * Backgrounds use the brand soft tints (see design-tokens/palette.cjs).
 */
module.exports = [
  { key: 'fox',     emoji: '🦊', color: '#F6D8F3' },
  { key: 'cat',     emoji: '🐱', color: '#E3F3FF' },
  { key: 'robot',   emoji: '🤖', color: '#E0F6EC' },
  { key: 'rocket',  emoji: '🚀', color: '#FFE0E0' },
  { key: 'dino',    emoji: '🦕', color: '#E0F6EC' },
  { key: 'panda',   emoji: '🐼', color: '#E3F3FF' },
  { key: 'owl',     emoji: '🦉', color: '#F6D8F3' },
  { key: 'frog',    emoji: '🐸', color: '#E0F6EC' },
  { key: 'unicorn', emoji: '🦄', color: '#F6D8F3' },
  { key: 'bear',    emoji: '🐻', color: '#FFE0E0' },
  { key: 'star',    emoji: '⭐', color: '#E3F3FF' },
  { key: 'bug',     emoji: '🐞', color: '#FFE0E0' },
];
