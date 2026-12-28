import { useState } from 'react';
import {
  Award,
  Calendar,
  Home,
  Image as ImageIcon,
  LogIn,
  MapPin,
  Menu,
  MessageSquarePlus,
  Newspaper,
  Phone,
  ShieldCheck,
  TicketCheck,
  User,
  Users,
  X,
} from 'lucide-react';
import type { PublicPage } from '../types';
import { PWAInstallButton } from './PWAInstallBanner';

interface PublicMobileNavProps {
  activePage: PublicPage;
  onNavigate: (page: PublicPage) => void;
  onOpenDashboard: () => void;
  isAuthenticated: boolean;
}

const SHEET_ITEMS: { id: PublicPage; label: string; icon: typeof User }[] = [
  { id: 'profil', label: 'Profil Anggota', icon: User },
  { id: 'kinerja', label: 'Kinerja & Janji', icon: Award },
  { id: 'peta', label: 'Peta Program Dapil', icon: MapPin },
  { id: 'reses', label: 'Jadwal Reses', icon: Calendar },
  { id: 'galeri', label: 'Galeri Kegiatan', icon: ImageIcon },
  { id: 'relawan', label: 'Daftar Relawan', icon: Users },
  { id: 'kontak', label: 'Kontak Sekretariat', icon: Phone },
  { id: 'privasi', label: 'Kebijakan Privasi', icon: ShieldCheck },
];

export function PublicMobileNav({
  activePage,
  onNavigate,
  onOpenDashboard,
  isAuthenticated,
}: PublicMobileNavProps) {
  const [sheetOpen, setSheetOpen] = useState(false);

  const handleGo = (page: PublicPage) => {
    onNavigate(page);
    setSheetOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isSheetPageActive = SHEET_ITEMS.some((item) => item.id === activePage);

  return (
    <>
      {/* Android-style Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi bawah seluler"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#EFE8E2] shadow-[0_-4px_20px_rgba(30,30,36,0.06)] safe-bottom"
      >
        <div className="grid grid-cols-5 h-16 items-center px-1">
          <button
            type="button"
            onClick={() => handleGo('beranda')}
            className="flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer"
          >
            <span
              className={`px-3.5 py-1 rounded-full transition-colors ${
                activePage === 'beranda' ? 'bg-[#FDF0E8] text-[#EC6523]' : 'text-[#6B7280]'
              }`}
            >
              <Home className="w-5 h-5" strokeWidth={activePage === 'beranda' ? 2.4 : 1.9} />
            </span>
            <span
              className={`text-[10px] leading-none font-semibold ${
                activePage === 'beranda' ? 'text-[#EC6523]' : 'text-[#6B7280]'
              }`}
            >
              Beranda
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleGo('berita')}
            className="flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer"
          >
            <span
              className={`px-3.5 py-1 rounded-full transition-colors ${
                activePage === 'berita' ? 'bg-[#FDF0E8] text-[#EC6523]' : 'text-[#6B7280]'
              }`}
            >
              <Newspaper className="w-5 h-5" strokeWidth={activePage === 'berita' ? 2.4 : 1.9} />
            </span>
            <span
              className={`text-[10px] leading-none font-semibold ${
                activePage === 'berita' ? 'text-[#EC6523]' : 'text-[#6B7280]'
              }`}
            >
              Berita
            </span>
          </button>

          {/* Prominent Center CTA: Kirim Aspirasi */}
          <button
            type="button"
            onClick={() => handleGo('aspirasi')}
            className="flex flex-col items-center justify-center gap-0.5 h-full -mt-3 cursor-pointer"
          >
            <span
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-[0_6px_16px_rgba(236,101,35,0.38)] transition-transform active:scale-95 ${
                activePage === 'aspirasi'
                  ? 'bg-[#D4551A] text-white'
                  : 'bg-[#EC6523] text-white'
              }`}
            >
              <MessageSquarePlus className="w-5 h-5" strokeWidth={2.2} />
            </span>
            <span
              className={`text-[10px] leading-none font-semibold mt-0.5 ${
                activePage === 'aspirasi' ? 'text-[#EC6523]' : 'text-[#52525B]'
              }`}
            >
              Aspirasi
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleGo('tiket')}
            className="flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer"
          >
            <span
              className={`px-3.5 py-1 rounded-full transition-colors ${
                activePage === 'tiket' ? 'bg-[#FDF0E8] text-[#EC6523]' : 'text-[#6B7280]'
              }`}
            >
              <TicketCheck className="w-5 h-5" strokeWidth={activePage === 'tiket' ? 2.4 : 1.9} />
            </span>
            <span
              className={`text-[10px] leading-none font-semibold ${
                activePage === 'tiket' ? 'text-[#EC6523]' : 'text-[#6B7280]'
              }`}
            >
              Tiket
            </span>
          </button>

          <button
            type="button"
            aria-label="Buka menu lengkap"
            aria-expanded={sheetOpen}
            onClick={() => setSheetOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer"
          >
            <span
              className={`px-3.5 py-1 rounded-full transition-colors ${
                sheetOpen || isSheetPageActive ? 'bg-[#FDF0E8] text-[#EC6523]' : 'text-[#6B7280]'
              }`}
            >
              <Menu className="w-5 h-5" strokeWidth={sheetOpen || isSheetPageActive ? 2.4 : 1.9} />
            </span>
            <span
              className={`text-[10px] leading-none font-semibold ${
                sheetOpen || isSheetPageActive ? 'text-[#EC6523]' : 'text-[#6B7280]'
              }`}
            >
              Menu
            </span>
          </button>
        </div>
      </nav>

      {/* Android-style Slide-Up Bottom Sheet Menu */}
      {sheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi lengkap"
          className="md:hidden fixed inset-0 z-50 bg-black/45 flex items-end"
          onClick={() => setSheetOpen(false)}
        >
          <div
            className="w-full bg-white rounded-t-3xl border-t border-[#EFE8E2] shadow-2xl px-5 pt-3 pb-6 space-y-4 max-h-[82vh] overflow-y-auto safe-bottom"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[#E5DBD2] mx-auto" />
            <div className="flex items-center justify-between">
              <div>
                <p className="font-display text-base font-bold text-[#1E1E24]">Menu Portal</p>
                <p className="text-[11px] text-[#6B7280]">Pilih layanan atau halaman informasi</p>
              </div>
              <button
                type="button"
                aria-label="Tutup menu"
                onClick={() => setSheetOpen(false)}
                className="p-2 rounded-full bg-[#FAF8F6] text-[#52525B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {SHEET_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleGo(item.id)}
                    className={`flex items-center gap-2.5 px-3.5 py-3 rounded-2xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#FDF0E8] border-[#EC6523] text-[#C2410C]'
                        : 'bg-[#FAF8F6] border-[#EFE8E2] text-[#1E1E24] active:bg-[#FDF0E8]'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        active ? 'bg-[#EC6523] text-white' : 'bg-white text-[#EC6523] border border-[#EFE8E2]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="text-xs font-semibold leading-tight">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 space-y-2.5 border-t border-[#F3ECE6]">
              <PWAInstallButton variant="block" label="Pasang Aplikasi Android" />
              <button
                type="button"
                onClick={() => {
                  setSheetOpen(false);
                  onOpenDashboard();
                }}
                className="w-full inline-flex items-center justify-center gap-2 py-3 text-xs font-semibold text-white bg-[#EC6523] rounded-xl shadow-[0_6px_16px_rgba(236,101,35,0.28)] active:bg-[#D4551A] cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                {isAuthenticated ? 'Buka Dashboard Tim' : 'Masuk Tim Internal'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
