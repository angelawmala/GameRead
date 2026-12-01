// Plain script (no imports/exports) for the emergency-exit window.
interface EmgExitResult { ok: boolean; locked?: boolean; locked_until?: string; attempts_left?: number; error?: string }
interface EmgApi {
  status(): Promise<{ paired: boolean; child?: { id: string } }>;
  emergencyExit(childId: string, pin: string): Promise<EmgExitResult>;
  emergencyCancel(): Promise<{ ok: boolean }>;
}

function bootEmergency(): void {
  const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
  const setMsg = (text: string): void => { el('msg').textContent = text; };

  const api = (window as unknown as { child?: EmgApi }).child;
  if (!api) { setMsg('Bridge missing (preload did not load).'); return; }

  let childId: string | null = null;
  api.status()
    .then((st) => { childId = st.paired && st.child ? st.child.id : null; if (!childId) setMsg('No paired child.'); })
    .catch((e) => setMsg('Status failed: ' + String(e)));

  // Turn the server's verify result into a message for the parent. We show the
  // tries remaining and lockout length because this prompt is for the parent,
  // not an attacker enumerating — clarity beats withholding here.
  function handleResult(r: EmgExitResult): void {
    if (r.error) { setMsg('Could not verify: ' + r.error); return; }
    if (r.ok) { setMsg('Correct — exiting…'); return; }
    if (r.locked) {
      const until = r.locked_until ? new Date(r.locked_until).getTime() : 0;
      const mins = until ? Math.ceil(Math.max(0, until - Date.now()) / 60000) : 0;
      setMsg(`Too many attempts. Locked for about ${mins} more minute(s).`);
      return;
    }
    const left = typeof r.attempts_left === 'number' ? ` ${r.attempts_left} attempt(s) left.` : '';
    setMsg('Incorrect PIN.' + left);
  }

  (el('exit-btn') as HTMLButtonElement).onclick = (): void => {
    if (!childId) { setMsg('No paired child.'); return; }
    const pin = (el('pin') as HTMLInputElement).value;
    if (!/^\d{4,8}$/.test(pin)) { setMsg('PIN is 4–8 digits.'); return; }
    setMsg('Checking…');
    api!.emergencyExit(childId, pin).then(handleResult).catch((e) => setMsg('Exit failed: ' + String(e)));
  };

  (el('cancel-btn') as HTMLButtonElement).onclick = (): void => { void api!.emergencyCancel(); };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootEmergency);
else bootEmergency();
