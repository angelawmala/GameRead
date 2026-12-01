import { app } from 'electron';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';

/**
 * A minimal localStorage-shaped, file-backed store so the main-process Supabase client
 * can persist the auth session across restarts. Lives in the app's userData folder.
 */
function sessionFile(): string {
  return join(app.getPath('userData'), 'gameread-session.json');
}

function readAll(): Record<string, string> {
  try {
    return JSON.parse(readFileSync(sessionFile(), 'utf8')) as Record<string, string>;
  } catch {
    return {};
  }
}

function writeAll(data: Record<string, string>): void {
  const file = sessionFile();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data), 'utf8');
}

export const fileStorage = {
  getItem(key: string): string | null {
    return readAll()[key] ?? null;
  },
  setItem(key: string, value: string): void {
    const data = readAll();
    data[key] = value;
    writeAll(data);
  },
  removeItem(key: string): void {
    const data = readAll();
    delete data[key];
    writeAll(data);
  },
};
