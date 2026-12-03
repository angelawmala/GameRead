// Plain renderer script (no imports/exports) so it loads directly via <script>.
interface PairedChild { id: string; name: string; family_code: string; reading_level: string }
interface StatusResult { paired: boolean; child?: PairedChild }
interface TickData { remaining: number; extra: number; phase: string; paused?: boolean; goal?: number }
interface AssignedBook {
  id: string; title: string; author: string; level: string; total_pages: number;
  cover_color: string; cover_accent: string; cover_motif: string;
  current_page: number; assigned_at: string; last_read_at: string | null;
}
interface Wallet {
  balance_minutes: number; today_earned_minutes: number; cap_remaining_minutes: number;
  total_read_minutes: number; total_earned_minutes: number; daily_cap_minutes: number;
  today_read_minutes: number; required_minutes: number;
}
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
  const setStatus = (text: string): void => { const s = document.getElementById('status'); if (s) s.textContent = text; };
  const fail = (where: string, e: unknown): void => setStatus(`${where} failed: ${e instanceof Error ? e.message : String(e)}`);
  const mmss = (total: number): string => {
    const s = Math.max(0, Math.round(total));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const initials = (name: string): string =>
    name.trim().split(/\s+/).slice(0, 2).map((w) => w[0] ?? '').join('').toUpperCase() || '··';

  window.addEventListener('error', (e) => setStatus('Script error: ' + e.message));
  window.addEventListener('unhandledrejection', (e) => setStatus('Unhandled rejection: ' + String(e.reason)));

  const api = (window as unknown as { child?: ChildApi }).child;
  if (!api) { setStatus('ERROR: bridge missing (preload did not load).'); return; }

  let currentChild: PairedChild | null = null;

  // Live clock → header status chip + reader timer. Warn-tone in the last 5 minutes.
  api.onTick((d) => {
    const chip = el('status-chip');
    if (d.phase === 'reading') {
      chip.classList.remove('done');
      chip.classList.toggle('warn', d.remaining <= 300);
      chip.textContent = d.paused ? `Paused · ${mmss(d.remaining)} left` : `${mmss(d.remaining)} left`;
      el('reader-timer').textContent = d.paused ? `⏸ ${mmss(d.remaining)} left` : `⏱ ${mmss(d.remaining)} left`;
    } else {
      chip.classList.remove('warn'); chip.classList.add('done');
      chip.textContent = d.paused ? 'Bonus ready' : `Bonus +${mmss(d.extra)}`;
      el('reader-timer').textContent = d.paused ? `⏸ bonus +${mmss(d.extra)}` : `★ bonus +${mmss(d.extra)}`;
    }
  });

  // Quota reached: ask the child to leave or keep reading for bonus time.
  api.onTimeUp(() => { el('timeup-modal').style.display = 'flex'; });

  // Main finished syncing queued offline sessions → refresh the wallet figures.
  api.onWalletRefresh(() => refreshWallet());

  function showPaired(c: PairedChild): void {
    currentChild = c;
    el('pair-view').style.display = 'none';
    el('paired-view').style.display = 'flex';
    el('welcome-line').textContent = `Welcome back, ${c.name}`;
    el('welcome-sub').textContent = `Level: ${c.reading_level}`;
    el('profile-initials').textContent = initials(c.name);
    el('pop-name').textContent = c.name;
    el('pop-level').textContent = `Level: ${c.reading_level}`;
    api!.startTimer(c.id).catch((e) => fail('Timer', e));
    loadLibrary(c.id);
    refreshWallet();
    setStatus('Paired — reading time is running.');
  }

  // ----- Reading library + full-screen reader -----
  let pages: string[] = [];
  let pageIndex = 0;
  let maxPage = 1;

  // ----- Verified-reading gate -----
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

  // Generated book cover (no copyrighted images): tinted card + accent band + motif.
  const MOTIF: Record<string, string> = { hat: '🎩', notebook: '📓', planet: '🪐', plain: '📖' };
  function coverEl(book: AssignedBook): HTMLElement {
    const c = document.createElement('div'); c.className = 'cover';
    c.style.background = book.cover_color || 'var(--blue-deep)';
    const accent = document.createElement('div'); accent.className = 'cover-accent';
    accent.style.background = book.cover_accent || 'var(--pink)';
    const motif = document.createElement('span'); motif.className = 'cover-motif';
    motif.textContent = MOTIF[book.cover_motif] || '📖';
    const title = document.createElement('span'); title.className = 'cover-title'; title.textContent = book.title;
    c.append(accent, motif, title);
    return c;
  }

  function bookEl(book: AssignedBook, isLatest: boolean): HTMLElement {
    const wrap = document.createElement('div'); wrap.className = 'book';
    const finished = book.total_pages > 0 && book.current_page >= book.total_pages;

    const btn = document.createElement('button'); btn.className = 'cover-btn'; btn.type = 'button';
    btn.setAttribute('aria-label', `Open ${book.title}`);
    const cover = coverEl(book);
    if (isLatest && !finished) {
      const tag = document.createElement('span'); tag.className = 'continue-tag'; tag.textContent = 'Continue ▸';
      cover.append(tag);
    }
    btn.append(cover);
    btn.onclick = (): void => openBook(book);

    const prog = document.createElement('div'); prog.className = 'book-progress';
    const fill = document.createElement('div'); fill.className = 'book-progress-fill';
    const pctRead = book.total_pages > 0 ? Math.min(100, Math.round((book.current_page / book.total_pages) * 100)) : 0;
    fill.style.width = pctRead + '%'; prog.append(fill);

    const meta = document.createElement('div'); meta.className = 'book-meta';
    const t = document.createElement('span'); t.className = 'b-title'; t.textContent = book.title;
    const sub = document.createElement('span'); sub.className = 'b-sub';
    sub.textContent = `${book.author || 'Unknown author'} · ${book.total_pages} pages`;
    meta.append(t, sub);
    if (finished) { const f = document.createElement('span'); f.className = 'finished-tag'; f.textContent = '✓ Finished'; meta.append(f); }

    wrap.append(btn, prog, meta);
    return wrap;
  }

  function loadLibrary(childId: string): void {
    const box = el('library');
    box.innerHTML = '<p class="library-state">Loading your books…</p>';
    api!.assignedBooks(childId)
      .then((r) => {
        box.textContent = '';
        if (r.error) { box.innerHTML = '<p class="library-state">Couldn’t load your books — check your connection and try again.</p>'; return; }
        if (!r.books || r.books.length === 0) { box.innerHTML = '<p class="library-state">No books yet, ask a grown-up.</p>'; return; }
        const latestIdx = r.books.findIndex((b) => b.last_read_at);
        r.books.forEach((book, i) => box.append(bookEl(book, i === latestIdx)));
      })
      .catch(() => { box.innerHTML = '<p class="library-state">Couldn’t load your books — check your connection and try again.</p>'; });
  }

  (el('reader-close') as HTMLButtonElement).onclick = (): void => {
    el('reader').classList.remove('open');
    readerOpen = false;
    reportReading(false);
    api!.endReading()
      .then((r) => {
        if (r.queued) setStatus('Saved offline — your minutes will sync when you reconnect.');
        else if (r.bonus) setStatus(`Nice reading! You earned ${r.bonus} play minute(s).`);
        if (currentChild) loadLibrary(currentChild.id); // refresh progress/recency
        refreshWallet();
      })
      .catch(() => undefined);
  };

  // ----- Three home stat cards (play redemption still deferred — display only) -----
  function refreshWallet(): void {
    if (!currentChild) return;
    api!.getWallet(currentChild.id)
      .then((r) => {
        if (r.error || !r.wallet) return;
        const w = r.wallet;
        const setBar = (id: string, num: number, denom: number): void => {
          (el(id) as HTMLElement).style.width = Math.min(100, Math.round((num / Math.max(1, denom)) * 100)) + '%';
        };
        el('stat-total').textContent = String(w.today_read_minutes);
        setBar('bar-total', w.today_read_minutes, w.required_minutes);
        el('cap-total').textContent = `${w.total_read_minutes} min all-time`;

        el('stat-earned').textContent = String(w.today_earned_minutes);
        setBar('bar-earned', w.today_earned_minutes, w.daily_cap_minutes);
        el('cap-earned').textContent = `of ${w.daily_cap_minutes} min daily cap`;

        el('stat-avail').textContent = String(w.balance_minutes);
        setBar('bar-avail', w.balance_minutes, w.today_earned_minutes);
        el('cap-avail').textContent = `of ${w.today_earned_minutes} earned today`;
      })
      .catch(() => undefined);
  }

  (el('prev-page') as HTMLButtonElement).onclick = (): void => { if (pageIndex > 0) { pageIndex--; renderPage(); } };
  (el('next-page') as HTMLButtonElement).onclick = (): void => {
    if (pageIndex >= pages.length - 1) return;
    const secs = (Date.now() - pageShownAt) / 1000;
    if (secs < MIN_PAGE_SECONDS) {
      skimUntil = Date.now() + SKIM_PENALTY_MS;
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
          el('pair-view').style.display = 'flex';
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

  // ----- Profile popover (stub; avatar/nickname/badges + PIN-gated controls are Step 4) -----
  const profileBtn = el('profile-btn');
  const pop = el('profile-pop');
  profileBtn.onclick = (e): void => { e.stopPropagation(); (pop as HTMLElement).hidden = !(pop as HTMLElement).hidden; };
  document.addEventListener('click', (e) => {
    const target = e.target as Node;
    if (!(pop as HTMLElement).hidden && !pop.contains(target) && target !== profileBtn) (pop as HTMLElement).hidden = true;
  });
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
