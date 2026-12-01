import { createClient } from '@supabase/supabase-js';
import WebSocket from 'ws';
import { fileStorage } from './fileStore';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config';

/**
 * Main-process Supabase client. Lives here (not in the renderer) so the session and tokens
 * never leave the main process; the renderer reaches the backend only through IPC.
 *
 * The child app does not use Realtime, but supabase-js constructs a Realtime client at
 * startup which requires a WebSocket — Electron's Node has none, so we supply `ws`.
 */
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: fileStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
  realtime: {
    transport: WebSocket as unknown as typeof globalThis.WebSocket,
  },
});
