import { app } from 'electron';
import { readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';

/**
 * A one-slot marker that exists on disk only while a required-reading session
 * is in progress. Every clean exit (Leave, emergency PIN, sign-out) clears it,
 * so if the marker is still present at the next launch the previous run was
 * killed (Task Manager, power loss, crash) instead of exited normally — a
 * possible attempt to escape the reading quota. Main-process only.
 */
export interface ShutdownMarker {
  childId: string;
  startedAt: string;        // ISO — when the reading session began
  phase: 'reading' | 'overtime';
  quotaMet: boolean;        // true once the required minutes were reached
}

function markerFile(): string {
  return join(app.getPath('userData'), 'gameread-session.lock');
}

export function readMarker(): ShutdownMarker | null {
  try {
    return JSON.parse(readFileSync(markerFile(), 'utf8')) as ShutdownMarker;
  } catch {
    return null;
  }
}

export function writeMarker(m: ShutdownMarker): void {
  const file = markerFile();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(m), 'utf8');
}

/** Patch the live marker in place (no-op if none exists). */
export function updateMarker(patch: Partial<ShutdownMarker>): void {
  const m = readMarker();
  if (m) writeMarker({ ...m, ...patch });
}

export function clearMarker(): void {
  try {
    rmSync(markerFile(), { force: true });
  } catch {
    /* already gone */
  }
}

/**
 * Policy: does a leftover marker from a killed run deserve a parent alert?
 *
 * TODO(policy) — this is the one real judgement call in step 12, so it's left
 * for you to decide. A crash is only a *bypass* risk while the child still owes
 * required reading; once the quota is met, force-quitting the app isn't cheating
 * the reader, so a notification would just be noise for the parent.
 *
 * The default below alerts only when the quota had NOT yet been met. Other
 * defensible policies you might prefer:
 *   - always alert (`return true`) — treat any abnormal exit as worth knowing;
 *   - alert only mid-`reading` phase (`return marker.phase === 'reading'`);
 *   - alert only if the crash was recent (ignore a marker hours/days old).
 */
export function shouldReportCrash(marker: ShutdownMarker): boolean {
  return !marker.quotaMet;
}
