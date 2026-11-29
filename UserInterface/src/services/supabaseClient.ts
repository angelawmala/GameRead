import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase';

/**
 * Typed Supabase client. Configuration comes from Vite env vars:
 *   VITE_SUPABASE_URL       e.g. https://ezazitgpgakwlgfvsdqp.supabase.co
 *   VITE_SUPABASE_ANON_KEY  the publishable (sb_publishable_...) key — safe to ship in the client
 *
 * When those are absent (e.g. the demo build), `supabaseEnabled` is false and
 * services/index.ts falls back to the localStorage mock, so nothing breaks.
 */
const env = import.meta.env as unknown as Record<string, string | undefined>;
const url = env.VITE_SUPABASE_URL;
const anonKey = env.VITE_SUPABASE_ANON_KEY;

export const supabaseEnabled = Boolean(url && anonKey);

export const supabase = createClient<Database>(
  url ?? 'https://placeholder.supabase.co',
  anonKey ?? 'placeholder-anon-key',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } },
);
