/**
 * Parent-recognizable display names for Windows process images. The rules still
 * store and match the exact exe_name; this only makes the detected-apps list
 * readable (e.g. "WhatsApp.Root.exe" -> "WhatsApp", "Code.exe" -> "VS Code").
 *
 * Keys are the lowercased first dot-segment of the exe (so "WhatsApp.Root.exe"
 * keys on "whatsapp").
 */
const KNOWN: Record<string, string> = {
  chrome: 'Chrome',
  msedge: 'Microsoft Edge',
  firefox: 'Firefox',
  opera: 'Opera',
  brave: 'Brave',
  code: 'VS Code',
  winword: 'Word',
  excel: 'Excel',
  powerpnt: 'PowerPoint',
  outlook: 'Outlook',
  onenote: 'OneNote',
  teams: 'Microsoft Teams',
  whatsapp: 'WhatsApp',
  discord: 'Discord',
  slack: 'Slack',
  zoom: 'Zoom',
  spotify: 'Spotify',
  steam: 'Steam',
  epicgameslauncher: 'Epic Games',
  roblox: 'Roblox',
  robloxplayerbeta: 'Roblox',
  minecraft: 'Minecraft',
  notepad: 'Notepad',
  calc: 'Calculator',
  calculatorapp: 'Calculator',
  acrobat: 'Adobe Acrobat',
  acrord32: 'Adobe Reader',
  vlc: 'VLC',
  obs64: 'OBS Studio',
};

/** Clean an unmapped base into Title Case, keeping ALL-CAPS acronyms intact. */
function prettify(seg: string): string {
  const spaced = seg
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2') // camelCase -> "camel Case"
    .replace(/\s+/g, ' ')
    .trim();
  return spaced
    .split(' ')
    .map((w) => (/[a-z]/.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
}

/** A friendly name for a process image, e.g. "WhatsApp.Root.exe" -> "WhatsApp". */
export function friendlyAppName(exeName: string): string {
  const base = (exeName || '').replace(/\.exe$/i, '').split('.')[0] ?? '';
  return KNOWN[base.toLowerCase()] ?? prettify(base) ?? exeName;
}
