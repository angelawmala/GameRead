// Plain renderer script (no imports/exports) so it loads directly via <script>.
interface AgentApi {
  detect(image: string): Promise<boolean>;
  close(image: string): Promise<{ ok: boolean; output: string }>;
}

function boot(): void {
  const statusEl = document.getElementById('status');
  const setStatus = (text: string): void => { if (statusEl) statusEl.textContent = text; };

  window.addEventListener('error', (e) => setStatus('Script error: ' + e.message));

  const agent = (window as unknown as { agent?: AgentApi }).agent;
  setStatus(agent
    ? 'Ready — main-process bridge connected. Open Notepad, then click Detect Notepad.'
    : 'ERROR: the agent bridge is missing (preload did not load).');

  document.getElementById('detect')?.addEventListener('click', () => {
    if (!agent) { setStatus('ERROR: bridge missing.'); return; }
    setStatus('Checking…');
    agent.detect('notepad.exe')
      .then((running) => setStatus(running ? 'Notepad IS running.' : 'Notepad is not running.'))
      .catch((err: Error) => setStatus('Detect failed: ' + err.message));
  });

  document.getElementById('close')?.addEventListener('click', () => {
    if (!agent) { setStatus('ERROR: bridge missing.'); return; }
    setStatus('Closing…');
    agent.close('notepad.exe')
      .then((r) => setStatus(r.ok ? 'Closed Notepad.' : 'Could not close Notepad: ' + (r.output || '(was it running?)')))
      .catch((err: Error) => setStatus('Close failed: ' + err.message));
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
