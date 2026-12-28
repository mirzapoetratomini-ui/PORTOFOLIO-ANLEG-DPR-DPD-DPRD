import { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'block';
  label?: string;
}

export function PWAInstallButton({ variant = 'block', label = 'Pasang Aplikasi Android' }: PWAInstallButtonProps) {
  const { canInstall, hasNativePrompt, isIOS, isInstalled, promptInstall } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled || !canInstall) return null;

  const handleClick = async () => {
    if (hasNativePrompt) {
      await promptInstall();
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      {variant === 'compact' ? (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold text-[#C2410C] bg-[#FDF0E8] border border-[#F6DEC9] rounded-lg hover:bg-[#FBE3D2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Pasang
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold text-[#C2410C] bg-[#FDF0E8] border border-[#F6DEC9] rounded-xl hover:bg-[#FBE3D2] transition-colors cursor-pointer"
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>{label}</span>
        </button>
      )}

      {guideOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-4"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="bg-white border border-[#EFE8E2] rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-[#FDF0E8] text-[#EC6523] flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-[#1E1E24]">Pasang di Layar Utama</h3>
                  <p className="text-[11px] text-[#6B7280]">Gunakan seperti aplikasi native</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup panduan pasang"
                onClick={() => setGuideOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#FDF0E8] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-xs text-[#374151] space-y-2 list-decimal pl-4 leading-relaxed">
                <li>Ketuk ikon <strong>Bagikan</strong> (kotak dengan panah ke atas) di bagian bawah Safari.</li>
                <li>Gulir lalu pilih <strong>Tambahkan ke Layar Utama</strong>.</li>
                <li>Ketuk <strong>Tambah</strong> di pojok kanan atas.</li>
              </ol>
            ) : (
              <ol className="text-xs text-[#374151] space-y-2 list-decimal pl-4 leading-relaxed">
                <li>Ketuk menu titik tiga (⋮) di browser Chrome Android Anda.</li>
                <li>Pilih <strong>Pasang aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.</li>
                <li>Buka ikon <strong>PortalDewan</strong> dari beranda HP Anda.</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="w-full py-2.5 text-xs font-semibold text-white bg-[#EC6523] rounded-xl hover:bg-[#D4551A] cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 md:bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-[#1E1E24] text-white text-xs font-medium rounded-full shadow-lg flex items-center gap-2 whitespace-nowrap"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#FDBA74]" />
      <span>Mode luring — beberapa data mungkin belum terbarui</span>
    </div>
  );
}
