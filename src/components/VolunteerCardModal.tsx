import { useMemo, useState } from 'react';
import { Landmark, MessageCircle, Printer, RotateCw, ShieldCheck, X } from 'lucide-react';
import type { SiteConfig, Volunteer } from '../types';
import {
  buildWhatsAppUrl,
  formatDateId,
  formatVolunteerCardNumber,
  getVolunteerInitials,
} from '../utils/domain';

interface VolunteerCardModalProps {
  volunteer: Volunteer;
  siteConfig: SiteConfig;
  onClose: () => void;
}

function buildDeterministicPattern(seed: string): boolean[] {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const cells: boolean[] = [];
  for (let r = 0; r < 7; r += 1) {
    for (let c = 0; c < 7; c += 1) {
      const isCorner = (r < 2 && c < 2) || (r < 2 && c > 4) || (r > 4 && c < 2);
      if (isCorner) {
        cells.push(true);
      } else {
        hash ^= r * 31 + c * 17;
        hash = Math.imul(hash, 16777619);
        cells.push((Math.abs(hash) % 10) > 4);
      }
    }
  }
  return cells;
}

export function VolunteerCardModal({
  volunteer,
  siteConfig,
  onClose,
}: VolunteerCardModalProps) {
  const [side, setSide] = useState<'front' | 'back'>('front');
  const cardNumber = formatVolunteerCardNumber(volunteer.id);
  const initials = getVolunteerInitials(volunteer.name);
  const pattern = useMemo(() => buildDeterministicPattern(cardNumber), [cardNumber]);

  const greetingText = `Halo ${volunteer.name}, berikut informasi Kartu Anggota Relawan Anda:\nNo. Anggota: ${cardNumber}\nPeran: ${volunteer.roleTitle}\nWilayah Tugas: ${volunteer.regionName || volunteer.regionId}\nStatus: ${volunteer.status}\n\nTerima kasih atas dedikasi Anda bersama Sekretariat ${siteConfig.brandWordmark}.`;
  const waUrl = buildWhatsAppUrl(volunteer.contact, greetingText);

  const statusClasses =
    volunteer.status === 'Disetujui'
      ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
      : volunteer.status === 'Nonaktif'
        ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
        : 'bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kartu Anggota Relawan"
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 print:static print:bg-white print:p-0"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#EFE8E2] rounded-2xl max-w-[600px] w-full p-6 space-y-5 shadow-xl print:border-0 print:shadow-none print:p-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 print:hidden">
          <div>
            <h2 className="font-display text-xl font-bold text-[#1E1E24]">
              Kartu Anggota <span className="text-[#EC6523]">Relawan</span>
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Kartu identitas tugas lapangan terpisah dari data penerima bantuan.
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup kartu relawan"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#FDF0E8] text-[#52525B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Printable ID Card (CR80 Landscape Ratio) */}
        <div className="volunteer-print-card mx-auto w-full max-w-[500px] aspect-[1.586/1] rounded-2xl overflow-hidden border border-[#F0D5C1] shadow-[0_14px_36px_rgba(30,30,36,0.12)] bg-white flex flex-col justify-between relative print:shadow-none print:border-[#D6D3D1]">
          {side === 'front' ? (
            <>
              {/* Decorative Peach Corner Wash */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-16 -bottom-14 w-36 h-36 rounded-full bg-[#FDF0E8]/60"
              />

              {/* Top Orange Header Bar */}
              <div className="relative bg-[#EC6523] text-white px-5 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                    <Landmark className="w-4 h-4 text-white" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold tracking-wider uppercase leading-none">
                      Kartu Anggota Relawan
                    </p>
                    <p className="text-[10px] text-white/90 mt-1 truncate">
                      {siteConfig.councilLevel} · Dapil {siteConfig.constituencyName}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-semibold shrink-0">{siteConfig.brandWordmark}</span>
              </div>

              {/* Card Body */}
              <div className="relative flex-1 px-5 py-4 flex items-center gap-4">
                <div className="flex flex-col items-center gap-2 shrink-0">
                  <div className="w-20 h-20 rounded-xl bg-[#FDF0E8] border-2 border-[#EC6523]/30 flex items-center justify-center text-[#EC6523] font-display text-2xl font-bold">
                    {initials}
                  </div>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${statusClasses}`}
                  >
                    {volunteer.status}
                  </span>
                </div>

                <div className="flex-1 min-w-0 space-y-2">
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-wide text-[#71717A]">
                      Nama Relawan
                    </p>
                    <p className="text-lg font-bold text-[#1E1E24] leading-tight truncate">
                      {volunteer.name}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="text-[10px] text-[#71717A]">Peran</p>
                      <p className="font-semibold text-[#1E1E24] truncate">{volunteer.roleTitle}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] text-[#71717A]">Wilayah Tugas</p>
                      <p className="font-semibold text-[#1E1E24] truncate">
                        {volunteer.regionName || volunteer.regionId}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <p className="text-[10px] text-[#71717A]">No. Anggota</p>
                      <p className="font-mono text-[11px] font-semibold tabular-nums text-[#C2410C]">
                        {cardNumber}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#71717A]">Kontak</p>
                      <p className="font-mono text-[11px] tabular-nums text-[#52525B] truncate">
                        {volunteer.contact}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Card Bottom Strip */}
              <div className="relative bg-[#FDF0E8] border-t border-[#F6DEC9] px-5 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-medium text-[#52525B] truncate">
                    Keahlian: {volunteer.skills}
                  </p>
                  <p className="text-[9px] text-[#71717A]">
                    Berlaku selama periode {siteConfig.termPeriod}
                  </p>
                </div>
                <svg
                  width="36"
                  height="36"
                  viewBox="0 0 7 7"
                  aria-label="Kode verifikasi kartu"
                  className="bg-white p-0.5 rounded border border-[#E7CFC0] shrink-0"
                >
                  {pattern.map((filled, idx) =>
                    filled ? (
                      <rect
                        key={idx}
                        x={idx % 7}
                        y={Math.floor(idx / 7)}
                        width="1"
                        height="1"
                        fill="#1E1E24"
                      />
                    ) : null
                  )}
                </svg>
              </div>
            </>
          ) : (
            <>
              <div className="bg-[#1E1E24] text-white px-5 py-3 flex items-center justify-between">
                <p className="text-[11px] font-bold tracking-wider uppercase">
                  Ketentuan Keanggotaan
                </p>
                <span className="font-mono text-[10px] tabular-nums text-white/80">
                  {cardNumber}
                </span>
              </div>
              <div className="flex-1 px-6 py-4 flex flex-col justify-between bg-[#FDF0E8]/40 text-xs text-[#374151]">
                <ol className="list-decimal pl-4 space-y-1.5 leading-snug text-[11px]">
                  <li>Kartu ini merupakan identitas resmi relawan pendampingan aspirasi dan kegiatan reses.</li>
                  <li>Pemegang kartu wajib menjaga etika pelayanan masyarakat serta kerahasiaan data warga.</li>
                  <li>Kartu ini bukan bukti penetapan penerima bantuan dan tidak dapat dipindahtangankan.</li>
                </ol>
                <div className="pt-3 border-t border-[#EFE8E2] flex items-end justify-between gap-4">
                  <div className="text-[10px] text-[#6B7280] space-y-0.5">
                    <p className="font-semibold text-[#1E1E24]">Sekretariat {siteConfig.brandWordmark}</p>
                    <p className="max-w-[240px] truncate">{siteConfig.officeAddress}</p>
                    <p className="font-mono">{siteConfig.phone}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#C2410C]">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Terverifikasi
                    </div>
                    <p className="text-[9px] text-[#6B7280] mt-0.5">
                      {volunteer.approvedAt
                        ? `Disetujui: ${formatDateId(volunteer.approvedAt)}`
                        : `Terdaftar: ${formatDateId(volunteer.createdAt || '')}`}
                    </p>
                  </div>
                </div>
              </div>
              <div className="h-2 bg-[#EC6523]" />
            </>
          )}
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EFE8E2] print:hidden">
          <button
            type="button"
            onClick={() => setSide((prev) => (prev === 'front' ? 'back' : 'front'))}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1E1E24] bg-[#FDF0E8] border border-[#F6DEC9] rounded-lg hover:bg-[#FBE3D2] cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5 text-[#EC6523]" />
            {side === 'front' ? 'Lihat Sisi Belakang' : 'Lihat Sisi Depan'}
          </button>

          <div className="flex items-center gap-2">
            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#16A34A] rounded-lg hover:bg-[#15803D] transition-colors"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Kirim via WA
              </a>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#EC6523] rounded-lg hover:bg-[#D4551A] transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak / PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
