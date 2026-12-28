import { Landmark } from 'lucide-react';
import type { PublicPage } from '../types';
import { PWAInstallButton } from './PWAInstallBanner';

interface PublicHeaderProps {
  brandWordmark: string;
  activePage: PublicPage;
  onNavigate: (page: PublicPage) => void;
  onOpenDashboard: () => void;
  isAuthenticated: boolean;
}

const PRIMARY_NAV: { id: PublicPage; label: string }[] = [
  { id: 'profil', label: 'Profil' },
  { id: 'kinerja', label: 'Kinerja' },
  { id: 'peta', label: 'Peta' },
  { id: 'aspirasi', label: 'Aspirasi' },
  { id: 'reses', label: 'Reses' },
];

export function PublicHeader({
  brandWordmark,
  activePage,
  onNavigate,
  onOpenDashboard,
  isAuthenticated,
}: PublicHeaderProps) {
  const handleNav = (page: PublicPage) => {
    onNavigate(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#F3ECE6] safe-top">
      <div className="max-w-[1180px] mx-auto px-4 md:px-6 h-14 md:h-[72px] flex items-center justify-between gap-4 md:gap-8">
        {/* Zone 1: Brand mark + single-line wordmark */}
        <button
          type="button"
          onClick={() => handleNav('beranda')}
          className="inline-flex items-center gap-2.5 text-[15px] md:text-base font-bold tracking-tight text-[#1E1E24] whitespace-nowrap shrink-0 hover:text-[#EC6523] transition-colors cursor-pointer"
        >
          <span className="w-8 h-8 md:w-7 md:h-7 rounded-xl md:rounded-lg bg-[#EC6523] text-white flex items-center justify-center shrink-0">
            <Landmark className="w-4 h-4" strokeWidth={2.2} />
          </span>
          {brandWordmark}
        </button>

        {/* Zone 2: 5 concise single-line text nav links (Desktop) */}
        <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-8">
          {PRIMARY_NAV.map((item) => {
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`relative py-1 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-[#EC6523]'
                    : 'text-[#4B5563] hover:text-[#EC6523]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action on desktop, compact Android actions on mobile */}
        <div className="flex items-center gap-2 md:gap-3 shrink-0">
          <div className="md:hidden">
            <PWAInstallButton variant="compact" />
          </div>
          <button
            type="button"
            onClick={onOpenDashboard}
            className="inline-flex items-center justify-center px-3.5 md:px-5 py-2 md:py-2.5 text-xs font-semibold text-white bg-[#EC6523] rounded-lg md:rounded-md shadow-[0_6px_16px_rgba(236,101,35,0.28)] hover:bg-[#D4551A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isAuthenticated ? 'Dashboard' : 'Masuk Tim'}
          </button>
        </div>
      </div>
    </header>
  );
}
