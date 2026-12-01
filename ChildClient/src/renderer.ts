// Plain renderer script (no imports/exports) so it loads directly via <script>.
interface PairedChild { id: string; name: string; family_code: string; reading_level: string }
interface StatusResult { paired: boolean; child?: PairedChild }
interface TickData { remaining: number; extra: number; phase: string }
interface ChildApi {
  pair(code: string): Promise<{ ok: boolean; error?: string }>;
  status(): Promise<StatusResult>;
  summary(childId: string): Promise<{ assignments: number; books: number }>;
  verifyParentEditBlocked(childId: string): Promise<{ blocked: boolean; rowsChanged?: number; reason?: string }>;
  signOut(): Promise<{ ok: boolean }>;
  startTimer(childId: string): Promise<{ ok: boolean; requiredMinutes?: number }>;
  continueReading(): Promise<{ ok: boolean }>;
  leave(): Promise<{ ok: boolean }>;
  onTick(cb: (d: TickData) => void): void;
  onTimeUp(cb: (d: { extra: number }) => void): void;
}

function boot(): void {
  const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
  const val = (id: string): string => (el(id) as HTMLInputElement).value;
  const setStatus = (text: string): void => { el('status').textContent = text; };
  const fail = (where: string, e: unknown): void => setStatus(`${where} failed: ${e instanceof Error ? e.message : String(e)}`);
  const mmss = (total: number): string => {
    const s = Math.max(0, Math.round(total));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  window.addEventListener('error', (e) => setStatus('Script error: ' + e.message));
  window.addEventListener('unhandledrejection', (e) => setStatus('Unhandled rejection: ' + String(e.reason)));

  const api = (window as unknown as { child?: ChildApi }).child;
  if (!api) { setStatus('ERROR: bridge missing (preload did not load).'); return; }

  let currentChild: PairedChild | null = null;

  // Live clock display, driven by ticks from the main process.
  api.onTick((d) => {
    if (d.phase === 'reading') {
      el('timer').textContent = `Reading time left: ${mmss(d.remaining)}`;
      el('bonus').textContent = '';
    } else {
      el('timer').textContent = 'Reading quota complete ✓';
      el('bonus').textContent = `Bonus reading earned: +${mmss(d.extra)}`;
    }
  });

  // Quota reached: ask the child to leave or keep reading for bonus time.
  api.onTimeUp(() => {
    el('timeup-modal').style.display = 'flex';
  });

  function showPaired(c: PairedChild): void {
    currentChild = c;
    el('pair-view').style.display = 'none';
    el('paired-view').style.display = 'block';
    el('child-info').textContent = `Child: ${c.name} · Level: ${c.reading_level} · Family code: ${c.family_code}`;
    api!.summary(c.id)
      .then((s) => { el('data-summary').textContent = `Readable data — assignments: ${s.assignments}, books in library: ${s.books}`; })
      .catch((e) => fail('Reading data', e));
    api!.startTimer(c.id).catch((e) => fail('Timer', e));
    setStatus('Paired — reading time is running.');
  }

  function refresh(): void {
    setStatus('Checking pairing status…');
    api!.status()
      .then((st) => {
        if (st.paired && st.child) { showPaired(st.child); }
        else {
          currentChild = null;
          el('pair-view').style.display = 'block';
          el('paired-view').style.display = 'none';
          setStatus('Not paired yet. Enter the family code.');
        }
      })
      .catch((e) => fail('Status', e));
  }

  (el('pair') as HTMLButtonElement).onclick = (): void => {
    const code = val('code').trim();
    if (!/^\d{6}$/.test(code)) { setStatus('Enter a valid 6-digit code.'); return; }
    setStatus('Pairing…');
    api!.pair(code)
      .then((r) => { if (!r.ok) { setStatus('Pairing failed: ' + (r.error ?? 'unknown error')); return; } refresh(); })
      .catch((e) => fail('Pairing', e));
  };

  (el('verify') as HTMLButtonElement).onclick = (): void => {
    if (!currentChild) { setStatus('Not paired.'); return; }
    setStatus('Checking that this child cannot edit parent settings…');
    api!.verifyParentEditBlocked(currentChild.id)
      .then((r) => setStatus(r.blocked
        ? `OK — child CANNOT edit parent settings (parent-only write changed ${r.rowsChanged ?? 0} rows).`
        : `WARNING — a parent-only edit was allowed (changed ${r.rowsChanged} rows).`))
      .catch((e) => fail('Security check', e));
  };

  (el('signout') as HTMLButtonElement).onclick = (): void => {
    api!.signOut().then(() => window.location.reload()).catch((e) => fail('Sign out', e));
  };

  // ----- Leave / Continue dialog -----
  (el('leave-btn') as HTMLButtonElement).onclick = (): void => { void api!.leave(); };
  (el('continue-btn') as HTMLButtonElement).onclick = (): void => {
    el('timeup-modal').style.display = 'none';
    api!.continueReading().catch((e) => fail('Continue', e));
  };

  refresh();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
