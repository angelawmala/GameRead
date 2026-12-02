import { app } from 'electron';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';

/**
 * A durable queue of reading sessions that could not be uploaded while offline.
 * Stored as JSON in the app's userData folder. Main-process only.
 * Each item carries a client-generated `id` used as the server row's primary
 * key, so replaying an upload credits the reward at most once.
 */
export interface QueuedSession {
  id: string;
  child_id: string;
  book_id: string;
  started_at: string;   // ISO
  ended_at: string;     // ISO
  verified_minutes: number;
  pages_read: number;
}

function queueFile(): string {
  return join(app.getPath('userData'), 'gameread-session-queue.json');
}

export function listQueue(): QueuedSession[] {
  try {
    return JSON.parse(readFileSync(queueFile(), 'utf8')) as QueuedSession[];
  } catch {
    return [];
  }
}

function writeQueue(items: QueuedSession[]): void {
  const file = queueFile();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(items), 'utf8');
}

export function enqueueSession(item: QueuedSession): void {
  const items = listQueue();
  if (items.some((q) => q.id === item.id)) return; // never double-queue the same session
  items.push(item);
  writeQueue(items);
}

export function removeSession(id: string): void {
  writeQueue(listQueue().filter((q) => q.id !== id));
}
