import { cn } from '@/lib/format';
import { avatarPreset } from '@/lib/avatars';

const palette = ['#EDB4E8', '#C5E6FF', '#F7D046', '#A8E0C5'];

export function Avatar({ name, avatarKey, size = 96, className }: { name: string; avatarKey?: string | null; size?: number; className?: string }) {
  const preset = avatarPreset(avatarKey);
  const initials = name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const color = preset ? preset.color : palette[name.length % palette.length];
  return (
    <div
      className={cn('flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-navy', className)}
      style={{ width: size, height: size, background: color, fontSize: size * (preset ? 0.52 : 0.38) }}
      role="img" aria-label={preset ? `${name} (${preset.key})` : name}
    >
      {preset ? preset.emoji : initials}
    </div>
  );
}
