import { Landmark, Mail, MapPin, Phone } from 'lucide-react';
import type { PublicPage, SiteConfig } from '../types';

interface PublicFooterProps {
  siteConfig: SiteConfig;
  onNavigate: (page: PublicPage) => void;
  onOpenDashboard: () => void;
}

export function PublicFooter({ siteConfig, onNavigate, onOpenDashboard }: PublicFooterProps) {
  const go = (page: PublicPage) => {
    onNavigate(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="mt-16">
      {/* Floating Orange Banner Strip above Footer matching reference */}
      <div className="max-w-[1180px] mx-auto px-6 -mb-10 relative z-10">
        <div className="bg-[#EC6523] rounded-xl px-7 md:px-10 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-white shadow-[0_14px_34px_rgba(236,101,35,0.28)]">
          <div>
            <p className="text-lg md:text-xl font-bold leading-snug">
              Siap menyampaikan aspirasi Anda?
            </p>
            <p className="text-xs md:text-sm text-white/85 mt-0.5">
              Setiap usulan tercatat dengan nomor tiket resmi dan dapat dipantau secara mandiri.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => go('aspirasi')}
              className="px-5 py-2.5 text-xs font-semibold text-white border border-white/85 rounded-md hover:bg-white hover:text-[#EC6523] transition-colors whitespace-nowrap cursor-pointer"
            >
              Kirim Aspirasi
            </button>
          </div>
        </div>
      </div>

      {/* Warm Peach Footer + Curved Orange Bottom Arc */}
      <footer className="bg-[#FDF0E8] pt-22 text-[#1E1E24] overflow-hidden">
        <div className="max-w-[1180px] mx-auto px-6 pb-14">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
            <div className="md:col-span-5">
              <div className="inline-flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-[#EC6523] text-white flex items-center justify-center shrink-0">
                  <Landmark className="w-4 h-4" strokeWidth={2.2} />
                </span>
                <span className="text-lg font-bold text-[#1E1E24]">{siteConfig.brandWordmark}</span>
              </div>
              <p className="mt-2 text-xs font-medium text-[#6B7280]">
                {siteConfig.councilLevel} · Dapil {siteConfig.constituencyName} · Periode {siteConfig.termPeriod}
              </p>
              <div className="mt-4 space-y-2 text-xs text-[#6B7280]">
                <p className="flex items-start gap-2">
                  <MapPin className="w-3.5 h-3.5 text-[#EC6523] shrink-0 mt-0.5" />
                  <span>{siteConfig.officeAddress}</span>
                </p>
                <p className="flex items-center gap-2 tabular-nums">
                  <Phone className="w-3.5 h-3.5 text-[#EC6523] shrink-0" />
                  <span>{siteConfig.phone}</span>
                </p>
                <p className="flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-[#EC6523] shrink-0" />
                  <span>{siteConfig.email}</span>
                </p>
              </div>
            </div>

            <div className="md:col-span-2">
              <h3 className="text-xs font-bold text-[#1E1E24] mb-4">Portofolio</h3>
              <ul className="space-y-2.5 text-xs text-[#6B7280]">
                <li><button type="button" onClick={() => go('beranda')} className="hover:text-[#EC6523] transition-colors cursor-pointer">Beranda</button></li>
                <li><button type="button" onClick={() => go('profil')} className="hover:text-[#EC6523] transition-colors cursor-pointer">Profil</button></li>
                <li><button type="button" onClick={() => go('kinerja')} className="hover:text-[#EC6523] transition-colors cursor-pointer">Kinerja &amp; Janji</button></li>
                <li><button type="button" onClick={() => go('berita')} className="hover:text-[#EC6523] transition-colors cursor-pointer">Berita</button></li>
                <li><button type="button" onClick={() => go('galeri')} className="hover:text-[#EC6523] transition-colors cursor-pointer">Galeri</button></li>
              </ul>
            </div>

            <div className="md:col-span-3">
              <h3 className="text-xs font-bold text-[#1E1E24] mb-4">Layanan Warga</h3>
              <ul className="space-y-2.5 text-xs text-[#6B7280]">
                <li><button type="button" onClick={() => go('aspirasi')} className="hover:text-[#EC6523] transition-colors cursor-pointer">Kirim Aspirasi</button></li>
                <li><button type="button" onClick={() => go('tiket')} className="hover:text-[#EC6523] transition-colors cursor-pointer">Cek Status Tiket</button></li>
                <li><button type="button" onClick={() => go('peta')} className="hover:text-[#EC6523] transition-colors cursor-pointer">Peta Program Dapil</button></li>
                <li><button type="button" onClick={() => go('reses')} className="hover:text-[#EC6523] transition-colors cursor-pointer">Jadwal Reses</button></li>
                <li><button type="button" onClick={() => go('relawan')} className="hover:text-[#EC6523] transition-colors cursor-pointer">Daftar Relawan</button></li>
              </ul>
            </div>

            <div className="md:col-span-2">
              <h3 className="text-xs font-bold text-[#1E1E24] mb-4">Informasi</h3>
              <ul className="space-y-2.5 text-xs text-[#6B7280]">
                <li><button type="button" onClick={() => go('kontak')} className="hover:text-[#EC6523] transition-colors cursor-pointer">Kontak</button></li>
                <li><button type="button" onClick={() => go('privasi')} className="hover:text-[#EC6523] transition-colors cursor-pointer">Kebijakan Privasi</button></li>
                <li><button type="button" onClick={onOpenDashboard} className="hover:text-[#EC6523] font-semibold text-[#1E1E24] transition-colors cursor-pointer">Akses Tim Internal</button></li>
              </ul>
            </div>
          </div>
        </div>

        {/* Curved orange bottom copyright bar matching reference */}
        <div className="relative pt-4">
          <div className="mx-[-6%] bg-[#EC6523] text-white rounded-t-[100%] pt-5 pb-4 px-8 text-center">
            <p className="text-xs font-medium">
              &copy; 2026 Sekretariat {siteConfig.brandWordmark} · Data peta publik ditampilkan secara agregat tanpa identitas pribadi.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
