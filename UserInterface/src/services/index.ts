import type { GameReadApi } from './api';
import { supabaseApi } from './supabaseApi';

/**
 * THE data layer. The app runs exclusively against the Supabase backend;
 * configure VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY (see .env.example).
 */
export const api: GameReadApi = supabaseApi;
export type { GameReadApi };
