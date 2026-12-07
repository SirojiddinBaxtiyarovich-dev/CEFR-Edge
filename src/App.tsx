import { useCallback, useEffect, useState } from 'react';
import { Loader2, Menu } from 'lucide-react';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ThemeProvider } from '@/context/ThemeContext';
import { Sidebar } from '@/components/Sidebar';
import { Logo, ThemeToggle } from '@/components/Brand';
import type { PageKey } from '@/types';
import { LandingPage } from '@/pages/LandingPage';
import { AuthPage, type AuthMode } from '@/pages/AuthPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { SpeakingPage } from '@/pages/SpeakingPage';
import { MockExamPage } from '@/pages/MockExamPage';
import { LeaderboardPage } from '@/pages/LeaderboardPage';
import { ClassesPage } from '@/pages/ClassesPage';
import { PronunciationPage } from '@/pages/PronunciationPage';
import { WritingPage } from '@/pages/WritingPage';
import { CefrPage } from '@/pages/CefrPage';
import { ProgressPage } from '@/pages/ProgressPage';
import { SettingsPage } from '@/pages/SettingsPage';

// Hash routes (#/dashboard, #/login …) keep the page on reload and work on GitHub Pages
type Route = PageKey | 'login' | 'register';
const APP_PAGES: PageKey[] = ['dashboard', 'speaking', 'exam', 'leaderboard', 'classes', 'pronunciation', 'writing', 'cefr', 'progress', 'settings'];

function readRoute(): Route {
  const r = window.location.hash.replace(/^#\/?/, '');
  if (r === 'login' || r === 'register' || (APP_PAGES as string[]).includes(r)) return r as Route;
  return 'landing';
}

function useHashRoute(): [Route, (r: Route) => void] {
  const [route, setRoute] = useState<Route>(readRoute);
  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const navigate = useCallback((r: Route) => {
    if (r === 'landing') {
      // Drop the hash entirely so in-page anchors (#features) keep working
      history.pushState(null, '', window.location.pathname + window.location.search);
      setRoute('landing');
    } else {
      window.location.hash = `/${r}`;
    }
    window.scrollTo(0, 0);
  }, []);
  return [route, navigate];
}

function Shell() {
  const { user, loading, enterDemo } = useAuth();
  const [route, navigate] = useHashRoute();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Leaving the app (logout / session expiry) returns to the landing page
  useEffect(() => {
    if (!loading && !user && (APP_PAGES as string[]).includes(route)) navigate('landing');
  }, [loading, user, route, navigate]);

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-canvas">
        <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
      </div>
    );
  }

  const startDemo = () => {
    if (!user) enterDemo();
    navigate('dashboard');
  };

  if (route === 'login' || route === 'register') {
    if (user && !user.isDemo) {
      navigate('dashboard');
      return null;
    }
    return (
      <AuthPage
        mode={route}
        onModeChange={(m: AuthMode) => navigate(m)}
        onSuccess={() => navigate('dashboard')}
        onBack={() => navigate('landing')}
        onDemo={startDemo}
      />
    );
  }

  if (route === 'landing' || !user) {
    return (
      <LandingPage
        onSignIn={() => navigate('login')}
        onSignUp={() => navigate('register')}
        onDemo={startDemo}
        onOpenApp={() => navigate('dashboard')}
      />
    );
  }

  const go = (p: PageKey) => {
    setDrawerOpen(false);
    navigate(p);
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-canvas print:block print:h-auto print:overflow-visible">
      <Sidebar current={route} onNavigate={go} open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-navy-100 bg-surface px-4 py-3 lg:hidden print:hidden">
          <button onClick={() => setDrawerOpen(true)} aria-label="Open menu" className="flex h-9 w-9 items-center justify-center rounded-xl border border-navy-100 text-navy-600">
            <Menu className="h-4 w-4" />
          </button>
          <Logo subtitle={false} />
          <ThemeToggle />
        </header>
        <main className="flex-1 overflow-y-auto print:overflow-visible">
          <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
            {route === 'dashboard' && <DashboardPage onNavigate={go} />}
            {route === 'speaking' && <SpeakingPage />}
            {route === 'exam' && <MockExamPage />}
            {route === 'leaderboard' && <LeaderboardPage />}
            {route === 'classes' && <ClassesPage onNavigate={go} />}
            {route === 'pronunciation' && <PronunciationPage />}
            {route === 'writing' && <WritingPage />}
            {route === 'cefr' && <CefrPage />}
            {route === 'progress' && <ProgressPage onNavigate={go} />}
            {route === 'settings' && <SettingsPage />}
          </div>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Shell />
      </AuthProvider>
    </ThemeProvider>
  );
}
