// Plain renderer script (no imports/exports) so it loads directly via <script>.
interface PairedChild { id: string; name: string; family_code: string; reading_level: string }
interface StatusResult { paired: boolean; child?: PairedChild }
interface TickData { remaining: number; extra: number; phase: string; paused?: boolean; goal?: number }
interface AssignedBook { id: string; title: string; author: string; level: string; total_pages: number }
interface Wallet { balance_minutes: number; today_earned_minutes: number; cap_remaining_minutes: number; total_read_minutes: number; total_earned_minutes: number; daily_cap_minutes: number }
interface ChildApi {
  pair(code: string): Promise<{ ok: boolean; error?: string }>;
  status(): Promise<StatusResult>;
  summary(childId: string): Promise<{ assignments: number; books: number }>;
  assignedBooks(childId: string): Promise<{ books: AssignedBook[]; error?: string }>;
  bookContent(bookId: string): Promise<{ text?: string; error?: string }>;
  startReading(childId: string, bookId: string): Promise<{ ok: boolean; error?: string }>;
  readProgress(pagesRead: number, currentPage: number): Promise<{ ok: boolean }>;
  endReading(): Promise<{ ok: boolean; bonus?: number; queued?: boolean; error?: string }>;
  getWallet(childId: string): Promise<{ wallet: Wallet | null; error?: string }>;
  startPlay(childId: string, minutes: number): Promise<{ ok: boolean; error?: string }>;
  endPlay(childId: string): Promise<{ ok: boolean; error?: string }>;
  onWalletRefresh(cb: () => void): void;
  verifyParentEditBlocked(childId: string): Promise<{ blocked: boolean; rowsChanged?: number; reason?: string }>;
  signOut(): Promise<{ ok: boolean }>;
  startTimer(childId: string): Promise<{ ok: boolean; requiredMinutes?: number }>;
  continueReading(): Promise<{ ok: boolean }>;
  leave(): Promise<{ ok: boolean }>;
  setReadingActive(active: boolean): Promise<{ ok: boolean }>;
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
      el('timer').textContent = d.paused
        ? `Paused — open a book to read (time left: ${mmss(d.remaining)})`
        : `Reading time left: ${mmss(d.remaining)}`;
      el('reader-timer').textContent = d.paused ? `⏸ ${mmss(d.remaining)} left` : `⏱ ${mmss(d.remaining)} left`;
    } else {
      el('timer').textContent = d.paused ? 'Quota complete ✓ — open a book for bonus time' : 'Reading quota complete ✓';
      el('reader-timer').textContent = d.paused ? `⏸ bonus +${mmss(d.extra)}` : `★ bonus +${mmss(d.extra)}`;
    }
  });

  // Quota reached: ask the child to leave or keep reading for bonus time.
  api.onTimeUp(() => {
    el('timeup-modal').style.display = 'flex';
  });

  // Main finished syncing queued offline sessions → refresh the wallet figures.
  api.onWalletRefresh(() => refreshWallet());

  function showPaired(c: PairedChild): void {
    currentChild = c;
    el('pair-view').style.display = 'none';
    el('paired-view').style.display = 'block';
    el('child-info').textContent = `Child: ${c.name} · Level: ${c.reading_level} · Family code: ${c.family_code}`;
    api!.summary(c.id)
      .then((s) => { el('data-summary').textContent = `Readable data — assignments: ${s.assignments}, books in library: ${s.books}`; })
      .catch((e) => fail('Reading data', e));
    api!.startTimer(c.id).catch((e) => fail('Timer', e));
    loadLibrary(c.id);
    refreshWallet();
    setStatus('Paired — reading time is running.');
  }

  // ----- Reading library + full-screen reader (Step 5) -----
  let pages: string[] = [];
  let pageIndex = 0;
  let maxPage = 1;

  // ----- Verified-reading gate (Step 6) -----
  // We report to the main process whether the child is genuinely reading: a book
  // is open, they have been active within the last minute, and they are not
  // skimming (flipping pages faster than a person could read). The main process
  // additionally requires the window to be focused before it credits the time.
  const IDLE_MS = 60_000;
  const MIN_PAGE_SECONDS = 3;
  const SKIM_PENALTY_MS = 4_000;
  let readerOpen = false;
  let lastActivity = Date.now();
  let pageShownAt = Date.now();
  let skimUntil = 0;
  let reportedActive = false;

  function reportReading(active: boolean): void {
    if (active === reportedActive) return;
    reportedActive = active;
    api!.setReadingActive(active).catch(() => undefined);
  }
  const markActivity = (): void => { lastActivity = Date.now(); };
  for (const ev of ['mousemove', 'keydown', 'click', 'scroll', 'wheel']) {
    window.addEventListener(ev, markActivity, { passive: true });
  }
  window.setInterval(() => {
    const idle = Date.now() - lastActivity > IDLE_MS;
    const skimming = Date.now() < skimUntil;
    reportReading(readerOpen && !idle && !skimming);
  }, 1000);

  // Split book text into reader pages. DESIGN CHOICE (yours to tune): this
  // breaks on whole words at ~1400 characters so no word is ever cut in half.
  // You could instead paginate by paragraph, by the book's own page markers,
  // or size pages to the window — change here without touching anything else.
  function paginate(text: string, perPage: number): string[] {
    const words = text.replace(/\r\n/g, '\n').split(/(\s+)/);
    const out: string[] = [];
    let cur = '';
    for (const token of words) {
      if (cur.length + token.length > perPage && cur.trim().length > 0) { out.push(cur.trimEnd()); cur = ''; }
      cur += token;
    }
    if (cur.trim().length > 0) out.push(cur.trimEnd());
    return out.length ? out : ['(This book is empty.)'];
  }

  function renderPage(): void {
    el('page-text').textContent = pages[pageIndex] ?? '';
    el('page-indicator').textContent = `Page ${pageIndex + 1} of ${pages.length}`;
    el('page-text').scrollTop = 0;
    pageShownAt = Date.now();
    maxPage = Math.max(maxPage, pageIndex + 1);
    api!.readProgress(maxPage, pageIndex + 1).catch(() => undefined);
    (el('prev-page') as HTMLButtonElement).disabled = pageIndex === 0;
    (el('next-page') as HTMLButtonElement).disabled = pageIndex >= pages.length - 1;
  }

  function openBook(book: AssignedBook): void {
    setStatus(`Opening “${book.title}”…`);
    api!.bookContent(book.id)
      .then((r) => {
        if (r.error || !r.text) { setStatus('Could not open book: ' + (r.error ?? 'no content')); return; }
        pages = paginate(r.text, 1400);
        pageIndex = 0;
        maxPage = 1;
        el('reader-title').textContent = book.title;
        el('pace-hint').textContent = '';
        el('reader').classList.add('open');
        readerOpen = true;
        markActivity();
        reportReading(true);
        api!.startReading(currentChild!.id, book.id)
          .then(() => renderPage())
          .catch((e) => fail('Start reading', e));
        setStatus(`Reading “${book.title}”.`);
      })
      .catch((e) => fail('Open book', e));
  }

  function loadLibrary(childId: string): void {
    const box = el('library');
    api!.assignedBooks(childId)
      .then((r) => {
        box.textContent = '';
        if (r.error) { box.textContent = 'Could not load books: ' + r.error; return; }
        if (r.books.length === 0) { box.textContent = 'No books assigned yet. Ask a parent to assign one.'; return; }
        for (const book of r.books) {
          const btn = document.createElement('button');
          btn.className = 'book-btn';
          btn.type = 'button';
          const t = document.createElement('span'); t.className = 'b-title'; t.textContent = book.title;
          const m = document.createElement('span'); m.className = 'b-meta';
          m.textContent = `${book.author || 'Unknown author'} · Level ${book.level}`;
          btn.append(t, m);
          btn.onclick = (): void => openBook(book);
          box.append(btn);
        }
      })
      .catch((e) => fail('Library', e));
  }

  (el('reader-close') as HTMLButtonElement).onclick = (): void => {
    el('reader').classList.remove('open');
    readerOpen = false;
    reportReading(false);
    api!.endReading()
      .then((r) => {
        if (r.queued) setStatus('Saved offline — your minutes will sync when you reconnect.');
        else if (r.bonus) setStatus(`Nice reading! You earned ${r.bonus} play minute(s).`);
        refreshWallet();
      })
      .catch(() => undefined);
  };

  // ----- Earned play time (read-only this iteration; redemption is deferred) -----
  function refreshWallet(): void {
    if (!currentChild) return;
    api!.getWallet(currentChild.id)
      .then((r) => {
        if (r.error || !r.wallet) return;
        const w = r.wallet;
        const cap = Math.max(1, w.daily_cap_minutes);
        const pct = (n: number): string => Math.min(100, Math.round((n / cap) * 100)) + '%';
        (el('earned-bar') as HTMLElement).style.width = pct(w.today_earned_minutes);
        el('earned-label').textContent = `${w.today_earned_minutes} / ${w.daily_cap_minutes} min`;
        (el('avail-bar') as HTMLElement).style.width = pct(w.balance_minutes);
        el('avail-label').textContent = `${w.balance_minutes} min`;
        el('total-read').textContent = String(w.total_read_minutes);
      })
      .catch(() => undefined);
  }
  (el('prev-page') as HTMLButtonElement).onclick = (): void => { if (pageIndex > 0) { pageIndex--; renderPage(); } };
  (el('next-page') as HTMLButtonElement).onclick = (): void => {
    if (pageIndex >= pages.length - 1) return;
    const secs = (Date.now() - pageShownAt) / 1000;
    if (secs < MIN_PAGE_SECONDS) {
      skimUntil = Date.now() + SKIM_PENALTY_MS; // too fast → stop crediting briefly
      el('pace-hint').textContent = 'Slow down — read the page before turning.';
    } else {
      el('pace-hint').textContent = '';
    }
    pageIndex++;
    renderPage();
  };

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
