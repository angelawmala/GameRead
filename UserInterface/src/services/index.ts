import type { GameReadApi } from './api';
import { mockApi } from './mockApi';
import { supabaseApi } from './supabaseApi';
import { supabaseEnabled } from './supabaseClient';

/**
 * THE swap point. Uses the real Supabase backend when VITE_SUPABASE_URL /
 * VITE_SUPABASE_ANON_KEY are configured (see .env.example); otherwise falls
 * back to the localStorage mock so the demo build still works offline.
 * No screen or hook needs to change either way.
 */
export const api: GameReadApi = supabaseEnabled ? supabaseApi : mockApi;
export type { GameReadApi };
