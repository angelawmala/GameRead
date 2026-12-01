import { app, BrowserWindow, ipcMain, Notification } from 'electron';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { supabase } from './supabaseClient';

/**
 * Main process. All system access (process control, Supabase tokens, the
 * authoritative reading clock) lives here; the renderer reaches a narrow,
 * context-isolated bridge (see preload.ts) and never touches Node or tokens.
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

let mainWindow: BrowserWindow | null = null;
let emergencyWin: BrowserWindow | null = null;
let allowQuit = false;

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
  mainWindow = win;
  win.on('closed', () => { mainWindow = null; });
  // Clicking the window's X does not quit; it opens the parent emergency-exit prompt.
  win.on('close', (e) => {
    if (allowQuit) return;
    e.preventDefault();
    openEmergencyWindow();
  });
  void win.loadFile(join(__dirname, '..', 'index.html'));
}

// A small modal window that only accepts the parent emergency PIN.
function openEmergencyWindow(): void {
  if (emergencyWin) { emergencyWin.focus(); return; }
  const w = new BrowserWindow({
    width: 380,
    height: 320,
    parent: mainWindow ?? undefined,
    modal: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  emergencyWin = w;
  w.setMenuBarVisibility(false);
  w.on('closed', () => { emergencyWin = null; });
  void w.loadFile(join(__dirname, '..', 'emergency.html'));
}

function send(channel: string, payload: unknown): void {
  mainWindow?.webContents.send(channel, payload);
}

function notify(title: string, body: string): void {
  if (Notification.isSupported()) new Notification({ title, body }).show();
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

// ----- Reading library (Step 5): assigned books + their text content -----
// The child may only open books assigned to them; content is pulled from the
// book-files Storage bucket, which RLS scopes to the child's family.
ipcMain.handle('books:assigned', async (_event, childId: string) => {
  const { data: asgs, error: ae } = await supabase
    .from('assignments').select('book_id').eq('child_id', String(childId));
  if (ae) return { books: [], error: ae.message };
  const ids = Array.from(new Set((asgs ?? []).map((a) => (a as { book_id: string }).book_id)));
  if (ids.length === 0) return { books: [] };
  const { data: books, error: be } = await supabase
    .from('books').select('id, title, author, level, total_pages').in('id', ids);
  if (be) return { books: [], error: be.message };
  return { books: books ?? [] };
});

ipcMain.handle('books:content', async (_event, bookId: string) => {
  const { data: book, error } = await supabase
    .from('books').select('content_path').eq('id', String(bookId)).single();
  if (error) return { error: error.message };
  const path = (book as { content_path: string | null } | null)?.content_path;
  if (!path) return { error: 'This book has no readable content.' };
  const dl = await supabase.storage.from('book-files').download(path);
  if (dl.error) return { error: dl.error.message };
  const text = await dl.data.text();
  return { text };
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
  stopTimer();
  await supabase.auth.signOut();
  return { ok: true };
});

// ----- Required reading time + time-driven exit (default exit path) -----
//
// The authoritative clock lives in the main process so the renderer cannot
// fast-forward it. For now it ticks on wall-clock time; once the reading
// window exists it will tick only while the child is actively reading.
interface Countdown {
  childId: string;
  remaining: number;          // seconds left until the reading quota is met
  extra: number;              // bonus seconds read past the quota
  phase: 'reading' | 'overtime';
  timer: NodeJS.Timeout;
  notified5: boolean;
  notified1: boolean;
}
let countdown: Countdown | null = null;

// "Verified reading" gate (Step 6): the clock only advances while the child is
// actually reading — the reader is open, the window is focused, and the child
// has not gone idle. The renderer reports the reader/idle part; focus is checked
// here so the time cannot be earned with the app in the background.
let readingActive = false;

function isCrediting(): boolean {
  return readingActive && (mainWindow?.isFocused() ?? false);
}

function stopTimer(): void {
  if (countdown) { clearInterval(countdown.timer); countdown = null; }
  readingActive = false;
}

async function getRequiredMinutes(childId: string): Promise<number> {
  const { data } = await supabase
    .from('reward_settings').select('required_minutes').eq('child_id', childId).maybeSingle();
  const m = (data as { required_minutes: number } | null)?.required_minutes;
  return typeof m === 'number' ? m : 20;
}

function emitTick(paused: boolean): void {
  if (!countdown) return;
  send('timer:tick', { remaining: countdown.remaining, extra: countdown.extra, phase: countdown.phase, paused });
}

function tick(): void {
  if (!countdown) return;
  // Not reading right now → hold the clock and tell the renderer it is paused.
  if (!isCrediting()) { emitTick(true); return; }

  if (countdown.phase === 'reading') {
    countdown.remaining -= 1;
    if (!countdown.notified5 && countdown.remaining === 300) {
      countdown.notified5 = true;
      notify('GameRead', '5 minutes of reading time left.');
    }
    if (!countdown.notified1 && countdown.remaining === 60) {
      countdown.notified1 = true;
      notify('GameRead', '1 minute of reading time left.');
    }
    if (countdown.remaining <= 0) {
      countdown.remaining = 0;
      reachedQuota();
      return;
    }
  } else {
    countdown.extra += 1;
  }
  emitTick(false);
}

function reachedQuota(): void {
  if (!countdown) return;
  // Pause at the quota and ask the child what to do next.
  clearInterval(countdown.timer);
  notify('GameRead', 'Reading time complete. Leave or keep reading for bonus time?');
  send('timer:timeUp', { extra: countdown.extra });
}

ipcMain.handle('timer:start', async (_event, childId: string) => {
  if (countdown) return { ok: true, resumed: true };
  const minutes = await getRequiredMinutes(String(childId));
  const remaining = Math.max(0, Math.round(minutes * 60));
  const timer = setInterval(tick, 1000);
  countdown = {
    childId: String(childId),
    remaining,
    extra: 0,
    phase: 'reading',
    timer,
    notified5: remaining <= 300,
    notified1: remaining <= 60,
  };
  emitTick(!isCrediting());
  if (remaining <= 0) reachedQuota();
  return { ok: true, requiredMinutes: minutes };
});

ipcMain.handle('timer:continue', () => {
  if (!countdown || countdown.phase === 'overtime') return { ok: false };
  countdown.phase = 'overtime';
  countdown.timer = setInterval(tick, 1000);
  emitTick(!isCrediting());
  return { ok: true };
});

// Renderer reports whether a book is open and the child is actively reading
// (not idle). Combined with window focus, this gates whether the clock advances.
ipcMain.handle('reading:setActive', (_event, active: boolean) => {
  readingActive = Boolean(active);
  return { ok: true };
});

ipcMain.handle('timer:leave', () => {
  stopTimer();
  allowQuit = true;
  app.quit();
  return { ok: true };
});

// ----- Emergency exit: a parent PIN, verified server-side -----
// The hash never reaches this client; verify_exit_pin enforces the 5-try lockout.
ipcMain.handle('exit:emergency', async (_event, childId: string, pin: string) => {
  const { data, error } = await supabase.rpc('verify_exit_pin', {
    p_child: String(childId),
    p_pin: String(pin),
  });
  if (error) return { ok: false, error: error.message };
  const res = data as { ok: boolean; locked: boolean; locked_until?: string; attempts_left?: number };
  if (res.ok) {
    stopTimer();
    allowQuit = true;
    app.quit();
  }
  return res;
});

// Parent dismissed the emergency prompt (X stays open; reading continues).
ipcMain.handle('emergency:cancel', () => {
  emergencyWin?.close();
  return { ok: true };
});

app.setAppUserModelId('com.gameread.child');

void app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
