import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  AppErrorBoundary,
  FilmReelSpinner,
  ToastContainer,
} from './components/ui/Primitives';
import { api } from './lib/api';
import { realtime } from './lib/realtime';
import { useAppStore } from './store/useAppStore';

const LandingPage = lazy(() => import('./features/auth/LandingPage'));
const LoginPage = lazy(() =>
  import('./features/auth/AuthPages').then((m) => ({ default: m.LoginPage }))
);
const RegisterPage = lazy(() =>
  import('./features/auth/AuthPages').then((m) => ({ default: m.RegisterPage }))
);
const ForgotPasswordPage = lazy(() =>
  import('./features/auth/AuthPages').then((m) => ({ default: m.ForgotPasswordPage }))
);
const ResetPasswordPage = lazy(() =>
  import('./features/auth/AuthPages').then((m) => ({ default: m.ResetPasswordPage }))
);
const AppLayout = lazy(() => import('./features/app/AppLayout'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function RouteLoader() {
  return (
    <div className="min-h-screen bg-base flex items-center justify-center">
      <FilmReelSpinner label="Warming up the screening room..." />
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const user = useAppStore((s) => s.user);
  const authChecked = useAppStore((s) => s.authChecked);

  if (!authChecked) {
    return <RouteLoader />;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

function AppRoutes() {
  const setUser = useAppStore((s) => s.setUser);
  const setAuthChecked = useAppStore((s) => s.setAuthChecked);

  useEffect(() => {
    let active = true;
    const refreshActiveSession = () => {
      if (!active || !useAppStore.getState().user || !navigator.onLine) return;
      void api.refresh().catch(() => {
        // Keep the current UI session during transient network failures. The next
        // interval, online event, or tab activation will retry the refresh.
      });
    };

    api
      .refresh()
      .then((res) => {
        if (!active) return;
        setUser(res.user);
        realtime.connect(res.accessToken);
      })
      .catch(() => {
        if (!active) return;
        setUser(null);
      })
      .finally(() => {
        if (active) setAuthChecked(true);
      });

    // Rotate before the shortest supported access token lifetime (five minutes).
    // An idle tab can continue its API and realtime session.
    const refreshTimer = window.setInterval(refreshActiveSession, 4 * 60 * 1000);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') refreshActiveSession();
    };
    window.addEventListener('online', refreshActiveSession);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const handleSessionChange = (event: Event) => {
      const token = (event as CustomEvent<{ token: string | null }>).detail.token;
      if (!token) {
        setUser(null);
        queryClient.clear();
      }
    };
    window.addEventListener('closestream:auth-session', handleSessionChange);

    return () => {
      active = false;
      window.clearInterval(refreshTimer);
      window.removeEventListener('online', refreshActiveSession);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('closestream:auth-session', handleSessionChange);
      realtime.disconnect();
    };
  }, [setUser, setAuthChecked]);

  return (
    <Suspense fallback={<RouteLoader />}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route
          path="/app"
          element={
            <ProtectedRoute>
              <AppLayout mode="friends" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/app/dm/:conversationId"
          element={
            <ProtectedRoute>
              <AppLayout mode="dm" />
            </ProtectedRoute>
          }
        />
        <Route
          path="/app/server/:serverId/channel/:channelId"
          element={
            <ProtectedRoute>
              <AppLayout mode="channel" />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AppRoutes />
          <ToastContainer />
        </BrowserRouter>
      </QueryClientProvider>
    </AppErrorBoundary>
  );
}
