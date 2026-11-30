import { HashRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@/components/ui';
import { ActiveChildProvider } from '@/hooks/useActiveChild';
import { useCrossTabSync } from '@/hooks/useCrossTabSync';
import { useAuthSync } from '@/hooks/useAuthSync';
import { AppRoutes } from './routes';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5_000, refetchOnWindowFocus: false, retry: 1 } },
});

function Providers({ children }: { children: React.ReactNode }) {
  useCrossTabSync();
  useAuthSync();
  return <ActiveChildProvider>{children}</ActiveChildProvider>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <HashRouter>
          <Providers>
            <AppRoutes />
          </Providers>
        </HashRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}
