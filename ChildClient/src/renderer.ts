// Plain renderer script (no imports/exports) so it loads directly via <script>.
interface PairedChild { id: string; name: string; family_code: string; reading_level: string; avatar_key?: string | null; nickname?: string | null }
interface AvatarPreset { key: string; emoji: string; color: string }
interface BadgePreset { key: string; label: string; emoji: string; hint: string }
interface StatusResult { paired: boolean; child?: PairedChild }
interface TickData { remaining: number; extra: number; phase: string; paused?: boolean; goal?: number }
interface AssignedBook {
  id: string; title: string; author: string; level: string; total_pages: number;
  cover_color: string; cover_accent: string; cover_motif: string;
  current_page: number; char_offset: number; assigned_at: string; last_read_at: string | null;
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
  setProfile(childId: string, avatarKey: string | null, nickname: string | null): Promise<{ ok: boolean; error?: string }>;
  evaluateBadges(childId: string): Promise<{ ok: boolean; newly: string[]; badges: string[]; error?: string }>;
  assignedBooks(childId: string): Promise<{ books: AssignedBook[]; error?: string }>;
  bookContent(bookId: string): Promise<{ text?: string; error?: string }>;
  startReading(childId: string, bookId: string): Promise<{ ok: boolean; error?: string }>;
  readProgress(pagesRead: number, currentPage: number, charOffset: number): Promise<{ ok: boolean }>;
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
  requestExit(): Promise<{ ok: boolean }>;
  toggleFullscreen(): Promise<{ fullscreen: boolean }>;
  getPrefs(childId: string): Promise<{ prefs: DisplayPrefs | null; error?: string }>;
  savePrefs(childId: string, prefs: DisplayPrefs): Promise<{ ok: boolean; error?: string }>;
  listBookmarks(childId: string, bookId: string): Promise<{ offsets: number[]; error?: string }>;
  addBookmark(childId: string, bookId: string, offset: number): Promise<{ ok: boolean; error?: string }>;
  removeBookmark(childId: string, bookId: string, offset: number): Promise<{ ok: boolean; error?: string }>;
}
interface DisplayPrefs { theme: string; layout: string; alignment: string; text_size: number; zoom: number; dyslexia: boolean }

function boot(): void {
  const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
  const val = (id: string): string => (el(id) as HTMLInputElement).value;
  const setStatus = (text: string): void => { const s = document.getElementById('status'); if (s) s.textContent = text; };
  const fail = (where: string, e: unknown): void => { console.error('[GameRead]', where, e); setStatus('Something went wrong. Please try again, or ask a grown-up.'); };
  const mmss = (total: number): string => {
    const s = Math.max(0, Math.round(total));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const initials = (name: string): string =>
    name.trim().split(/\s+/).slice(0, 2).map((w) => w[0] ?? '').join('').toUpperCase() || '··';

  window.addEventListener('error', (e) => console.error('[GameRead]', e.message));
  window.addEventListener('unhandledrejection', (e) => console.error('[GameRead]', e.reason));

  const api = (window as unknown as { child?: ChildApi }).child;
  if (!api) { console.error('[GameRead] preload bridge missing'); setStatus('Something went wrong starting the app. Please close it and open it again.'); return; }

  let currentChild: PairedChild | null = null;
  const AVATARS: AvatarPreset[] = (window as unknown as { GAMEREAD_AVATARS?: AvatarPreset[] }).GAMEREAD_AVATARS || [];
  const avatarFor = (key: string | null | undefined): AvatarPreset | null => AVATARS.find((a) => a.key === key) || null;
  const BADGES: BadgePreset[] = (window as unknown as { GAMEREAD_BADGES?: BadgePreset[] }).GAMEREAD_BADGES || [];
  const badgeFor = (key: string): BadgePreset | null => BADGES.find((b) => b.key === key) || null;
  let celebrateQueue: string[] = [];
  let celebrating = false;

  function renderBadges(keys: string[]): void {
    const box = el('badge-list'); box.textContent = '';
    if (!keys.length) {
      const e = document.createElement('span'); e.className = 'badge-empty'; e.textContent = 'No badges yet — keep reading!';
      box.append(e); return;
    }
    for (const k of keys) {
      const b = badgeFor(k); if (!b) continue;
      const chip = document.createElement('span'); chip.className = 'badge-chip'; chip.title = b.hint;
      const em = document.createElement('span'); em.className = 'be'; em.textContent = b.emoji;
      chip.append(em, document.createTextNode(b.label)); box.append(chip);
    }
  }
  function runCelebrations(): void {
    if (celebrating) return;
    const next = celebrateQueue.shift();
    if (!next) return;
    const b = badgeFor(next);
    if (!b) { runCelebrations(); return; }
    celebrating = true;
    el('celebrate-emoji').textContent = b.emoji;
    el('celebrate-name').textContent = b.label;
    (el('badge-celebrate') as HTMLElement).hidden = false;
    window.setTimeout(() => {
      (el('badge-celebrate') as HTMLElement).hidden = true; celebrating = false; runCelebrations();
    }, 2600);
  }
  function refreshBadges(): void {
    if (!currentChild) return;
    api!.evaluateBadges(currentChild.id)
      .then((r) => {
        if (!r.ok) return;
        renderBadges(r.badges || []);
        if (r.newly && r.newly.length) { celebrateQueue.push(...r.newly); runCelebrations(); }
      })
      .catch(() => undefined);
  }

  // Live clock → header status chip + reader timer. Warn-tone in the last 5 minutes.
  api.onTick((d) => {
    const chip = el('status-chip');
    const rtimer = el('reader-timer');
    if (d.phase === 'reading') {
      chip.classList.remove('done');
      chip.classList.toggle('warn', d.remaining <= 300);
      rtimer.classList.toggle('warn', d.remaining <= 300);
      chip.textContent = d.paused ? `Paused · ${mmss(d.remaining)} left` : `${mmss(d.remaining)} left`;
      rtimer.textContent = d.paused ? `⏸ ${mmss(d.remaining)} left` : `${mmss(d.remaining)} left`;
    } else {
      chip.classList.remove('warn'); chip.classList.add('done'); rtimer.classList.remove('warn');
      chip.textContent = d.paused ? 'Bonus ready' : `Bonus +${mmss(d.extra)}`;
      rtimer.textContent = d.paused ? `bonus +${mmss(d.extra)}` : `★ +${mmss(d.extra)}`;
    }
  });

  api.onTimeUp(() => { el('timeup-modal').style.display = 'flex'; });
  api.onWalletRefresh(() => refreshWallet());

  function showPaired(c: PairedChild): void {
    currentChild = c;
    el('pair-view').style.display = 'none';
    el('paired-view').style.display = 'flex';
    renderProfile();
    api!.startTimer(c.id).catch((e) => fail('Timer', e));
    loadLibrary(c.id);
    refreshWallet();
    refreshBadges();
    api!.getPrefs(c.id)
      .then((r) => {
        if (r.prefs) prefs = {
          theme: r.prefs.theme ?? 'paper', layout: r.prefs.layout ?? 'paginated',
          alignment: r.prefs.alignment ?? 'default', text_size: r.prefs.text_size ?? 3,
          zoom: r.prefs.zoom ?? 100, dyslexia: !!r.prefs.dyslexia,
        };
        applyPrefs(false);
      })
      .catch(() => undefined);
    setStatus('Paired — reading time is running.');
  }

  // ----- Profile: avatar + nickname (the only fields the child may edit) -----
  function buildAvatarGrid(): void {
    const grid = el('avatar-grid'); grid.textContent = '';
    for (const a of AVATARS) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'avatar-opt'; b.dataset.key = a.key;
      b.textContent = a.emoji; b.style.background = a.color; b.title = a.key;
      b.onclick = (): void => saveProfile(a.key, currentChild?.nickname ?? null);
      grid.append(b);
    }
  }
  function renderProfile(): void {
    if (!currentChild) return;
    const av = avatarFor(currentChild.avatar_key);
    const nick = currentChild.nickname || '';
    const display = nick || currentChild.name;
    const glyph = av ? av.emoji : initials(currentChild.name);
    const bg = av ? av.color : 'var(--blue-soft)';
    el('profile-initials').textContent = glyph;
    (el('profile-btn') as HTMLElement).style.background = bg;
    el('pop-avatar').textContent = glyph;
    (el('pop-avatar') as HTMLElement).style.background = bg;
    el('pop-name').textContent = display;
    el('pop-level').textContent = `Level: ${currentChild.reading_level}`;
    el('pop-family-code').textContent = currentChild.family_code;
    el('welcome-line').textContent = `Welcome back, ${display}`;
    el('welcome-sub').textContent = `Level: ${currentChild.reading_level}`;
    (el('nickname-input') as HTMLInputElement).value = nick;
    document.querySelectorAll('.avatar-opt').forEach((b) =>
      b.classList.toggle('active', (b as HTMLElement).dataset.key === (currentChild!.avatar_key || '')));
  }
  function saveProfile(avatarKey: string | null, nickname: string | null): void {
    if (!currentChild) return;
    currentChild.avatar_key = avatarKey;
    currentChild.nickname = nickname && nickname.trim() ? nickname.trim().slice(0, 20) : null;
    renderProfile();
    api!.setProfile(currentChild.id, currentChild.avatar_key, currentChild.nickname).catch((e) => fail('Save profile', e));
  }

  // ----- Verified-reading gate -----
  const IDLE_MS = 60_000;
  const SKIM_PENALTY_MS = 4_000;
  const SPREAD_MIN_SECONDS = 5;   // a spread read faster than this earns no credit
  const SPREAD_MIN_WORDS = 25;    // ignore near-empty spreads (titles, breaks)
  let readerOpen = false;
  let lastActivity = Date.now();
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

  // ----- Two-page reader -----
  let bookText = '';
  let colPages: string[] = [];   // each string fills exactly one page column
  let pageStarts: number[] = []; // char offset in bookText where each page begins
  let currentBookId = '';
  let bookmarks: number[] = [];  // bookmarked char offsets for the open book
  let spreadIndex = 0;           // a spread shows colPages[2i] and colPages[2i+1]
  let maxPageReached = 1;
  let currentBookPages = 0;      // nominal page count of the open book (for progress %)
  let maxOffsetReached = 0;      // furthest char offset reached this session
  let spreadShownAt = Date.now();
  let fastFlipStreak = 0;
  let skimTimer = 0;
  let lastColW = 0, lastColH = 0;        // column size last paginated for
  const MAX_PAGE_CHARS = 9000;           // caps measurement cost (under-fills at worst, never overflows)

  // ----- Display preferences (per child) -----
  const SIZE_PX = [15, 17, 19, 21, 24];  // text_size 1..5 → base font px
  const DEFAULT_PREFS: DisplayPrefs = { theme: 'paper', layout: 'paginated', alignment: 'default', text_size: 3, zoom: 100, dyslexia: false };
  let prefs: DisplayPrefs = { ...DEFAULT_PREFS };
  let prefsSaveTimer = 0;
  const effectiveFontPx = (): number => Math.round((SIZE_PX[prefs.text_size - 1] ?? 19) * prefs.zoom / 100);

  function applyPrefs(relayoutNow: boolean): void {
    const r = el('reader');
    const cozy = r.classList.contains('cozy') ? ' cozy' : '';
    r.className = `reader theme-${prefs.theme}${prefs.dyslexia ? ' dyslexia' : ''}${prefs.layout === 'scrollable' ? ' layout-scroll' : ''}${cozy}${readerOpen ? ' open' : ''}`;
    r.setAttribute('data-align', prefs.alignment);
    r.style.setProperty('--reader-font-size', effectiveFontPx() + 'px');
    document.querySelectorAll('.theme-tile').forEach((b) => b.classList.toggle('active', (b as HTMLElement).dataset.theme === prefs.theme));
    document.querySelectorAll('.opt[data-layout]').forEach((b) => b.classList.toggle('active', (b as HTMLElement).dataset.layout === prefs.layout));
    document.querySelectorAll('.opt[data-align]').forEach((b) => b.classList.toggle('active', (b as HTMLElement).dataset.align === prefs.alignment));
    el('size-val').textContent = `${prefs.text_size} / 5`;
    el('zoom-val').textContent = `${prefs.zoom}%`;
    (el('dyslexia-toggle') as HTMLInputElement).checked = prefs.dyslexia;
    if (relayoutNow && readerOpen) renderForLayout();
  }

  function renderForLayout(): void {
    if (prefs.layout === 'scrollable') {
      el('scroll-col').textContent = bookText;
    } else {
      lastColW = 0; lastColH = 0; // force a re-paginate (font/width may have changed)
      relayout();
    }
  }

  function persistPrefs(): void {
    if (!currentChild) return;
    window.clearTimeout(prefsSaveTimer);
    prefsSaveTimer = window.setTimeout(() => { api!.savePrefs(currentChild!.id, prefs).catch(() => undefined); }, 400);
  }

  const spreadCount = (): number => Math.max(1, Math.ceil(colPages.length / 2));

  // Split text into column-sized pages by measuring against a hidden element the
  // same size as a real page column — so pagination is correct at any font/zoom.
  function paginateToColumns(text: string): string[] {
    const measure = el('page-measure');
    const sample = el('page-left');
    const w = sample.clientWidth, h = sample.clientHeight;
    if (w < 10 || h < 10) { pageStarts = [0]; return [text]; } // not laid out yet; fail safe
    measure.style.width = w + 'px';
    measure.style.height = h + 'px';
    const out: string[] = [];
    const starts: number[] = [];
    let start = 0;
    const n = text.length;
    while (start < n) {
      starts.push(start); // char offset where this page begins (stable bookmark anchor)
      // Cap the search window: a page holds at most MAX_PAGE_CHARS, so we never
      // lay out a huge slice just to measure it.
      let lo = start + 1, hi = Math.min(n, start + MAX_PAGE_CHARS), fit = start + 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        measure.textContent = text.slice(start, mid);
        if (measure.scrollHeight <= measure.clientHeight) { fit = mid; lo = mid + 1; } else { hi = mid - 1; }
      }
      let end = fit;
      if (end < n) {
        const brk = Math.max(text.lastIndexOf(' ', end), text.lastIndexOf('\n', end));
        if (brk > start) end = brk + 1;
      }
      out.push(text.slice(start, end).replace(/\s+$/, ''));
      start = end;
      if (out.length > 8000) break; // safety for pathological input
    }
    measure.textContent = '';
    pageStarts = starts.length ? starts : [0];
    return out.length ? out : ['(This book is empty.)'];
  }

  function relayout(): void {
    if (!readerOpen || !bookText) return;
    const sample = el('page-left');
    const w = sample.clientWidth, h = sample.clientHeight;
    if (w < 10 || h < 10) return;
    if (w === lastColW && h === lastColH) { renderSpread(); return; } // size unchanged → skip re-paginate
    lastColW = w; lastColH = h;
    const firstPageOfSpread = spreadIndex * 2;
    colPages = paginateToColumns(bookText);
    // keep the reader roughly where it was after a reflow
    spreadIndex = Math.min(Math.floor(firstPageOfSpread / 2), spreadCount() - 1);
    renderSpread();
  }

  function renderSpread(): void {
    const li = spreadIndex * 2;
    el('page-left').textContent = colPages[li] ?? '';
    el('page-right').textContent = colPages[li + 1] ?? '';
    const first = li + 1;
    const last = Math.min(colPages.length, li + 2);
    el('page-indicator').textContent = `Pages ${first}–${last} of ${colPages.length}`;
    spreadShownAt = Date.now();
    maxPageReached = Math.max(maxPageReached, last);
    reportProgress();
    const atStart = spreadIndex === 0;
    const atEnd = spreadIndex >= spreadCount() - 1;
    (el('prev-page') as HTMLButtonElement).disabled = atStart;
    (el('arrow-left') as HTMLButtonElement).disabled = atStart;
    (el('next-page') as HTMLButtonElement).disabled = atEnd;
    (el('arrow-right') as HTMLButtonElement).disabled = atEnd;
    updateBookmarkActive();
  }

  function showSkimHint(): void {
    const hint = el('skim-hint'); (hint as HTMLElement).hidden = false;
    window.clearTimeout(skimTimer);
    skimTimer = window.setTimeout(() => { (hint as HTMLElement).hidden = true; }, 4000);
  }

  // Forward turn: anti reward-farming. A spread with real text read in under 5s
  // earns no credit and builds a streak; two in a row triggers the gentle hint.
  function goNext(): void {
    if (spreadIndex >= spreadCount() - 1) return;
    const li = spreadIndex * 2;
    const words = `${colPages[li] ?? ''} ${colPages[li + 1] ?? ''}`.trim().split(/\s+/).filter(Boolean).length;
    if (words >= SPREAD_MIN_WORDS) {
      const secs = (Date.now() - spreadShownAt) / 1000;
      if (secs < SPREAD_MIN_SECONDS) {
        skimUntil = Date.now() + SKIM_PENALTY_MS; // withhold credit briefly
        fastFlipStreak += 1;
        if (fastFlipStreak >= 2) showSkimHint();
      } else {
        fastFlipStreak = 0;
      }
    }
    spreadIndex += 1;
    renderSpread();
  }
  function goPrev(): void { if (spreadIndex > 0) { spreadIndex -= 1; renderSpread(); } } // backward never penalised

  function openBook(book: AssignedBook): void {
    setStatus(`Opening “${book.title}”…`);
    api!.bookContent(book.id)
      .then((r) => {
        if (r.error || !r.text) { console.error('[GameRead] open book:', r.error); setStatus('Sorry, this book could not be opened. Try another one, or ask a grown-up.'); return; }
        bookText = r.text.replace(/\r\n/g, '\n');
        currentBookId = book.id; bookmarks = [];
        el('reader-title').textContent = book.title;
        (el('skim-hint') as HTMLElement).hidden = true;
        el('reader').classList.add('open');
        readerOpen = true; fastFlipStreak = 0; maxPageReached = 1;
        currentBookPages = book.total_pages || 0;
        const resumeAt = Math.max(0, book.char_offset || 0); // last saved reading position
        maxOffsetReached = resumeAt;
        markActivity(); reportReading(true);
        if (prefs.layout === 'scrollable') {
          el('scroll-col').textContent = bookText;
          requestAnimationFrame(() => { if (resumeAt > 0) jumpToOffset(resumeAt); else el('scroll-view').scrollTop = 0; reportProgress(); });
        } else {
          // Columns need a layout pass before we can measure them — wait until the
          // page column actually has a size (retry a few frames), then paginate.
          const layoutWhenReady = (attempt = 0): void => {
            const sample = el('page-left');
            if ((sample.clientHeight < 10 || sample.clientWidth < 10) && attempt < 20) {
              requestAnimationFrame(() => layoutWhenReady(attempt + 1));
              return;
            }
            lastColW = sample.clientWidth; lastColH = sample.clientHeight;
            colPages = paginateToColumns(bookText);
            if (resumeAt > 0) jumpToOffset(resumeAt); else { spreadIndex = 0; renderSpread(); }
          };
          requestAnimationFrame(() => layoutWhenReady());
        }
        api!.startReading(currentChild!.id, book.id).catch((e) => fail('Start reading', e));
        void reloadBookmarks();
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

  // Featured book — big split card: landscape cover + white panel with a coral Continue button.
  function heroEl(book: AssignedBook): HTMLElement {
    const hero = document.createElement('div'); hero.className = 'hero';
    const cover = document.createElement('button'); cover.className = 'hero-cover'; cover.type = 'button';
    cover.style.background = book.cover_color || 'var(--blue-deep)';
    cover.setAttribute('aria-label', `Open ${book.title}`);
    const accent = document.createElement('div'); accent.className = 'cover-accent'; accent.style.background = book.cover_accent || 'var(--pink)';
    const motif = document.createElement('span'); motif.className = 'cover-motif'; motif.textContent = MOTIF[book.cover_motif] || '📖';
    cover.append(accent, motif);
    cover.onclick = (): void => openBook(book);
    const panel = document.createElement('div'); panel.className = 'hero-panel';
    const t = document.createElement('div'); t.className = 'hero-title'; t.textContent = book.title;
    const sub = document.createElement('div'); sub.className = 'hero-sub';
    sub.textContent = `${book.author || 'Unknown author'} · ${book.total_pages} pages`;
    const cont = document.createElement('button'); cont.className = 'hero-continue'; cont.type = 'button'; cont.textContent = 'Continue Reading ▸';
    cont.onclick = (): void => openBook(book);
    panel.append(t, sub, cont);
    hero.append(cover, panel);
    return hero;
  }

  // Tinted placeholder tiles keep the shelf vibrant when few books are assigned.
  const EMPTY_TINTS = ['var(--blue-soft)', 'var(--pink-soft)', 'var(--mint-soft)', 'var(--coral-soft)'];
  function emptyTileEl(i: number): HTMLElement {
    const d = document.createElement('div'); d.className = 'tile-empty';
    d.style.background = EMPTY_TINTS[i % EMPTY_TINTS.length]; d.textContent = '＋'; d.setAttribute('aria-hidden', 'true');
    return d;
  }

  let libState: { books: AssignedBook[]; featuredIdx: number } | null = null;

  function clearLibGrid(box: HTMLElement): void {
    box.classList.remove('lib-grid'); box.style.gridTemplateColumns = ''; box.style.gridTemplateRows = '';
  }

  // Shelf = the hero (book being read) spanning a 2x2 block — twice a tile's height —
  // with six tiles (2 rows x 3 cols) beside it, in a fixed 5-col x 2-row grid that
  // stretches via 1fr to fit the window at any size.
  function layoutLibrary(): void {
    const box = el('library');
    if (!libState) return;
    const { books, featuredIdx } = libState;
    box.textContent = '';
    box.classList.add('lib-grid');
    if (featuredIdx >= 0) box.append(heroEl(books[featuredIdx]));
    const rest = books.filter((_, i) => i !== featuredIdx);
    rest.forEach((b) => box.append(bookEl(b, false)));
    const slots = featuredIdx >= 0 ? 6 : 10;
    for (let k = rest.length; k < slots; k++) box.append(emptyTileEl(k));
  }

  function loadLibrary(childId: string): void {
    const box = el('library');
    clearLibGrid(box);
    box.innerHTML = '<p class="library-state">Loading your books…</p>';
    api!.assignedBooks(childId)
      .then((r) => {
        if (r.error) { libState = null; clearLibGrid(box); box.innerHTML = '<p class="library-state">Couldn’t load your books — check your connection and try again.</p>'; return; }
        if (!r.books || r.books.length === 0) { libState = null; clearLibGrid(box); box.innerHTML = '<p class="library-state">No books yet, ask a grown-up.</p>'; return; }
        const books = r.books;
        const latestIdx = books.findIndex((b) => b.last_read_at);
        const latest = latestIdx >= 0 ? books[latestIdx] : null;
        const featuredIdx = latest && !(latest.total_pages > 0 && latest.current_page >= latest.total_pages) ? latestIdx : -1;
        libState = { books, featuredIdx };
        layoutLibrary();
      })
      .catch(() => { libState = null; clearLibGrid(box); box.innerHTML = '<p class="library-state">Couldn’t load your books — check your connection and try again.</p>'; });
  }

  function closeReader(): void {
    el('reader').classList.remove('open');
    readerOpen = false;
    reportReading(false);
    api!.endReading()
      .then((r) => {
        if (r.queued) setStatus('Saved offline — your minutes will sync when you reconnect.');
        else if (r.bonus) setStatus(`Nice reading! You earned ${r.bonus} play minute(s).`);
        if (currentChild) loadLibrary(currentChild.id);
        refreshWallet();
        refreshBadges();
      })
      .catch(() => undefined);
  }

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

  // ----- Bookmarks -----
  function pageForOffset(o: number): number {
    let p = 0;
    for (let i = 0; i < pageStarts.length; i++) { if (pageStarts[i] <= o) p = i; else break; }
    return p;
  }
  function visibleRange(): [number, number] {
    if (prefs.layout === 'scrollable') {
      const sv = el('scroll-view');
      const denom = Math.max(1, sv.scrollHeight - sv.clientHeight);
      const top = Math.round((sv.scrollTop / denom) * bookText.length);
      const span = Math.round((sv.clientHeight / Math.max(1, sv.scrollHeight)) * bookText.length);
      return [top, top + Math.max(1, span)];
    }
    const li = spreadIndex * 2;
    return [pageStarts[li] ?? 0, pageStarts[li + 2] ?? bookText.length];
  }
  function jumpToOffset(o: number): void {
    if (prefs.layout === 'scrollable') {
      const sv = el('scroll-view');
      sv.scrollTop = (o / Math.max(1, bookText.length)) * Math.max(0, sv.scrollHeight - sv.clientHeight);
    } else {
      spreadIndex = Math.min(Math.floor(pageForOffset(o) / 2), spreadCount() - 1);
      renderSpread();
    }
  }
  function updateBookmarkActive(): void {
    const [s, e] = visibleRange();
    el('btn-bookmark').classList.toggle('active', bookmarks.some((o) => o >= s && o < e));
  }
  // Report reading position by stable text offset (resume) + a page number derived
  // from the offset as a fraction of the book's nominal page count (parent progress).
  function reportProgress(): void {
    if (!readerOpen) return;
    const off = visibleRange()[0];
    maxOffsetReached = Math.max(maxOffsetReached, off);
    const len = Math.max(1, bookText.length);
    const page = currentBookPages > 0 ? Math.max(1, Math.round((off / len) * currentBookPages)) : (spreadIndex * 2 + 1);
    api!.readProgress(page, page, off).catch(() => undefined);
  }
  function updateBookmarkUI(): void {
    updateBookmarkActive();
    if (!(el('bookmark-list') as HTMLElement).hidden) renderBookmarkList();
  }
  function reloadBookmarks(): Promise<void> {
    if (!currentChild || !currentBookId) return Promise.resolve();
    return api!.listBookmarks(currentChild.id, currentBookId)
      .then((r) => { bookmarks = r.offsets || []; updateBookmarkUI(); }).catch(() => undefined);
  }
  function toggleBookmark(): void {
    if (!currentChild || !currentBookId) return;
    const [s, e] = visibleRange();
    const here = bookmarks.filter((o) => o >= s && o < e);
    if (here.length) {
      Promise.all(here.map((o) => api!.removeBookmark(currentChild!.id, currentBookId, o))).then(reloadBookmarks).catch(() => undefined);
    } else {
      api!.addBookmark(currentChild.id, currentBookId, s).then(reloadBookmarks).catch(() => undefined);
    }
  }
  function renderBookmarkList(): void {
    const box = el('bookmark-list'); box.textContent = '';
    const [s, e] = visibleRange();
    const bookmarkedHere = bookmarks.some((o) => o >= s && o < e);
    const toggleRow = document.createElement('button');
    toggleRow.className = 'bm-jump'; toggleRow.style.fontWeight = '700';
    toggleRow.textContent = bookmarkedHere ? '✓ Remove bookmark here' : '➕ Bookmark this spot';
    toggleRow.onclick = (): void => toggleBookmark();
    box.append(toggleRow);
    if (!bookmarks.length) {
      const em = document.createElement('div'); em.className = 'bm-empty'; em.textContent = 'No bookmarks yet.';
      box.append(em); return;
    }
    bookmarks.forEach((o) => {
      const row = document.createElement('div'); row.className = 'bm-item';
      const jump = document.createElement('button'); jump.className = 'bm-jump'; jump.type = 'button';
      const p = pageForOffset(o);
      const snippet = (colPages[p] ?? bookText.slice(o, o + 40)).trim().replace(/\s+/g, ' ').slice(0, 30);
      jump.textContent = `p.${p + 1} · ${snippet}…`;
      jump.onclick = (): void => { jumpToOffset(o); (el('bookmark-list') as HTMLElement).hidden = true; };
      const del = document.createElement('button'); del.className = 'bm-del'; del.textContent = '✕'; del.title = 'Remove bookmark';
      del.onclick = (): void => { if (currentChild) void api!.removeBookmark(currentChild.id, currentBookId, o).then(reloadBookmarks); };
      row.append(jump, del); box.append(row);
    });
  }

  // ----- Reader controls -----
  (el('reader-close') as HTMLButtonElement).onclick = closeReader;
  (el('prev-page') as HTMLButtonElement).onclick = goPrev;
  (el('next-page') as HTMLButtonElement).onclick = goNext;
  (el('arrow-left') as HTMLButtonElement).onclick = goPrev;
  (el('arrow-right') as HTMLButtonElement).onclick = goNext;
  (el('btn-fullscreen') as HTMLButtonElement).onclick = (): void => { void api!.toggleFullscreen(); }; // the OS resize event re-lays out
  (el('btn-reader-size') as HTMLButtonElement).onclick = (): void => { el('reader').classList.toggle('cozy'); relayout(); };
  (el('btn-bookmark') as HTMLButtonElement).onclick = (e): void => {
    e.stopPropagation();
    const box = el('bookmark-list') as HTMLElement;
    box.hidden = !box.hidden;
    if (!box.hidden) renderBookmarkList();
  };

  // ----- Display settings panel -----
  (el('btn-display') as HTMLButtonElement).onclick = (): void => {
    const p = el('display-panel') as HTMLElement; p.hidden = !p.hidden;
  };
  (el('dp-close') as HTMLButtonElement).onclick = (): void => { (el('display-panel') as HTMLElement).hidden = true; };
  document.querySelectorAll('.theme-tile').forEach((b) => {
    (b as HTMLButtonElement).onclick = (): void => { prefs.theme = (b as HTMLElement).dataset.theme || 'paper'; applyPrefs(false); persistPrefs(); };
  });
  document.querySelectorAll('.opt[data-layout]').forEach((b) => {
    (b as HTMLButtonElement).onclick = (): void => { prefs.layout = (b as HTMLElement).dataset.layout || 'paginated'; applyPrefs(true); persistPrefs(); };
  });
  document.querySelectorAll('.opt[data-align]').forEach((b) => {
    (b as HTMLButtonElement).onclick = (): void => { prefs.alignment = (b as HTMLElement).dataset.align || 'default'; applyPrefs(true); persistPrefs(); };
  });
  (el('size-up') as HTMLButtonElement).onclick = (): void => { prefs.text_size = Math.min(5, prefs.text_size + 1); applyPrefs(true); persistPrefs(); };
  (el('size-down') as HTMLButtonElement).onclick = (): void => { prefs.text_size = Math.max(1, prefs.text_size - 1); applyPrefs(true); persistPrefs(); };
  (el('zoom-up') as HTMLButtonElement).onclick = (): void => { prefs.zoom = Math.min(150, prefs.zoom + 10); applyPrefs(true); persistPrefs(); };
  (el('zoom-down') as HTMLButtonElement).onclick = (): void => { prefs.zoom = Math.max(75, prefs.zoom - 10); applyPrefs(true); persistPrefs(); };
  (el('zoom-reset') as HTMLButtonElement).onclick = (): void => { prefs.zoom = 100; applyPrefs(true); persistPrefs(); };
  (el('dyslexia-toggle') as HTMLInputElement).onchange = (e): void => { prefs.dyslexia = (e.target as HTMLInputElement).checked; applyPrefs(true); persistPrefs(); };

  window.addEventListener('keydown', (e) => {
    if (!readerOpen) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); goNext(); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); goPrev(); }
  });
  let resizeTimer = 0;
  window.addEventListener('resize', () => { window.clearTimeout(resizeTimer); resizeTimer = window.setTimeout(relayout, 150); });
  let scrollReportTimer = 0;
  el('scroll-view').addEventListener('scroll', () => {
    updateBookmarkActive();
    window.clearTimeout(scrollReportTimer);
    scrollReportTimer = window.setTimeout(reportProgress, 300);
  }, { passive: true });
  document.addEventListener('click', (e) => {
    const box = el('bookmark-list') as HTMLElement;
    if (!box.hidden && !box.contains(e.target as Node) && !el('btn-bookmark').contains(e.target as Node)) box.hidden = true;
  });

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
      .then((r) => { if (!r.ok) { console.error('[GameRead] pairing:', r.error); setStatus("That code didn't work. Check it with your grown-up and try again."); return; } refresh(); })
      .catch((e) => fail('Pairing', e));
  };

  // Custom frameless-window exit (both the pair screen and home). The main
  // process applies the gate: PIN during the quota, Leave/Continue in overtime.
  document.querySelectorAll('.app-exit').forEach((b) => {
    (b as HTMLButtonElement).onclick = (): void => { void api!.requestExit(); };
  });

  // ----- Profile popover (avatar, nickname, badges, pairing) -----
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
  buildAvatarGrid();
  (el('nickname-save') as HTMLButtonElement).onclick = (): void => {
    saveProfile(currentChild?.avatar_key ?? null, (el('nickname-input') as HTMLInputElement).value);
  };
  (el('badge-celebrate') as HTMLElement).onclick = (): void => {
    (el('badge-celebrate') as HTMLElement).hidden = true; celebrating = false; runCelebrations();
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
