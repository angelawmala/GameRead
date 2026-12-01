import { app, BrowserWindow, ipcMain } from 'electron';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { supabase } from './supabaseClient';

/**
 * Step 2 harness. Process detection and closing happen ONLY in the main process,
 * using the built-in Windows `tasklist` / `taskkill` commands. The renderer reaches
 * them through a narrow, context-isolated IPC bridge (see preload.ts).
 *
 * Safety: closing is restricted to the approved test apps (Notepad / Calculator).
 * It will never touch Windows system processes, this app, or developer tools.
 */
const CLOSE_ALLOWLIST = new Set(['notepad.exe', 'calc.exe', 'calculatorapp.exe', 'win32calc.exe']);
const IMAGE_RE = /^[a-z0-9 ._-]+\.exe$/i;

function isRunning(image: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (!IMAGE_RE.test(image)) { resolve(false); return; }
    // execFile (no shell) with an argument array prevents command injection via the image name.
    execFile('tasklist', ['/FI', `IMAGENAME eq ${image}`, '/NH'], { windowsHide: true }, (err, stdout) => {
      resolve(!err && stdout.toLowerCase().includes(image.toLowerCase()));
    });
  });
}

function closeImage(image: string): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    execFile('taskkill', ['/IM', image, '/F'], { windowsHide: true }, (err, stdout, stderr) => {
      resolve({ ok: !err, output: `${stdout ?? ''}${stderr ?? ''}`.trim() });
    });
  });
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 880,
    height: 600,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  void win.loadFile(join(__dirname, '..', 'index.html'));
}

ipcMain.handle('process:detect', (_event, image: string) => isRunning(String(image).toLowerCase()));

ipcMain.handle('process:close', (_event, image: string) => {
  const name = String(image).toLowerCase();
  if (!CLOSE_ALLOWLIST.has(name)) {
    return { ok: false, output: `Refused: "${image}" is not in the Notepad / Calculator test allowlist.` };
  }
  return closeImage(name);
});

// ----- Supabase pairing + read-only verification (Step 3) -----

async function ensureAnonSession(): Promise<void> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) {
    const { error } = await supabase.auth.signInAnonymously();
    if (error) throw new Error(error.message);
  }
}

ipcMain.handle('pair:withCode', async (_event, code: string) => {
  try {
    await ensureAnonSession();
    const { error } = await supabase.rpc('pair_device', { p_code: code });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
});

ipcMain.handle('pair:status', async () => {
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return { paired: false };
  const { data: profile } = await supabase.from('profiles').select('child_id').eq('id', user.id).maybeSingle();
  const childId = (profile as { child_id: string | null } | null)?.child_id ?? null;
  if (!childId) return { paired: false };
  const { data: child } = await supabase
    .from('children').select('id, name, family_code, reading_level').eq('id', childId).maybeSingle();
  return { paired: Boolean(child), child };
});

ipcMain.handle('data:summary', async (_event, childId: string) => {
  const assignments = await supabase.from('assignments').select('id').eq('child_id', childId);
  const books = await supabase.from('books').select('id');
  return { assignments: assignments.data?.length ?? 0, books: books.data?.length ?? 0 };
});

// Proof that a paired child cannot edit parent-only data: attempt a parent-only write.
// RLS must reject it (0 rows changed), never the child app.
ipcMain.handle('verify:parentEditBlocked', async (_event, childId: string) => {
  const { data, error } = await supabase
    .from('reward_settings').update({ ratio: 9.99 }).eq('child_id', childId).select();
  if (error) return { blocked: true, reason: error.message };
  return { blocked: (data?.length ?? 0) === 0, rowsChanged: data?.length ?? 0 };
});

ipcMain.handle('pair:signOut', async () => {
  await supabase.auth.signOut();
  return { ok: true };
});

void app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
