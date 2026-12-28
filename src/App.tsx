import { useCallback, useEffect, useState } from 'react';
import { DashboardAuthView } from './components/DashboardAuthView';
import { DashboardPortal } from './components/DashboardPortal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/PWAInstallBanner';
import { PublicFooter } from './components/PublicFooter';
import { PublicHeader } from './components/PublicHeader';
import { PublicMobileNav } from './components/PublicMobileNav';
import { PublicPortal } from './components/PublicPortal';
import {
  DEFAULT_POSTS,
  DEFAULT_PROMISES,
  DEFAULT_REGIONS,
  DEFAULT_SCHEDULES,
  DEFAULT_SITE_CONFIG,
} from './data/seedData';
import {
  fetchCurrentUser,
  fetchPublicPortfolioData,
  logoutSession,
  type SessionUser,
} from './services/apiService';
import type {
  CampaignPromise,
  Post,
  PublicPage,
  PublicSchedule,
  Region,
  SiteConfig,
} from './types';

function AppShell() {
  const [viewMode, setViewMode] = useState<'public' | 'dashboard'>('public');
  const [activePage, setActivePage] = useState<PublicPage>('beranda');

  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [regions, setRegions] = useState<Region[]>(DEFAULT_REGIONS);
  const [promises, setPromises] = useState<CampaignPromise[]>(DEFAULT_PROMISES);
  const [posts, setPosts] = useState<Post[]>(DEFAULT_POSTS);
  const [schedules, setSchedules] = useState<PublicSchedule[]>(DEFAULT_SCHEDULES);

  const [authReady, setAuthReady] = useState(false);
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [dbEngine, setDbEngine] = useState<'mysql' | 'sqlite'>('sqlite');

  const loadPublic = useCallback(async () => {
    const data = await fetchPublicPortfolioData();
    setSiteConfig(data.siteConfig);
    setRegions(data.regions);
    setPromises(data.promises);
    setPosts(data.posts);
    setSchedules(data.schedules);
  }, []);

  useEffect(() => {
    void loadPublic();
  }, [loadPublic]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const current = await fetchCurrentUser();
      if (!active) return;
      if (current) {
        setSessionUser(current.user);
        setDbEngine(current.dbEngine);
      } else {
        setSessionUser(null);
      }
      setAuthReady(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleAuthenticated = (user: SessionUser, engine: 'mysql' | 'sqlite') => {
    setSessionUser(user);
    setDbEngine(engine);
  };

  const handleSignOut = async () => {
    await logoutSession();
    setSessionUser(null);
    setViewMode('public');
  };

  if (viewMode === 'dashboard') {
    if (!authReady) {
      return (
        <div className="min-h-screen bg-[#FAF8F6] flex items-center justify-center text-sm text-[#52525B]">
          Memeriksa sesi pengguna...
        </div>
      );
    }
    if (!sessionUser) {
      return (
        <DashboardAuthView
          onAuthenticated={handleAuthenticated}
          onBackToPublic={() => setViewMode('public')}
        />
      );
    }
    return (
      <DashboardPortal
        userName={sessionUser.name}
        userEmail={sessionUser.email}
        userRole={sessionUser.role}
        userRegionIds={sessionUser.regionIds}
        dbEngine={dbEngine}
        siteConfig={siteConfig}
        onSiteConfigUpdated={loadPublic}
        onOpenPublic={() => setViewMode('public')}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#1E1E24] pb-20 md:pb-0">
      <PublicHeader
        brandWordmark={siteConfig.brandWordmark}
        activePage={activePage}
        onNavigate={setActivePage}
        onOpenDashboard={() => setViewMode('dashboard')}
        isAuthenticated={Boolean(sessionUser)}
      />
      <div className="flex-1">
        <PublicPortal
          activePage={activePage}
          onNavigate={setActivePage}
          siteConfig={siteConfig}
          regions={regions}
          promises={promises}
          posts={posts}
          schedules={schedules}
          onOpenDashboard={() => setViewMode('dashboard')}
        />
      </div>
      <PublicFooter
        siteConfig={siteConfig}
        onNavigate={setActivePage}
        onOpenDashboard={() => setViewMode('dashboard')}
      />
      <PublicMobileNav
        activePage={activePage}
        onNavigate={setActivePage}
        onOpenDashboard={() => setViewMode('dashboard')}
        isAuthenticated={Boolean(sessionUser)}
      />
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
