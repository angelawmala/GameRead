import { app, BrowserWindow, ipcMain } from 'electron';
import { join } from 'node:path';
import { execFile } from 'node:child_process';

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

void app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
