import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  Search,
  Send,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { Aspiration, AspirationStatus, Region, SiteConfig } from '../types';
import {
  ASPIRATION_STATUS_ORDER,
  buildWhatsAppUrl,
  extractUniqueCitizensFromAspirations,
  getStatusToneClasses,
  getVolunteerInitials,
  renderCitizenGreetingTemplate,
  type CitizenContact,
} from '../utils/domain';

interface DashboardSapaWargaTabProps {
  aspirations: Aspiration[];
  regions: Region[];
  siteConfig: SiteConfig;
}

const GREETING_PRESETS = [
  {
    id: 'salam',
    label: 'Salam Hangat',
    text: 'Assalamualaikum / Halo Bapak/Ibu {nama} di {wilayah}. Salam hangat dari Sekretariat {brand}. Terima kasih telah menyampaikan aspirasi Anda melalui tiket {tiket}. Semoga Bapak/Ibu sekeluarga selalu sehat dan lancar beraktivitas.',
  },
  {
    id: 'tindak_lanjut',
    label: 'Kabar Tindak Lanjut',
    text: 'Halo Bapak/Ibu {nama}, kami menginformasikan perkembangan terbaru aspirasi {kategori} ({tiket}) di {wilayah} yang saat ini berada pada tahap *{status}*. Terima kasih atas kepercayaan Anda.',
  },
  {
    id: 'reses',
    label: 'Undangan Sapa Warga',
    text: 'Halo Bapak/Ibu {nama} di {wilayah}, kami mengundang Anda untuk hadir pada kegiatan Sapa Warga dan Reses terdekat guna berdiskusi langsung mengenai kebutuhan lingkungan sekitar. Sampai jumpa di lokasi!',
  },
  {
    id: 'ucapan',
    label: 'Ucapan Hari Besar',
    text: 'Selamat merayakan hari baik ini untuk Bapak/Ibu {nama} dan keluarga di {wilayah}. Salam hormat dan doa terbaik dari tim {brand}.',
  },
];

function applyBrand(text: string, brand: string): string {
  return text.replaceAll('{brand}', brand);
}

export function DashboardSapaWargaTab({
  aspirations,
  regions,
  siteConfig,
}: DashboardSapaWargaTabProps) {
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('Semua');
  const [statusFilter, setStatusFilter] = useState<'Semua' | AspirationStatus>('Semua');
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [message, setMessage] = useState(() =>
    applyBrand(GREETING_PRESETS[0].text, siteConfig.brandWordmark)
  );
  const [queueOpen, setQueueOpen] = useState(false);
  const [openedKeys, setOpenedKeys] = useState<string[]>([]);
  const [copiedMode, setCopiedMode] = useState<'none' | 'numbers' | 'message'>('none');

  const allCitizens = useMemo(
    () => extractUniqueCitizensFromAspirations(aspirations),
    [aspirations]
  );

  const uniqueRegionNames = useMemo(() => {
    const names = new Set<string>();
    for (const c of allCitizens) {
      if (c.regionName) names.add(c.regionName);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'id'));
  }, [allCitizens]);

  const filteredCitizens = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allCitizens.filter((c) => {
      if (regionFilter !== 'Semua' && c.regionName !== regionFilter) return false;
      if (statusFilter !== 'Semua' && c.latestStatus !== statusFilter) return false;
      if (q) {
        return (
          c.name.toLowerCase().includes(q) ||
          c.rawContact.toLowerCase().includes(q) ||
          c.normalizedPhone.includes(q) ||
          c.regionName.toLowerCase().includes(q) ||
          c.latestTicket.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allCitizens, regionFilter, statusFilter, search]);

  const selectedVisibleCitizens = useMemo(
    () => filteredCitizens.filter((c) => selectedKeys.includes(c.key)),
    [filteredCitizens, selectedKeys]
  );

  const targets = selectedVisibleCitizens.length > 0 ? selectedVisibleCitizens : filteredCitizens;
  const validTargets = targets.filter((c) => Boolean(c.normalizedPhone));
  const validTotalCount = allCitizens.filter((c) => Boolean(c.normalizedPhone)).length;
  const allVisibleSelected =
    filteredCitizens.length > 0 && filteredCitizens.every((c) => selectedKeys.includes(c.key));

  const previewCitizen: CitizenContact = targets[0] ?? {
    key: 'preview',
    name: 'Bapak/Ibu Warga',
    rawContact: '0812-0000-0000',
    normalizedPhone: '6281200000000',
    regionId: '',
    regionName: siteConfig.constituencyName,
    latestTicket: 'ASP-2026-0001',
    latestStatus: 'Verifikasi',
    latestCategory: 'Infrastruktur & Irigasi',
    latestTitle: 'Usulan warga',
    aspirationCount: 1,
    latestUpdatedAt: '',
  };

  const renderedPreview = renderCitizenGreetingTemplate(message, previewCitizen);

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const toggleSelectAll = () => {
    const visibleKeys = filteredCitizens.map((c) => c.key);
    if (allVisibleSelected) {
      setSelectedKeys((prev) => prev.filter((k) => !visibleKeys.includes(k)));
    } else {
      setSelectedKeys((prev) => Array.from(new Set([...prev, ...visibleKeys])));
    }
  };

  const handleCopyNumbers = async () => {
    const numbers = validTargets.map((c) => c.normalizedPhone).join(', ');
    if (!numbers) return;
    await navigator.clipboard.writeText(numbers);
    setCopiedMode('numbers');
    setTimeout(() => setCopiedMode('none'), 2000);
  };

  const handleCopyMessage = async () => {
    await navigator.clipboard.writeText(renderedPreview);
    setCopiedMode('message');
    setTimeout(() => setCopiedMode('none'), 2000);
  };

  const markOpened = (key: string) => {
    setOpenedKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
  };

  const regionCount = uniqueRegionNames.length || regions.length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#1E1E24]">
            Sapa <span className="text-[#EC6523]">Warga</span>
          </h1>
          <p className="mt-1 text-xs text-[#52525B]">
            Kirim salam hangat, kabar tindak lanjut aspirasi, dan undangan reses langsung ke pelapor melalui tautan resmi <span className="font-mono">wa.me</span>.
          </p>
        </div>
        <button
          type="button"
          disabled={validTargets.length === 0}
          onClick={() => setQueueOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#16A34A] rounded-xl hover:bg-[#15803D] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
        >
          <Send className="w-4 h-4" />
          {selectedVisibleCitizens.length > 0
            ? `Sapa WA Massal (${selectedVisibleCitizens.length} Dipilih)`
            : `Sapa WA Massal (${validTargets.length})`}
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-[#EFE8E2] rounded-xl p-4">
          <p className="text-[11px] font-medium text-[#6B7280]">Warga Terdata</p>
          <p className="mt-1 text-2xl font-bold text-[#1E1E24] tabular-nums">{allCitizens.length}</p>
        </div>
        <div className="bg-white border border-[#EFE8E2] rounded-xl p-4">
          <p className="text-[11px] font-medium text-[#6B7280]">Nomor WA Valid</p>
          <p className="mt-1 text-2xl font-bold text-[#15803D] tabular-nums">{validTotalCount}</p>
        </div>
        <div className="bg-white border border-[#EFE8E2] rounded-xl p-4">
          <p className="text-[11px] font-medium text-[#6B7280]">Wilayah Terjangkau</p>
          <p className="mt-1 text-2xl font-bold text-[#EC6523] tabular-nums">{regionCount}</p>
        </div>
        <div className="bg-[#FDF0E8] border border-[#F6DEC9] rounded-xl p-4">
          <p className="text-[11px] font-medium text-[#9A3412]">Siap Disapa</p>
          <p className="mt-1 text-2xl font-bold text-[#1E1E24] tabular-nums">{validTargets.length}</p>
        </div>
      </div>

      {/* Composer & Live Preview */}
      <div className="bg-white border border-[#EFE8E2] rounded-2xl p-5 grid grid-cols-1 lg:grid-cols-5 gap-5">
        <div className="lg:col-span-3 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[#1E1E24] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#EC6523]" />
              Template Pesan Sapaan
            </p>
            <span className="text-[11px] text-[#6B7280]">
              Variabel: <code className="font-mono">{'{nama}'}</code>,{' '}
              <code className="font-mono">{'{wilayah}'}</code>,{' '}
              <code className="font-mono">{'{tiket}'}</code>,{' '}
              <code className="font-mono">{'{status}'}</code>,{' '}
              <code className="font-mono">{'{kategori}'}</code>
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {GREETING_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setMessage(applyBrand(preset.text, siteConfig.brandWordmark))}
                className="px-3 py-1.5 text-xs font-medium text-[#C2410C] bg-[#FDF0E8] border border-[#F6DEC9] rounded-lg hover:bg-[#FBE3D2] transition-colors cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <textarea
            id="sapa-warga-message"
            rows={5}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Tulis pesan sapaan hangat untuk warga..."
            className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-xl focus:outline-none focus:border-[#EC6523] focus:bg-white transition-colors"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyNumbers}
              disabled={validTargets.length === 0}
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
              {copiedMode === 'message' ? 'Teks Tersalin!' : 'Salin Teks Sapaan'}
            </button>
          </div>
        </div>

        <div className="lg:col-span-2 bg-[#FDF0E8]/60 border border-[#F6DEC9] rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#C2410C]">
              Pratinjau Pesan
            </p>
            <p className="text-xs text-[#6B7280]">
              Contoh untuk <span className="font-semibold text-[#1E1E24]">{previewCitizen.name}</span>
            </p>
            <div className="bg-white border border-[#E8EFE9] rounded-xl rounded-tl-sm p-3.5 text-xs text-[#1E1E24] leading-relaxed whitespace-pre-wrap shadow-sm">
              {renderedPreview}
            </div>
          </div>
          <p className="text-[11px] text-[#6B7280]">
            Tidak terhubung dengan tabel NIK/penerima bantuan. Pengiriman dilakukan bertahap oleh admin lewat WhatsApp resmi.
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama warga, nomor, wilayah, atau tiket..."
            className="w-full pl-9 pr-3.5 py-2 text-xs bg-white border border-[#EFE8E2] rounded-xl focus:outline-none focus:border-[#EC6523]"
          />
        </div>
        <select
          aria-label="Filter wilayah warga"
          value={regionFilter}
          onChange={(e) => setRegionFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-[#EFE8E2] rounded-xl focus:outline-none focus:border-[#EC6523]"
        >
          <option value="Semua">Semua Wilayah</option>
          {uniqueRegionNames.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter status aspirasi warga"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'Semua' | AspirationStatus)}
          className="px-3 py-2 text-xs bg-white border border-[#EFE8E2] rounded-xl focus:outline-none focus:border-[#EC6523]"
        >
          <option value="Semua">Semua Status</option>
          {ASPIRATION_STATUS_ORDER.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
        {selectedVisibleCitizens.length > 0 && (
          <button
            type="button"
            onClick={() => setSelectedKeys([])}
            className="text-xs font-medium text-[#6B7280] hover:text-[#1E1E24] hover:underline cursor-pointer self-start md:self-center"
          >
            Bersihkan ({selectedVisibleCitizens.length})
          </button>
        )}
      </div>

      {/* Mobile Card List */}
      <div className="md:hidden space-y-3">
        {filteredCitizens.length === 0 ? (
          <div className="bg-white border border-[#EFE8E2] rounded-xl px-4 py-10 text-center text-xs text-[#71717A]">
            Belum ada kontak warga yang cocok dengan filter ini.
          </div>
        ) : (
          filteredCitizens.map((c) => {
            const isSelected = selectedKeys.includes(c.key);
            const waUrl = c.normalizedPhone
              ? buildWhatsAppUrl(c.normalizedPhone, renderCitizenGreetingTemplate(message, c))
              : null;
            return (
              <div
                key={`mob-${c.key}`}
                className={`border rounded-xl p-4 space-y-3 ${
                  isSelected ? 'bg-[#FDF0E8]/45 border-[#F0C7AB]' : 'bg-white border-[#EFE8E2]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      aria-label={`Pilih warga ${c.name}`}
                      checked={isSelected}
                      onChange={() => toggleKey(c.key)}
                      className="mt-0.5 w-4 h-4 rounded border-[#D4C8BE] accent-[#EC6523] cursor-pointer shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1E1E24] truncate">{c.name}</p>
                      <p className="font-mono text-xs tabular-nums text-[#52525B]">{c.rawContact}</p>
                    </div>
                  </div>
                  <span className={`text-[11px] font-semibold shrink-0 ${getStatusToneClasses(c.latestStatus)}`}>
                    {c.latestStatus}
                  </span>
                </div>
                <div className="text-xs text-[#6B7280] pl-6 space-y-0.5">
                  <p>{c.regionName} · {c.aspirationCount} aspirasi</p>
                  <p className="font-mono text-[11px] tabular-nums">{c.latestTicket} · {c.latestCategory}</p>
                </div>
                <div className="pl-6 pt-2 border-t border-[#F3ECE6] flex items-center justify-between gap-2">
                  {waUrl ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => markOpened(c.key)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#16A34A] rounded-lg hover:bg-[#15803D]"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      {openedKeys.includes(c.key) ? 'Sudah Disapa' : 'Sapa WA'}
                    </a>
                  ) : (
                    <span className="text-[11px] text-[#991B1B]">Nomor tidak valid</span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white border border-[#EFE8E2] rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#EFE8E2] bg-[#FAF8F6] text-xs font-medium text-[#52525B]">
              <th className="w-10 px-4 py-3">
                <input
                  type="checkbox"
                  aria-label="Pilih semua warga"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAll}
                  className="w-4 h-4 rounded border-[#D4C8BE] accent-[#EC6523] cursor-pointer"
                />
              </th>
              <th className="px-4 py-3">Warga</th>
              <th className="px-4 py-3">Kontak</th>
              <th className="px-4 py-3">Wilayah</th>
              <th className="px-4 py-3">Aspirasi Terakhir</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFE8E2]">
            {filteredCitizens.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-xs text-[#71717A]">
                  <Users className="w-6 h-6 mx-auto mb-2 text-[#D4C8BE]" />
                  Belum ada kontak warga yang cocok dengan filter ini.
                </td>
              </tr>
            ) : (
              filteredCitizens.map((c) => {
                const isSelected = selectedKeys.includes(c.key);
                const opened = openedKeys.includes(c.key);
                const waUrl = c.normalizedPhone
                  ? buildWhatsAppUrl(c.normalizedPhone, renderCitizenGreetingTemplate(message, c))
                  : null;
                return (
                  <tr
                    key={c.key}
                    className={`hover:bg-[#FAF8F6]/70 ${isSelected ? 'bg-[#FDF0E8]/45' : ''}`}
                  >
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label={`Pilih warga ${c.name}`}
                        checked={isSelected}
                        onChange={() => toggleKey(c.key)}
                        className="w-4 h-4 rounded border-[#D4C8BE] accent-[#EC6523] cursor-pointer"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <span className="w-8 h-8 rounded-lg bg-[#FDF0E8] border border-[#F6DEC9] text-[#EC6523] text-xs font-bold flex items-center justify-center shrink-0">
                          {getVolunteerInitials(c.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="font-medium text-[#1E1E24] whitespace-nowrap">{c.name}</p>
                          <p className="text-[11px] text-[#6B7280]">
                            {c.aspirationCount} aspirasi tercatat
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-[#52525B] whitespace-nowrap">
                      {c.rawContact}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#52525B] whitespace-nowrap">
                      {c.regionName}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-medium text-[#1E1E24] truncate max-w-[230px]">{c.latestTitle}</p>
                      <p className="font-mono text-[11px] text-[#6B7280] tabular-nums">
                        {c.latestTicket} · {c.latestCategory}
                      </p>
                    </td>
                    <td className={`px-4 py-3 text-xs font-semibold whitespace-nowrap ${getStatusToneClasses(c.latestStatus)}`}>
                      {c.latestStatus}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {waUrl ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => markOpened(c.key)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                            opened
                              ? 'bg-[#DCFCE7] text-[#166534] border border-[#BBF7D0] hover:bg-[#BBF7D0]'
                              : 'bg-[#16A34A] text-white hover:bg-[#15803D]'
                          }`}
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          {opened ? 'Disapa' : 'Sapa WA'}
                        </a>
                      ) : (
                        <span className="text-[11px] text-[#991B1B]">Nomor tidak valid</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Tracked Bulk Greeting Queue Modal */}
      {queueOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Antrean Sapa Warga via WhatsApp"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setQueueOpen(false)}
        >
          <div
            className="bg-white border border-[#EFE8E2] rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 border-b border-[#EFE8E2] flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#1E1E24] flex items-center gap-2">
                  <span className="w-8 h-8 rounded-lg bg-[#DCFCE7] text-[#15803D] inline-flex items-center justify-center">
                    <MessageCircle className="w-4 h-4" />
                  </span>
                  Antrean Sapa Warga
                </h2>
                <p className="text-xs text-[#6B7280] mt-1">
                  {validTargets.length} warga siap disapa secara berurutan lewat WhatsApp resmi.
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup antrean sapa warga"
                onClick={() => setQueueOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#FDF0E8] text-[#52525B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <p className="font-semibold text-[#1E1E24]">Daftar Penerima</p>
                <span className="font-mono text-[#6B7280] tabular-nums">
                  {validTargets.filter((c) => openedKeys.includes(c.key)).length}/{validTargets.length} dibuka
                </span>
              </div>

              <div className="border border-[#EFE8E2] rounded-xl divide-y divide-[#EFE8E2]">
                {validTargets.map((c) => {
                  const opened = openedKeys.includes(c.key);
                  const waUrl = buildWhatsAppUrl(
                    c.normalizedPhone,
                    renderCitizenGreetingTemplate(message, c)
                  );
                  return (
                    <div
                      key={`q-${c.key}`}
                      className={`px-4 py-3 flex items-center justify-between gap-3 ${
                        opened ? 'bg-[#F0FDF4]/60' : 'bg-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#1E1E24] truncate">{c.name}</p>
                        <p className="text-[11px] text-[#6B7280] truncate">
                          <span className="font-mono tabular-nums">{c.normalizedPhone}</span> · {c.regionName} · {c.latestTicket}
                        </p>
                      </div>
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => markOpened(c.key)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg shrink-0 transition-colors ${
                            opened
                              ? 'bg-[#DCFCE7] text-[#166534] hover:bg-[#BBF7D0]'
                              : 'bg-[#16A34A] text-white hover:bg-[#15803D]'
                          }`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          {opened ? 'Dibuka' : 'Buka WA'}
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-[#EFE8E2] bg-[#FAF8F6] flex items-center justify-end">
              <button
                type="button"
                onClick={() => setQueueOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-[#1E1E24] bg-white border border-[#EFE8E2] rounded-lg hover:bg-[#FDF0E8] cursor-pointer"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
