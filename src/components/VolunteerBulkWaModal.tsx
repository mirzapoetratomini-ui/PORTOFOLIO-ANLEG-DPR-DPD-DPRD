import { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, MessageCircle, X } from 'lucide-react';
import type { SiteConfig, Volunteer } from '../types';
import {
  buildWhatsAppUrl,
  normalizeIndonesianPhone,
  renderVolunteerMessageTemplate,
} from '../utils/domain';

interface VolunteerBulkWaModalProps {
  volunteers: Volunteer[];
  siteConfig: SiteConfig;
  onClose: () => void;
}

const PRESETS = [
  {
    id: 'reses',
    label: 'Undangan Reses',
    text: 'Halo {nama}, kami mengundang Anda selaku {peran} di {wilayah} untuk hadir dalam kegiatan reses dan serap aspirasi warga terdekat. Mohon konfirmasi kehadiran Anda. Terima kasih.',
  },
  {
    id: 'koordinasi',
    label: 'Koordinasi Lapangan',
    text: 'Halo {nama}, mohon bantuan koordinasi tim relawan di {wilayah} terkait agenda kunjungan lapangan minggu ini. Silakan balas pesan ini bila ada kendala.',
  },
  {
    id: 'apresiasi',
    label: 'Apresiasi Tim',
    text: 'Terima kasih banyak {nama} atas kontribusi dan pendampingan warga di {wilayah}. Semangat kebersamaan Anda sangat berarti bagi masyarakat.',
  },
];

export function VolunteerBulkWaModal({
  volunteers,
  siteConfig,
  onClose,
}: VolunteerBulkWaModalProps) {
  const [message, setMessage] = useState(
    `Halo {nama}, salam dari Sekretariat ${siteConfig.brandWordmark}. Mohon informasi kesiapan Anda selaku {peran} di {wilayah} untuk agenda terdekat. Terima kasih.`
  );
  const [openedIds, setOpenedIds] = useState<string[]>([]);
  const [copiedMode, setCopiedMode] = useState<'none' | 'numbers' | 'message'>('none');

  const recipients = useMemo(
    () =>
      volunteers.map((v) => {
        const phone = normalizeIndonesianPhone(v.contact);
        const text = renderVolunteerMessageTemplate(message, v);
        const waUrl = phone ? buildWhatsAppUrl(phone, text) : null;
        return { volunteer: v, phone, text, waUrl };
      }),
    [volunteers, message]
  );

  const validRecipients = recipients.filter((r) => r.waUrl);
  const invalidCount = recipients.length - validRecipients.length;
  const preview = recipients[0];

  const handleCopyNumbers = async () => {
    const list = validRecipients.map((r) => r.phone).join(', ');
    if (!list) return;
    await navigator.clipboard.writeText(list);
    setCopiedMode('numbers');
    setTimeout(() => setCopiedMode('none'), 2000);
  };

  const handleCopyMessage = async () => {
    await navigator.clipboard.writeText(preview ? preview.text : message);
    setCopiedMode('message');
    setTimeout(() => setCopiedMode('none'), 2000);
  };

  const markOpened = (id: string) => {
    setOpenedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kirim Pesan WhatsApp Massal Relawan"
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#EFE8E2] rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5 border-b border-[#EFE8E2] flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[#1E1E24] flex items-center gap-2">
              <span className="w-8 h-8 rounded-lg bg-[#DCFCE7] text-[#15803D] inline-flex items-center justify-center">
                <MessageCircle className="w-4 h-4" />
              </span>
              Kirim Pesan WA Massal
            </h2>
            <p className="text-xs text-[#6B7280] mt-1">
              {validRecipients.length} nomor valid siap dihubungi
              {invalidCount > 0 ? ` · ${invalidCount} nomor tidak valid dilewati` : ''}.
              Tautan menggunakan <span className="font-mono">wa.me</span> resmi tanpa bot tidak resmi.
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup kirim WA massal"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#FDF0E8] text-[#52525B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Quick Presets */}
          <div>
            <p className="text-xs font-semibold text-[#1E1E24] mb-2">Template Cepat</p>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setMessage(preset.text)}
                  className="px-3 py-1.5 text-xs font-medium text-[#C2410C] bg-[#FDF0E8] border border-[#F6DEC9] rounded-lg hover:bg-[#FBE3D2] cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Message Editor */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="wa-bulk-message" className="text-xs font-semibold text-[#1E1E24]">
                Isi Pesan
              </label>
              <span className="text-[11px] text-[#6B7280]">
                Variabel: <code className="font-mono">{'{nama}'}</code>,{' '}
                <code className="font-mono">{'{wilayah}'}</code>,{' '}
                <code className="font-mono">{'{peran}'}</code>
              </span>
            </div>
            <textarea
              id="wa-bulk-message"
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-xl focus:outline-none focus:border-[#16A34A] focus:bg-white transition-colors"
            />
          </div>

          {/* Utility Copy Row */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyNumbers}
              disabled={validRecipients.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1E1E24] bg-white border border-[#EFE8E2] rounded-lg hover:bg-[#FAF8F6] disabled:opacity-50 cursor-pointer"
            >
              {copiedMode === 'numbers' ? (
                <Check className="w-3.5 h-3.5 text-[#15803D]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedMode === 'numbers' ? 'Nomor Tersalin!' : 'Salin Semua Nomor'}
            </button>
            <button
              type="button"
              onClick={handleCopyMessage}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1E1E24] bg-white border border-[#EFE8E2] rounded-lg hover:bg-[#FAF8F6] cursor-pointer"
            >
              {copiedMode === 'message' ? (
                <Check className="w-3.5 h-3.5 text-[#15803D]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedMode === 'message' ? 'Pesan Tersalin!' : 'Salin Teks Pesan'}
            </button>
          </div>

          {/* Recipient Queue */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <p className="font-semibold text-[#1E1E24]">Antrean Kirim ke Relawan</p>
              <span className="font-mono text-[#6B7280] tabular-nums">
                {openedIds.length}/{validRecipients.length} dibuka
              </span>
            </div>

            <div className="border border-[#EFE8E2] rounded-xl divide-y divide-[#EFE8E2] max-h-[240px] overflow-y-auto">
              {recipients.map(({ volunteer, phone, waUrl }) => {
                const opened = openedIds.includes(volunteer.id);
                return (
                  <div
                    key={volunteer.id}
                    className={`px-4 py-3 flex items-center justify-between gap-3 ${
                      opened ? 'bg-[#F0FDF4]/60' : 'bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1E1E24] truncate">
                        {volunteer.name}
                      </p>
                      <p className="text-[11px] text-[#6B7280] truncate">
                        <span className="font-mono tabular-nums">
                          {phone || volunteer.contact || '-'}
                        </span>{' '}
                        · {volunteer.regionName || volunteer.regionId}
                      </p>
                    </div>

                    {waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => markOpened(volunteer.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg shrink-0 transition-colors ${
                          opened
                            ? 'bg-[#DCFCE7] text-[#166534] hover:bg-[#BBF7D0]'
                            : 'bg-[#16A34A] text-white hover:bg-[#15803D]'
                        }`}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        {opened ? 'Dibuka' : 'Buka WA'}
                      </a>
                    ) : (
                      <span className="text-[11px] font-medium text-[#991B1B] shrink-0">
                        Nomor tidak valid
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-6 py-3.5 border-t border-[#EFE8E2] bg-[#FAF8F6] flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-[#1E1E24] bg-white border border-[#EFE8E2] rounded-lg hover:bg-[#FDF0E8] cursor-pointer"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}
