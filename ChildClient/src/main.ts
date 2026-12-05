import { app, BrowserWindow, ipcMain, Notification, Menu } from 'electron';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { supabase } from './supabaseClient';
import { listQueue, enqueueSession, removeSession } from './sessionQueue';
import { readMarker, writeMarker, updateMarker, clearMarker, shouldReportCrash } from './shutdownMarker';

/**
 * Main process. All system access (process control, Supabase tokens, the
 * authoritative reading clock) lives here; the renderer reaches a narrow,
 * context-isolated bridge (see preload.ts) and never touches Node or tokens.
 *
 * Safety: app-closing (Step 13 enforcement) never touches Windows system
 * processes, GameRead itself, or non-user-owned processes.
 */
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
  Menu.setApplicationMenu(null); // no native File/Edit/View menu bar
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 680,
    autoHideMenuBar: true,
    frame: false,          // custom in-app title bars (home + reader); no native chrome
    minimizable: false,    // app window can't be minimized during a session (anti-evasion)
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow = win;
  win.on('closed', () => { mainWindow = null; });
  // Clicking the window's X: during the required reading quota it needs the
  // parent emergency PIN; once the child is in bonus (overtime) the quota is
  // already met, so it offers the same Leave/Continue choice as quota-elapse.
  win.on('close', (e) => {
    if (allowQuit) return;
    if (!countdown) return; // no active reading session (e.g. unpaired) → allow close
    const quotaMet = countdown.phase === 'overtime' || countdown.remaining <= 0;
    e.preventDefault();
    if (quotaMet) {
      clearInterval(countdown.timer); // pause bonus accrual while they decide
      send('timer:timeUp', { extra: countdown.extra });
    } else {
      openEmergencyWindow(); // required reading not finished → parent PIN
    }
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
  void syncPolicy(childId); startEnforcement(); // keep app-enforcement rules current
  const { data: child } = await supabase
    .from('children').select('id, name, family_code, reading_level, avatar_key, nickname').eq('id', childId).maybeSingle();
  return { paired: Boolean(child), child };
});

// The child may set only their avatar + nickname (narrow, owns_child-gated RPC).
ipcMain.handle('profile:set', async (_event, childId: string, avatarKey: string | null, nickname: string | null) => {
  const { error } = await supabase.rpc('set_child_profile', {
    p_child: String(childId), p_avatar_key: avatarKey ?? null, p_nickname: nickname ?? null,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
});

// Evaluate + award reading badges (DB computes from verified reading only).
ipcMain.handle('badges:evaluate', async (_event, childId: string) => {
  const { data, error } = await supabase.rpc('evaluate_badges', { p_child: String(childId) });
  if (error) return { ok: false, newly: [], badges: [], error: error.message };
  return data as { ok: boolean; newly: string[]; badges: string[] };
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
  // One RPC returns assigned books with covers, reading progress and the two
  // sort keys (recency, then assignment date), already ordered server-side.
  const { data, error } = await supabase.rpc('get_child_library', { p_child: String(childId) });
  if (error) return { books: [], error: error.message };
  return { books: data ?? [] };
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
  stopEnforcement(); policy = null; policyChildId = null; // stop enforcing once unpaired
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
  goal: number;               // total required seconds for this session (fixed)
  remaining: number;          // seconds left until the reading quota is met
  extra: number;              // bonus seconds read past the quota
  phase: 'reading' | 'overtime';
  timer: NodeJS.Timeout;
  notified5: boolean;
  notified1: boolean;
}
let countdown: Countdown | null = null;
let quotaMetToday = false; // today's required reading is done — drives the reading-lock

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
  clearMarker(); // any intentional teardown is a clean exit; a crash never reaches here
}

// ----- Server reading session + reward loop (Step 7) -----
// The server reward engine (start/record/end_session) is the single source of
// truth for earned minutes. We feed it the verified reading time accrued by the
// Step-6 gate; it turns that into redeemable play minutes in the wallet.
interface ReadSession {
  id: string; childId: string; bookId: string; startedAt: string;
  verifiedSeconds: number; pagesRead: number; currentPage: number; charOffset: number;
  lastRecordAt: number; offline: boolean;
}
let session: ReadSession | null = null;
const RECORD_EVERY_S = 20;

async function recordProgress(): Promise<void> {
  if (!session || session.offline) return; // offline sessions sync on reconnect
  session.lastRecordAt = Date.now();
  await supabase.rpc('record_progress', {
    p_session: session.id,
    p_verified: Math.floor(session.verifiedSeconds / 60),
    p_pages: session.pagesRead,
    p_page: session.currentPage,
    p_offset: session.charOffset,
  });
}

async function endReadingSession(): Promise<{ ok: boolean; bonus?: number; queued?: boolean; error?: string }> {
  if (!session) return { ok: true };
  const cur = session;
  session = null;
  const verified = Math.floor(cur.verifiedSeconds / 60);

  if (!cur.offline) {
    try {
      await supabase.rpc('record_progress', { p_session: cur.id, p_verified: verified, p_pages: cur.pagesRead, p_page: cur.currentPage, p_offset: cur.charOffset });
      const { data, error } = await supabase.rpc('end_session', { p_session: cur.id, p_ended_by: 'child' });
      if (error) throw new Error(error.message);
      void flushQueue();
      return { ok: true, bonus: (data as { bonus_minutes?: number } | null)?.bonus_minutes ?? 0 };
    } catch {
      // Went offline mid-session; fall through and queue it (same id finalizes idempotently).
    }
  }

  enqueueSession({
    id: cur.id, child_id: cur.childId, book_id: cur.bookId,
    started_at: cur.startedAt, ended_at: new Date().toISOString(),
    verified_minutes: verified, pages_read: cur.pagesRead,
  });
  void flushQueue();
  return { ok: true, queued: true };
}

// Drain the offline queue; each upload is idempotent by id, so retries never double-credit.
let flushing = false;
async function flushQueue(): Promise<void> {
  if (flushing) return;
  flushing = true;
  let uploaded = 0;
  try {
    for (const item of listQueue()) {
      const { error } = await supabase.rpc('upload_offline_session', {
        p_id: item.id, p_child: item.child_id, p_book: item.book_id,
        p_started: item.started_at, p_ended: item.ended_at,
        p_verified: item.verified_minutes, p_pages: item.pages_read,
      });
      if (error) break;           // still offline / failing — keep the rest queued
      removeSession(item.id);
      uploaded += 1;
    }
  } catch {
    /* stay queued; try again next time */
  } finally {
    flushing = false;
  }
  if (uploaded > 0) send('wallet:refresh', { uploaded });
}

async function getRequiredMinutes(childId: string): Promise<number> {
  const { data } = await supabase
    .from('reward_settings').select('required_minutes').eq('child_id', childId).maybeSingle();
  const m = (data as { required_minutes: number } | null)?.required_minutes;
  return typeof m === 'number' ? m : 20;
}

function emitTick(paused: boolean): void {
  if (!countdown) return;
  send('timer:tick', {
    remaining: countdown.remaining, extra: countdown.extra,
    phase: countdown.phase, paused, goal: countdown.goal,
  });
}

function tick(): void {
  if (!countdown) return;
  // Not reading right now → hold the clock and tell the renderer it is paused.
  if (!isCrediting()) { emitTick(true); return; }

  // Accrue verified reading toward the server reward session.
  if (session) {
    session.verifiedSeconds += 1;
    if ((Date.now() - session.lastRecordAt) / 1000 >= RECORD_EVERY_S) void recordProgress().catch(() => undefined);
  }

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
  quotaMetToday = true; // reading done — the reading-lock lifts immediately
  updateMarker({ quotaMet: true }); // quota satisfied — a later kill is no longer a bypass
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
    goal: remaining,
    remaining,
    extra: 0,
    phase: 'reading',
    timer,
    notified5: remaining <= 300,
    notified1: remaining <= 60,
  };
  // Drop a crash marker for the lifetime of this required-reading session.
  writeMarker({ childId: String(childId), startedAt: new Date().toISOString(), phase: 'reading', quotaMet: remaining <= 0 });
  emitTick(!isCrediting());
  if (remaining <= 0) reachedQuota();
  return { ok: true, requiredMinutes: minutes };
});

ipcMain.handle('timer:continue', () => {
  if (!countdown) return { ok: false };
  countdown.phase = 'overtime';
  updateMarker({ phase: 'overtime', quotaMet: true });
  clearInterval(countdown.timer); // safe if already stopped; restart bonus accrual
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

ipcMain.handle('timer:leave', async () => {
  stopTimer();
  await endReadingSession();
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
    await endReadingSession();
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

// ----- Custom window chrome (the window is frameless) -----
// The home's exit control routes through the same close gate as the old native
// X: PIN during the quota, Leave/Continue in overtime.
ipcMain.handle('app:requestExit', () => {
  mainWindow?.close();
  return { ok: true };
});

// Full-screen toggle for the reading window (OS-level; the app stays open).
ipcMain.handle('window:toggleFullscreen', () => {
  if (!mainWindow) return { fullscreen: false };
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  return { fullscreen: next };
});

// ----- Per-child reader display preferences (child-owned row) -----
ipcMain.handle('prefs:get', async (_event, childId: string) => {
  const { data, error } = await supabase
    .from('child_display_prefs').select('*').eq('child_id', String(childId)).maybeSingle();
  if (error) return { prefs: null, error: error.message };
  return { prefs: data ?? null };
});

ipcMain.handle('prefs:save', async (_event, childId: string, prefs: Record<string, unknown>) => {
  const row = { child_id: String(childId), ...prefs, updated_at: new Date().toISOString() };
  const { error } = await supabase.from('child_display_prefs').upsert(row, { onConflict: 'child_id' });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
});

// ----- Bookmarks (per child + book, anchored to a character offset) -----
ipcMain.handle('bookmarks:list', async (_event, childId: string, bookId: string) => {
  const { data, error } = await supabase
    .from('bookmarks').select('char_offset').eq('child_id', String(childId)).eq('book_id', String(bookId))
    .order('char_offset', { ascending: true });
  if (error) return { offsets: [], error: error.message };
  return { offsets: (data ?? []).map((b) => (b as { char_offset: number }).char_offset) };
});

ipcMain.handle('bookmarks:add', async (_event, childId: string, bookId: string, offset: number) => {
  const { error } = await supabase.from('bookmarks')
    .upsert({ child_id: String(childId), book_id: String(bookId), char_offset: Math.max(0, Math.floor(offset)) },
      { onConflict: 'child_id,book_id,char_offset', ignoreDuplicates: true });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
});

ipcMain.handle('bookmarks:remove', async (_event, childId: string, bookId: string, offset: number) => {
  const { error } = await supabase.from('bookmarks').delete()
    .eq('child_id', String(childId)).eq('book_id', String(bookId)).eq('char_offset', Math.floor(offset));
  if (error) return { ok: false, error: error.message };
  return { ok: true };
});

// Reading session lifecycle (renderer opens/closes a book).
ipcMain.handle('read:start', async (_event, childId: string, bookId: string) => {
  if (session) return { ok: true, sessionId: session.id };
  const common = {
    childId: String(childId), bookId: String(bookId),
    verifiedSeconds: 0, pagesRead: 1, currentPage: 1, charOffset: 0, lastRecordAt: Date.now(),
  };
  try {
    const { data, error } = await supabase.rpc('start_session', { p_child: common.childId, p_book: common.bookId });
    if (error) throw new Error(error.message);
    const row = data as { id: string; started_at: string };
    session = { ...common, id: row.id, startedAt: row.started_at ?? new Date().toISOString(), offline: false };
    void flushQueue();
    return { ok: true, sessionId: row.id };
  } catch {
    // Offline: run the session locally with a client id; it uploads on reconnect.
    session = { ...common, id: randomUUID(), startedAt: new Date().toISOString(), offline: true };
    return { ok: true, sessionId: session.id, offline: true };
  }
});

ipcMain.handle('read:progress', (_event, pagesRead: number, currentPage: number, charOffset: number) => {
  if (session) {
    session.pagesRead = Math.max(session.pagesRead, Number(pagesRead) || 1);
    session.currentPage = Number(currentPage) || 1;
    session.charOffset = Math.max(0, Math.floor(Number(charOffset) || 0));
  }
  return { ok: true };
});

ipcMain.handle('read:end', () => endReadingSession());

// Wallet + play redemption.
ipcMain.handle('wallet:get', async (_event, childId: string) => {
  const { data, error } = await supabase.rpc('get_wallet', { p_child: String(childId) });
  if (error) return { error: error.message };
  const row = Array.isArray(data) ? data[0] : data;
  return { wallet: row ?? null };
});

ipcMain.handle('play:start', async (_event, childId: string, minutes: number) => {
  const { error } = await supabase.rpc('start_play', { p_child: String(childId), p_minutes: Math.floor(Number(minutes)) });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
});

ipcMain.handle('play:end', async (_event, childId: string) => {
  const { error } = await supabase.rpc('end_play', { p_child: String(childId) });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
});

// ===== Step 13: app enforcement (reading-lock) =====
// The parent's app rules / schedule / required-minutes are synced here and
// cached to disk for offline use. A ~2s scan then closes offending apps.
// Slice 1 enforces only the Blocked list (always). The allow-list reading-lock
// (close non-allowed apps until the quota is met / outside lockdown hours)
// builds on this. Hard safety: never touch Windows system processes or GameRead.
interface Policy {
  block: string[];   // lowercased exe names the parent always blocks
  allow: string[];   // lowercased exe names allowed during a reading-lock (slice 2)
  requiredMinutes: number;
  schedule: { day: number; hour: number; kind: string }[]; // 'reading' | 'lockdown' (slice 2)
}
let policy: Policy | null = null;
let policyChildId: string | null = null;

// OS shell + core Windows services + GameRead itself are never closed.
const CRITICAL = new Set<string>([
  'explorer.exe', 'dwm.exe', 'winlogon.exe', 'wininit.exe', 'csrss.exe', 'smss.exe',
  'services.exe', 'lsass.exe', 'lsaiso.exe', 'svchost.exe', 'fontdrvhost.exe', 'sihost.exe',
  'ctfmon.exe', 'taskhostw.exe', 'runtimebroker.exe', 'searchhost.exe', 'searchapp.exe',
  'startmenuexperiencehost.exe', 'shellexperiencehost.exe', 'textinputhost.exe',
  'applicationframehost.exe', 'systemsettings.exe', 'dllhost.exe', 'conhost.exe',
  'audiodg.exe', 'spoolsv.exe', 'system', 'registry', 'memory compression', 'electron.exe',
]);
function selfImage(): string {
  try { return (process.execPath.split(/[\\/]/).pop() ?? '').toLowerCase(); } catch { return ''; }
}

const policyFile = (): string => join(app.getPath('userData'), 'gameread-policy.json');
function loadCachedPolicy(): void {
  try { policy = JSON.parse(readFileSync(policyFile(), 'utf8')) as Policy; } catch { /* none yet */ }
}
function cachePolicy(): void {
  try { if (policy) writeFileSync(policyFile(), JSON.stringify(policy)); } catch { /* best-effort */ }
}

async function syncPolicy(childId: string): Promise<void> {
  try {
    const [rulesR, schedR, rewardR, walletR] = await Promise.all([
      supabase.from('rules').select('kind, exe_name').eq('child_id', childId),
      supabase.from('schedule_blocks').select('day, hour, kind').eq('child_id', childId),
      supabase.from('reward_settings').select('required_minutes').eq('child_id', childId).maybeSingle(),
      supabase.rpc('get_wallet', { p_child: childId }),
    ]);
    if (rulesR.error) return; // unreadable (offline) — keep the cached policy
    const rules = (rulesR.data ?? []) as { kind: string; exe_name: string }[];
    policy = {
      block: rules.filter((r) => r.kind === 'block').map((r) => r.exe_name.toLowerCase()),
      allow: rules.filter((r) => r.kind === 'allow').map((r) => r.exe_name.toLowerCase()),
      requiredMinutes: (rewardR.data as { required_minutes: number } | null)?.required_minutes ?? 20,
      schedule: (schedR.data ?? []) as { day: number; hour: number; kind: string }[],
    };
    policyChildId = childId;
    const w = Array.isArray(walletR.data) ? walletR.data[0] : walletR.data;
    const todayRead = (w as { today_read_minutes?: number } | null)?.today_read_minutes ?? 0;
    quotaMetToday = todayRead >= policy.requiredMinutes;
    cachePolicy();
  } catch { /* offline — keep cached policy */ }
}

// Running processes (lowercased image + whether it owns a visible window) via
// `tasklist /v`. Window info lets the reading-lock target only user-facing apps,
// never background or shell processes.
function listProcessesV(): Promise<{ image: string; title: string; user: string }[]> {
  return new Promise((resolve) => {
    execFile('tasklist', ['/v', '/fo', 'csv', '/nh'], { windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, stdout) => {
      if (err || !stdout) { resolve([]); return; }
      const rows: { image: string; title: string; user: string }[] = [];
      for (const line of stdout.split(/\r?\n/)) {
        if (!line.startsWith('"')) continue;
        const parts = line.replace(/^"/, '').replace(/"$/, '').split('","'); // image kept in original case
        const image = parts[0] ?? '';
        const user = parts[6] ?? '';
        const raw = parts[parts.length - 1] ?? '';
        if (image) rows.push({ image, title: raw && raw !== 'N/A' ? raw : '', user });
      }
      resolve(rows);
    });
  });
}

// Only the signed-in user's own apps are ever reported or targeted; SYSTEM,
// service, and window-station accounts are excluded, so the parent never sees
// or can close an OS/system process.
function isUserProc(user: string): boolean {
  const u = (user || '').trim().toLowerCase();
  if (!u || u === 'n/a') return false;
  const slash = u.lastIndexOf('\\');
  const domain = slash >= 0 ? u.slice(0, u.indexOf('\\')) : '';
  const acct = slash >= 0 ? u.slice(slash + 1) : u;
  if (domain === 'nt authority' || domain === 'window manager' || domain === 'font driver host') return false;
  if (acct === 'system' || acct === 'local service' || acct === 'network service') return false;
  return true;
}

// The reading-lock is on during a scheduled lockdown hour, or until today's
// required reading is met.
function inLockdownHour(): boolean {
  if (!policy || policy.schedule.length === 0) return false;
  const now = new Date();
  const day = (now.getDay() + 6) % 7; // JS Sun=0..Sat=6 -> Mon=0..Sun=6
  return policy.schedule.some((s) => s.day === day && s.hour === now.getHours() && s.kind === 'lockdown');
}
function quotaMet(): boolean {
  if (countdown && (countdown.phase === 'overtime' || countdown.remaining <= 0)) return true;
  return quotaMetToday;
}
function isLocked(): boolean {
  return inLockdownHour() || !quotaMet();
}

// Non-allowed apps get a grace warning before they close, so the child can
// return to reading and nothing vanishes without notice.
const GRACE_MS = 15000;
const pendingClose = new Map<string, number>();

let enforcing = false;
async function enforceTick(): Promise<void> {
  if (enforcing || !policy || !policyChildId) return;
  enforcing = true;
  try {
    const self = selfImage();
    const locked = isLocked();
    const procs = await listProcessesV();
    const windowed = new Set(procs.filter((p) => p.title && isUserProc(p.user)).map((p) => p.image.toLowerCase()));
    // forget pending closes that are gone, now allowed, or no longer locked
    for (const img of [...pendingClose.keys()]) {
      if (!locked || !windowed.has(img) || policy.allow.includes(img)) pendingClose.delete(img);
    }
    const seen = new Set<string>();
    for (const p of procs) {
      const img = p.image.toLowerCase();
      if (seen.has(img) || CRITICAL.has(img) || img === self) continue;
      seen.add(img);
      if (policy.block.includes(img)) {              // Blocked: always, immediately
        const { ok } = await closeImage(img);
        if (ok) notify('GameRead', `"${p.image}" is blocked and was closed.`);
        continue;
      }
      // Reading-lock: close non-allowed windowed apps after a grace warning.
      if (locked && windowed.has(img) && !policy.allow.includes(img)) {
        const since = pendingClose.get(img);
        if (since === undefined) {
          pendingClose.set(img, Date.now());
          notify('GameRead', `Reading time isn't finished — "${p.image}" will close in 15s. Open GameRead to keep reading.`);
        } else if (Date.now() - since >= GRACE_MS) {
          const { ok } = await closeImage(img);
          if (ok) notify('GameRead', `"${p.image}" closed — finish your reading time first.`);
          pendingClose.delete(img);
        }
      }
    }
  } catch { /* ignore a bad scan; retry next tick */ }
  finally { enforcing = false; }
}

// Report the currently-running windowed apps so the parent can pick exact
// process names to allow/block (no more guessing "VS Code.exe" vs "Code.exe").
async function reportDeviceApps(): Promise<void> {
  if (!policyChildId) return;
  try {
    const self = selfImage();
    const seen = new Set<string>();
    const apps: { exe: string; title: string }[] = [];
    for (const p of await listProcessesV()) {
      const lc = p.image.toLowerCase();
      if (!p.title || !isUserProc(p.user) || CRITICAL.has(lc) || lc === self || seen.has(lc)) continue;
      seen.add(lc);
      apps.push({ exe: p.image, title: p.title });
    }
    await supabase.rpc('report_device_apps', { p_child: policyChildId, p_apps: apps });
  } catch { /* best-effort; offline is fine */ }
}

let enforceTimer: NodeJS.Timeout | null = null;
let reportTimer: NodeJS.Timeout | null = null;
function startEnforcement(): void {
  if (!enforceTimer) enforceTimer = setInterval(() => { void enforceTick(); }, 2000);
  if (!reportTimer) { void reportDeviceApps(); reportTimer = setInterval(() => { void reportDeviceApps(); }, 30000); }
}
function stopEnforcement(): void {
  if (enforceTimer) { clearInterval(enforceTimer); enforceTimer = null; }
  if (reportTimer) { clearInterval(reportTimer); reportTimer = null; }
}

app.setAppUserModelId('com.gameread.child');

void app.whenReady().then(async () => {
  createWindow();
  loadCachedPolicy(); // enforce from the last-synced rules even while offline
  try { await ensureAnonSession(); } catch { /* offline — queue flushes later */ }
  void reportCrashIfAny();
  void flushQueue();
  // Step 13: load the paired child's policy, then scan on an interval.
  try {
    const { data: u } = await supabase.auth.getUser();
    const uid = u.user?.id;
    if (uid) {
      const { data: prof } = await supabase.from('profiles').select('child_id').eq('id', uid).maybeSingle();
      const cid = (prof as { child_id: string | null } | null)?.child_id ?? null;
      if (cid) await syncPolicy(cid);
    }
  } catch { /* offline — use cached policy */ }
  startEnforcement();
  setInterval(() => { if (policyChildId) void syncPolicy(policyChildId); }, 60_000);
});

// A marker left behind by a previous run means the app was killed mid-session
// (Task Manager, power loss, crash) rather than exited cleanly. Report it once,
// then clear it so it is never reported twice.
async function reportCrashIfAny(): Promise<void> {
  const marker = readMarker();
  if (!marker) return;
  clearMarker();
  if (!shouldReportCrash(marker)) return;
  try {
    const detail = `Started ${marker.startedAt}, phase ${marker.phase}.`;
    await supabase.rpc('report_unexpected_shutdown', { p_child: marker.childId, p_detail: detail });
  } catch {
    /* offline — the parent simply won't see this one; best-effort by design */
  }
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
