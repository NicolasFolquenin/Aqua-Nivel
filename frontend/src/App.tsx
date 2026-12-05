import { Loader2 } from 'lucide-react';
import { AppHeader } from './components/AppHeader';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { useRoute } from './hooks/useRoute';
import { AdminPage } from './pages/admin/AdminPage';
import { DevicePage } from './pages/DevicePage';
import { LoginPage } from './pages/LoginPage';
import { OverviewPage } from './pages/OverviewPage';
import { ConnectionError } from './pages/states';

export function App() {
  return (
    <AuthProvider>
      <Root />
    </AuthProvider>
  );
}

function Root() {
  const { user, error, retry } = useAuth();

  if (user === undefined) {
    return error ? (
      <div className="px-4 py-10">
        <ConnectionError message={error} onRetry={retry} />
      </div>
    ) : (
      <div className="grid min-h-dvh place-items-center text-slate-400">
        <Loader2 className="size-6 animate-spin" aria-label="Carregando" />
      </div>
    );
  }
  if (!user) return <LoginPage />;
  return <Shell />;
}

function Shell() {
  const route = useRoute();
  return (
    <div className="min-h-dvh">
      <AppHeader route={route} />
      <main className="mx-auto max-w-6xl px-4 py-5 sm:py-8">
        {route.name === 'overview' && <OverviewPage />}
        {route.name === 'device' && <DevicePage key={route.id} id={route.id} />}
        {route.name === 'admin' && <AdminPage tab={route.tab} />}
      </main>
    </div>
  );
}
