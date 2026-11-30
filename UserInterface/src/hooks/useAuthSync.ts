import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { supabase, supabaseEnabled } from '@/services/supabaseClient';
import { keys } from './queries';

/**
 * Bridges Supabase Auth state into the app.
 *
 * After an OAuth redirect (Google/Apple) the page reloads at the Site URL with a fresh
 * session that `detectSessionInUrl` restores. Nothing in the UI awaits that — the tab that
 * called signInWithOAuth was navigated away — so this listener refreshes the current-user
 * query and routes a real (non-anonymous) user off the auth page once the session lands.
 *
 * Anonymous sign-ins (the child device's family-code pairing) are ignored here on purpose:
 * that flow navigates to /child itself, and we must not bounce it to /parent mid-pairing.
 *
 * No-op in mock mode (supabaseEnabled === false).
 */
export function useAuthSync(): void {
  const qc = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    if (!supabaseEnabled) return;

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      // A changed session can invalidate every scoped query; refetch the user first.
      void qc.invalidateQueries({ queryKey: keys.user });

      const user = session?.user;
      const hash = window.location.hash;
      const onAuthPage = hash === '' || hash === '#' || hash === '#/' || hash.startsWith('#/?');

      // Only route a REAL, signed-in, non-anonymous user off the auth page. INITIAL_SESSION
      // fires with a null session on every cold load — that must not navigate anywhere.
      if (
        user && user.is_anonymous !== true &&
        (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') &&
        onAuthPage
      ) {
        navigate('/parent');
      }
    });

    return () => subscription.unsubscribe();
  }, [qc, navigate]);
}
