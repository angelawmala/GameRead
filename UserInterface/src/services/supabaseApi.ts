import type { GameReadApi } from './api';
import { supabase } from './supabaseClient';
import type { Database } from '@/types/supabase';
import { ingest, generateCover } from '@/lib/ingest';
import type {
  Alert, Assignment, Book, BookProgress, Child, DeviceApp, LedgerEntry,
  LiveState, Preferences, Profile, ReadingSession, Rule, RewardSettings, ScheduleBlock,
  Stats, Wallet,
} from '@/types/db';

/**
 * Supabase implementation of GameReadApi. The UI never changes — services/index.ts
 * picks this when VITE_SUPABASE_URL/KEY are set, otherwise it uses the mock.
 *
 * Design notes / intentional differences from the mock:
 *  - All reward/session/wallet mutations go through SECURITY DEFINER RPCs (NFR-05), so a
 *    tampered client cannot write its own "earned" ledger rows.
 *  - `live_state` is stored flat in Postgres; toLiveState() reshapes it into the nested type.
 *  - signIn uses the email address (Supabase auths by email); username-only login would need
 *    a public lookup RPC and is intentionally not exposed.
 *  - signInWithProvider starts an OAuth redirect; the Profile resolves after the redirect.
 *  - subscribe() relies on Realtime being enabled for the public tables.
 */

type Tables = Database['public']['Tables'];
type LiveRow = Tables['live_state']['Row'];

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

function toLiveState(r: LiveRow): LiveState {
  return {
    child_id: r.child_id,
    status: r.status as LiveState['status'],
    session_id: r.session_id,
    paused: r.paused,
    lockdown: {
      active: r.lockdown_active,
      variant: r.lockdown_variant as LiveState['lockdown']['variant'],
      app_name: r.lockdown_app_name,
    },
    updated_at: r.updated_at,
  };
}

async function requireUid(): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('You are not signed in.');
  return user.id;
}

async function fetchProfile(id: string): Promise<Profile> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', id).single();
  fail(error);
  return data as Profile;
}

const DEFAULT_PREFS: Preferences = {
  font_scale: 'md', reader_theme: 'light', notify_alerts: true,
  notify_weekly_report: true, report_frequency: 'weekly',
};

export const supabaseApi: GameReadApi = {
  auth: {
    async signUp({ email, username, password, role }) {
      const { data, error } = await supabase.auth.signUp({
        email, password,
        options: { data: { username, role, display_name: username } },
      });
      fail(error);
      const user = data.user;
      if (!user) throw new Error('Sign-up failed. Please try again.');
      // No session means "Confirm email" is enabled: the user can't enter the app until they
      // confirm, so say that instead of silently bouncing off the protected route.
      if (!data.session) {
        throw new Error('Account created — check your email to confirm it, then sign in.');
      }
      return fetchProfile(user.id);
    },
    async signIn({ identifier, password }) {
      // Accept either a username or an email. Supabase auths by email, so resolve a
      // username to its email first via the email_for_identifier RPC.
      let email = identifier;
      if (!identifier.includes('@')) {
        const lookup = await supabase.rpc('email_for_identifier', { p_identifier: identifier });
        fail(lookup.error);
        if (!lookup.data) throw new Error('No account found with that username.');
        email = lookup.data as string;
      }
      const res = await supabase.auth.signInWithPassword({ email, password });
      if (res.error) {
        throw new Error('This account uses Google sign-in — tap "Continue with Google".');
      }
      return fetchProfile(res.data.user!.id);
    },
    async signInWithProvider(provider) {
      if (provider === 'other') throw new Error('Unsupported sign-in provider.');
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: window.location.origin },
      });
      fail(error);
      // signInWithOAuth redirects the whole page to the provider, so there is no session
      // to read here. Block so no premature success/navigate runs; the returning session is
      // handled by useAuthSync()'s onAuthStateChange listener (src/hooks/useAuthSync.ts).
      return new Promise<never>(() => {});
    },
    async joinWithFamilyCode(code) {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        const { error } = await supabase.auth.signInAnonymously();
        fail(error);
      }
      const { data, error } = await supabase.rpc('pair_device', { p_code: code });
      fail(error);
      return data as unknown as Profile;
    },
    async signOut() {
      fail((await supabase.auth.signOut()).error);
    },
    async getCurrentUser() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return null;
      const { data } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
      return (data as Profile | null) ?? null;
    },
  },

  children: {
    async list() {
      const { data, error } = await supabase.from('children').select('*');
      fail(error);
      return (data ?? []) as Child[];
    },
    async get(id) {
      const { data, error } = await supabase.from('children').select('*').eq('id', id).single();
      fail(error);
      return data as Child;
    },
    async add(input) {
      const parent_id = await requireUid();
      const { data, error } = await supabase.from('children')
        .insert({ ...input, parent_id }).select().single();
      fail(error);
      return data as Child;
    },
    async update(id, patch) {
      const { data, error } = await supabase.from('children').update(patch).eq('id', id).select().single();
      fail(error);
      return data as Child;
    },
    async resetProfile(id) {
      fail((await supabase.rpc('set_child_profile', { p_child: id, p_avatar_key: null, p_nickname: null })).error);
    },
    async remove(id) {
      fail((await supabase.from('children').delete().eq('id', id)).error);
    },
  },

  books: {
    async list() {
      const { data, error } = await supabase.from('books').select('*');
      fail(error);
      return (data ?? []) as Book[];
    },
    async add({ title, author, level }, file) {
      const parentId = await requireUid();
      const { text, totalPages, format } = await ingest(file);
      const id = crypto.randomUUID();
      const ext = (file.name.split('.').pop() ?? 'bin').toLowerCase();
      const originalPath = `${parentId}/${id}/original.${ext}`;
      const contentPath = `${parentId}/${id}/content.txt`;

      fail((await supabase.storage.from('book-files').upload(originalPath, file)).error);
      const contentBlob = new Blob([text], { type: 'text/plain' });
      fail((await supabase.storage.from('book-files').upload(contentPath, contentBlob)).error);

      const cover = generateCover(title);
      const { data, error } = await supabase.from('books').insert({
        id, title, author, level, total_pages: totalPages,
        added_by_parent_id: parentId, source_format: format,
        original_path: originalPath, content_path: contentPath, original_filename: file.name,
        cover_color: cover.color, cover_accent: cover.accent, cover_motif: cover.motif,
      }).select().single();
      fail(error);
      return data as Book;
    },
    async remove(bookId) {
      const { data: book } = await supabase.from('books')
        .select('original_path, content_path').eq('id', bookId).maybeSingle();
      const paths = [book?.original_path, book?.content_path].filter((p): p is string => !!p);
      if (paths.length) await supabase.storage.from('book-files').remove(paths);
      fail((await supabase.from('books').delete().eq('id', bookId)).error);
    },
    async getContent(bookId) {
      const { data: book, error } = await supabase.from('books')
        .select('content_path').eq('id', bookId).single();
      fail(error);
      if (!book?.content_path) throw new Error('This book has no readable content.');
      const dl = await supabase.storage.from('book-files').download(book.content_path);
      fail(dl.error);
      return (await dl.data!.text());
    },
    async listCurrentReads(childId) {
      const { data, error } = await supabase.from('current_reads')
        .select('books(*)').eq('child_id', childId);
      fail(error);
      return ((data ?? []) as { books: Book }[]).map((r) => r.books);
    },
    async addCurrentRead(childId, bookId) {
      fail((await supabase.from('current_reads')
        .upsert({ child_id: childId, book_id: bookId }, { onConflict: 'child_id,book_id' })).error);
    },
    async removeCurrentRead(childId, bookId) {
      fail((await supabase.from('current_reads').delete()
        .eq('child_id', childId).eq('book_id', bookId)).error);
    },
    async getProgress(childId, bookId) {
      const { data, error } = await supabase.from('book_progress').select('*')
        .eq('child_id', childId).eq('book_id', bookId).maybeSingle();
      fail(error);
      return (data as BookProgress | null) ?? { child_id: childId, book_id: bookId, current_page: 1 };
    },
  },

  assignments: {
    async list(childId) {
      let q = supabase.from('assignments').select('*').order('due_date', { ascending: true });
      if (childId) q = q.eq('child_id', childId);
      const { data, error } = await q;
      fail(error);
      return (data ?? []) as Assignment[];
    },
    async create(input) {
      const { data, error } = await supabase.from('assignments').insert(input).select().single();
      fail(error);
      await supabase.from('current_reads')
        .upsert({ child_id: input.child_id, book_id: input.book_id }, { onConflict: 'child_id,book_id' });
      return data as Assignment;
    },
    async update(id, patch) {
      const { data, error } = await supabase.from('assignments').update(patch).eq('id', id).select().single();
      fail(error);
      return data as Assignment;
    },
    async remove(id) {
      fail((await supabase.from('assignments').delete().eq('id', id)).error);
    },
  },

  sessions: {
    async list(childId) {
      const { data, error } = await supabase.from('reading_sessions').select('*')
        .eq('child_id', childId).order('started_at', { ascending: false });
      fail(error);
      return (data ?? []) as ReadingSession[];
    },
    async getLiveState(childId) {
      const { data, error } = await supabase.from('live_state').select('*')
        .eq('child_id', childId).maybeSingle();
      fail(error);
      if (!data) {
        return {
          child_id: childId, status: 'idle', session_id: null, paused: false,
          lockdown: { active: false, variant: null, app_name: null }, updated_at: new Date().toISOString(),
        };
      }
      return toLiveState(data as LiveRow);
    },
    async start(childId, bookId) {
      const { data, error } = await supabase.rpc('start_session', { p_child: childId, p_book: bookId });
      fail(error);
      return data as unknown as ReadingSession;
    },
    async pause(sessionId) {
      const { data, error } = await supabase.rpc('pause_session', { p_session: sessionId });
      fail(error);
      return toLiveState(data as unknown as LiveRow);
    },
    async resume(sessionId) {
      const { data, error } = await supabase.rpc('resume_session', { p_session: sessionId });
      fail(error);
      return toLiveState(data as unknown as LiveRow);
    },
    async recordProgress(sessionId, progress) {
      const { error } = await supabase.rpc('record_progress', {
        p_session: sessionId,
        p_verified: progress.verified_minutes,
        p_pages: progress.pages_read,
        p_page: progress.current_page,
      });
      fail(error);
    },
    async end(sessionId, endedBy) {
      const { data, error } = await supabase.rpc('end_session', { p_session: sessionId, p_ended_by: endedBy });
      fail(error);
      return data as unknown as ReadingSession;
    },
    async parentOverride(childId) {
      const { data, error } = await supabase.rpc('parent_override', { p_child: childId });
      fail(error);
      return toLiveState(data as unknown as LiveRow);
    },
    async clearLockdown(childId) {
      const { data, error } = await supabase.rpc('clear_lockdown', { p_child: childId });
      fail(error);
      return toLiveState(data as unknown as LiveRow);
    },
  },

  rules: {
    async list(childId) {
      const { data, error } = await supabase.from('rules').select('*').eq('child_id', childId);
      fail(error);
      return (data ?? []) as Rule[];
    },
    async add(input) {
      const exe = input.exe_name.trim();
      if (!exe) throw new Error('Enter an application name, e.g. Game.exe');
      const { data, error } = await supabase.from('rules')
        .insert({ child_id: input.child_id, kind: input.kind, exe_name: exe, path: input.path ?? null })
        .select().single();
      fail(error);
      return data as Rule;
    },
    async update(id, patch) {
      const { data, error } = await supabase.from('rules').update(patch).eq('id', id).select().single();
      fail(error);
      return data as Rule;
    },
    async remove(id) {
      fail((await supabase.from('rules').delete().eq('id', id)).error);
    },
  },

  deviceApps: {
    async list(childId) {
      const { data, error } = await supabase.from('device_apps').select('*').eq('child_id', childId).order('exe_name');
      fail(error);
      return (data ?? []) as DeviceApp[];
    },
  },

  rewards: {
    async get(childId) {
      const { data, error } = await supabase.from('reward_settings').select('*')
        .eq('child_id', childId).single();
      fail(error);
      return data as RewardSettings;
    },
    async save(settings) {
      const { data, error } = await supabase.from('reward_settings')
        .upsert(settings, { onConflict: 'child_id' }).select().single();
      fail(error);
      return data as RewardSettings;
    },
  },

  exitPin: {
    async isSet(childId) {
      const { data, error } = await supabase.rpc('exit_pin_is_set', { p_child: childId });
      fail(error);
      return Boolean(data);
    },
    async set(childId, pin) {
      const { error } = await supabase.rpc('set_exit_pin', { p_child: childId, p_pin: pin });
      fail(error);
    },
  },

  schedule: {
    async get(childId) {
      const { data, error } = await supabase.from('schedule_blocks').select('*').eq('child_id', childId);
      fail(error);
      return (data ?? []) as ScheduleBlock[];
    },
    async save(childId, blocks) {
      fail((await supabase.from('schedule_blocks').delete().eq('child_id', childId)).error);
      if (blocks.length === 0) return [];
      const rows = blocks.map((b) => ({ ...b, child_id: childId }));
      const { data, error } = await supabase.from('schedule_blocks').insert(rows).select();
      fail(error);
      return (data ?? []) as ScheduleBlock[];
    },
  },

  alerts: {
    async list(childId) {
      let q = supabase.from('alerts').select('*').order('created_at', { ascending: false });
      if (childId) q = q.eq('child_id', childId);
      const { data, error } = await q;
      fail(error);
      return (data ?? []) as Alert[];
    },
    async acknowledge(id) {
      fail((await supabase.from('alerts').update({ acknowledged: true }).eq('id', id)).error);
    },
  },

  playtime: {
    async ledger(childId) {
      const { data, error } = await supabase.from('playtime_ledger').select('*')
        .eq('child_id', childId).order('created_at', { ascending: false });
      fail(error);
      return (data ?? []) as LedgerEntry[];
    },
    async wallet(childId) {
      const { data, error } = await supabase.rpc('get_wallet', { p_child: childId });
      fail(error);
      return (data as unknown as Wallet[])[0];
    },
    async spend(childId, minutes, note = 'Play time') {
      const { data, error } = await supabase.rpc('spend_playtime', {
        p_child: childId, p_minutes: minutes, p_note: note,
      });
      fail(error);
      return data as unknown as LedgerEntry;
    },
    async startPlay(childId, minutes) {
      const { data, error } = await supabase.rpc('start_play', { p_child: childId, p_minutes: minutes });
      fail(error);
      return toLiveState(data as unknown as LiveRow);
    },
    async endPlay(childId) {
      const { data, error } = await supabase.rpc('end_play', { p_child: childId });
      fail(error);
      return toLiveState(data as unknown as LiveRow);
    },
  },

  stats: {
    async get(childId) {
      const { data, error } = await supabase.rpc('get_stats', { p_child: childId });
      fail(error);
      return data as unknown as Stats;
    },
  },

  preferences: {
    async get() {
      const uid = await requireUid();
      const { data, error } = await supabase.from('preferences').select('*').eq('user_id', uid).maybeSingle();
      fail(error);
      if (!data) return DEFAULT_PREFS;
      const { user_id: _omit, ...prefs } = data as Tables['preferences']['Row'];
      void _omit;
      return prefs as Preferences;
    },
    async save(patch) {
      const uid = await requireUid();
      const { data, error } = await supabase.from('preferences')
        .upsert({ user_id: uid, ...patch }, { onConflict: 'user_id' }).select().single();
      fail(error);
      const { user_id: _omit, ...prefs } = data as Tables['preferences']['Row'];
      void _omit;
      return prefs as Preferences;
    },
  },

  subscribe(onChange) {
    const channel = supabase
      .channel('gameread-db-changes')
      .on('postgres_changes', { event: '*', schema: 'public' }, () => onChange())
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  },
};
