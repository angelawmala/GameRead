/**
 * Preset child avatars for the parent app. Mirrors design-tokens/avatars.cjs
 * (the child app generates its copy from that file) — keep the two in sync.
 */
export interface AvatarPreset { key: string; emoji: string; color: string }

export const AVATAR_PRESETS: AvatarPreset[] = [
  { key: 'fox', emoji: '🦊', color: '#F6D8F3' },
  { key: 'cat', emoji: '🐱', color: '#E3F3FF' },
  { key: 'robot', emoji: '🤖', color: '#E0F6EC' },
  { key: 'rocket', emoji: '🚀', color: '#FFE0E0' },
  { key: 'dino', emoji: '🦕', color: '#E0F6EC' },
  { key: 'panda', emoji: '🐼', color: '#E3F3FF' },
  { key: 'owl', emoji: '🦉', color: '#F6D8F3' },
  { key: 'frog', emoji: '🐸', color: '#E0F6EC' },
  { key: 'unicorn', emoji: '🦄', color: '#F6D8F3' },
  { key: 'bear', emoji: '🐻', color: '#FFE0E0' },
  { key: 'star', emoji: '⭐', color: '#E3F3FF' },
  { key: 'bug', emoji: '🐞', color: '#FFE0E0' },
];

export function avatarPreset(key: string | null | undefined): AvatarPreset | null {
  return AVATAR_PRESETS.find((a) => a.key === key) ?? null;
}
