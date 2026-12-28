import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { fetchBankContacts } from '../services/apiService';
import type { BankContactItem, BankContactSource, SiteConfig } from '../types';
import { buildCsvDocument, buildWhatsAppUrl } from '../utils/domain';

interface DashboardBankKontakTabProps {
  siteConfig: SiteConfig;
}

const SOURCE_OPTIONS: ('Semua' | BankContactSource)[] = [
  'Semua',
  'Relawan',
  'Kelompok Bantuan',
  'Masyarakat/Anggota',
  'Aspirasi',
];

const SOURCE_BADGE_CLASSES: Record<BankContactSource, string> = {
  Relawan: 'bg-[#FDF0E8] text-[#C2410C] border-[#F6DEC9]',
  'Kelompok Bantuan': 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
  'Masyarakat/Anggota': 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]',
  Aspirasi: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
};

const MESSAGE_PRESETS = [
  {
    id: 'silaturahmi',
    label: 'Silaturahmi',
    text: 'Halo {nama}, salam hangat dari Sekretariat {brand}. Terima kasih atas kebersamaan dan dukungan Anda di {wilayah}. Semoga sehat dan sejahtera selalu.',
  },
  {
    id: 'undangan',
    label: 'Undangan Kegiatan',
    text: 'Halo {nama} ({sumber}) di {wilayah}, kami mengundang Anda untuk hadir pada kegiatan silaturahmi & dialog warga bersama {brand}. Mohon konfirmasi kehadiran Anda. Terima kasih.',
  },
  {
    id: 'info_program',
    label: 'Info Program',
    text: 'Halo {nama} di {wilayah}, kami ingin menyampaikan kabar terbaru terkait program kemasyarakatan dari tim {brand}. Jika ada masukan, silakan balas pesan ini.',
  },
];

function renderBankTemplate(template: string, item: BankContactItem, brand: string): string {
  return template
    .replaceAll('{nama}', item.name.trim())
    .replaceAll('{wilayah}', (item.regionName || 'wilayah').trim())
    .replaceAll('{sumber}', item.source)
    .replaceAll('{brand}', brand);
}

export function DashboardBankKontakTab({ siteConfig }: DashboardBankKontakTabProps) {
  const [contacts, setContacts] = useState<BankContactItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [sourceFilter, setSourceFilter] = useState<'Semua' | BankContactSource>('Semua');
  const [regionFilter, setRegionFilter] = useState('Semua');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [queueOpen, setQueueOpen] = useState(false);
  const [message, setMessage] = useState(MESSAGE_PRESETS[0].text);
  const [openedIds, setOpenedIds] = useState<string[]>([]);
  const [copiedMode, setCopiedMode] = useState<'none' | 'numbers'>('none');

  const loadContacts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchBankContacts();
      setContacts(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data Bank Kontak.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  const regionOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of contacts) {
      if (c.regionName) set.add(c.regionName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [contacts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (sourceFilter !== 'Semua' && c.source !== sourceFilter) return false;
      if (regionFilter !== 'Semua' && c.regionName !== regionFilter) return false;
      if (q) {
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.normalizedPhone.includes(q) ||
          c.regionName.toLowerCase().includes(q) ||
          c.roleOrGroup.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [contacts, sourceFilter, regionFilter, search]);

  const selectedVisible = useMemo(
    () => filtered.filter((c) => selectedIds.includes(c.id)),
    [filtered, selectedIds]
  );

  const targets = selectedVisible.length > 0 ? selectedVisible : filtered;
  const validTargets = targets.filter((c) => Boolean(c.normalizedPhone) && c.consentContact);
  const allVisibleSelected =
    filtered.length > 0 && filtered.every((c) => selectedIds.includes(c.id));

  const counts = useMemo(() => {
    return {
      total: contacts.length,
      relawan: contacts.filter((c) => c.source === 'Relawan').length,
      kelompok: contacts.filter((c) => c.source === 'Kelompok Bantuan').length,
      masyarakat: contacts.filter((c) => c.source === 'Masyarakat/Anggota').length,
      aspirasi: contacts.filter((c) => c.source === 'Aspirasi').length,
      validWa: contacts.filter((c) => Boolean(c.normalizedPhone)).length,
    };
  }, [contacts]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    const visibleIds = filtered.map((c) => c.id);
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleExportCsv = () => {
    const csv = buildCsvDocument(
      ['Nama', 'Nomor HP/WA', 'Sumber Data', 'Wilayah', 'Peran / Kelompok', 'Alamat', 'Izin Dihubungi'],
      targets.map((c) => [
        c.name,
        c.normalizedPhone || c.phone,
        c.source,
        c.regionName,
        c.roleOrGroup,
        c.address || '',
        c.consentContact ? 'Ya' : 'Tidak',
      ])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bank-kontak-dapil.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopyNumbers = async () => {
    const nums = validTargets.map((c) => c.normalizedPhone).join(', ');
    if (!nums) return;
    await navigator.clipboard.writeText(nums);
    setCopiedMode('numbers');
    setTimeout(() => setCopiedMode('none'), 2000);
  };

  const markOpened = (id: string) => {
    setOpenedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#1E1E24]">
            Bank <span className="text-[#EC6523]">Kontak</span> Dapil
          </h1>
          <p className="mt-1 text-xs text-[#52525B]">
            Rekap kontak terpadu dari relawan, kelompok penerima bantuan, masyarakat/anggota, dan pelapor aspirasi untuk komunikasi berkelanjutan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadContacts}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1E1E24] bg-white border border-[#EFE8E2] rounded-xl hover:bg-[#FAF8F6] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
          <button
            type="button"
            disabled={targets.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#C2410C] bg-[#FDF0E8] border border-[#F6DEC9] rounded-xl hover:bg-[#FBE3D2] disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Ekspor CSV ({targets.length})
          </button>
          <button
            type="button"
            disabled={validTargets.length === 0}
            onClick={() => setQueueOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#16A34A] rounded-xl hover:bg-[#15803D] disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            WA Massal ({validTargets.length})
          </button>
        </div>
      </div>

      {/* Summary Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-[#EFE8E2] rounded-xl p-4">
          <p className="text-[11px] font-medium text-[#6B7280]">Total Kontak</p>
          <p className="mt-1 text-2xl font-bold text-[#1E1E24] tabular-nums">{counts.total}</p>
        </div>
        <div className="bg-white border border-[#EFE8E2] rounded-xl p-4">
          <p className="text-[11px] font-medium text-[#6B7280]">Relawan</p>
          <p className="mt-1 text-2xl font-bold text-[#EC6523] tabular-nums">{counts.relawan}</p>
        </div>
        <div className="bg-white border border-[#EFE8E2] rounded-xl p-4">
          <p className="text-[11px] font-medium text-[#6B7280]">Kelompok &amp; Warga</p>
          <p className="mt-1 text-2xl font-bold text-[#1D4ED8] tabular-nums">
            {counts.kelompok + counts.masyarakat}
          </p>
        </div>
        <div className="bg-white border border-[#EFE8E2] rounded-xl p-4">
          <p className="text-[11px] font-medium text-[#6B7280]">Aspirasi</p>
          <p className="mt-1 text-2xl font-bold text-[#047857] tabular-nums">{counts.aspirasi}</p>
        </div>
        <div className="bg-[#FDF0E8] border border-[#F6DEC9] rounded-xl p-4 col-span-2 lg:col-span-1">
          <p className="text-[11px] font-medium text-[#9A3412]">WA Valid</p>
          <p className="mt-1 text-2xl font-bold text-[#15803D] tabular-nums">{counts.validWa}</p>
        </div>
      </div>

      {/* Ethics & Consent Notice */}
      <div className="p-3.5 text-xs text-[#52525B] bg-[#FAF8F6] border border-[#EFE8E2] rounded-xl flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-[#EC6523] shrink-0 mt-0.5" />
        <p>
          NIK warga tidak ditampilkan di Bank Kontak ini. Hanya kontak dengan status <strong className="text-[#1E1E24]">Izin Dihubungi: Ya</strong> yang masuk ke antrean WA massal sesuai etika perlindungan data pribadi.
        </p>
      </div>

      {error && (
        <div className="p-3 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-xl">
          {error}
        </div>
      )}

      {/* Filter Bar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {SOURCE_OPTIONS.map((src) => {
            const count =
              src === 'Semua'
                ? contacts.length
                : contacts.filter((c) => c.source === src).length;
            const active = sourceFilter === src;
            return (
              <button
                key={src}
                type="button"
                onClick={() => setSourceFilter(src)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FDF0E8] border-[#EC6523] text-[#C2410C]'
                    : 'bg-white border-[#EFE8E2] text-[#52525B] hover:bg-[#FAF8F6]'
                }`}
              >
                {src} <span className="font-mono tabular-nums ml-1">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, nomor HP/WA, wilayah, atau kelompok..."
              className="w-full pl-9 pr-3.5 py-2 text-xs bg-white border border-[#EFE8E2] rounded-xl focus:outline-none focus:border-[#EC6523]"
            />
          </div>
          <select
            aria-label="Filter wilayah Bank Kontak"
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-[#EFE8E2] rounded-xl focus:outline-none focus:border-[#EC6523]"
          >
            <option value="Semua">Semua Wilayah</option>
            {regionOptions.map((reg) => (
              <option key={reg} value={reg}>
                {reg}
              </option>
            ))}
          </select>
          {selectedVisible.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-xs font-medium text-[#6B7280] hover:text-[#1E1E24] hover:underline cursor-pointer self-start sm:self-center"
            >
              Bersihkan ({selectedVisible.length})
            </button>
          )}
        </div>
      </div>

      {/* Mobile Card List */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="bg-white border border-[#EFE8E2] rounded-xl p-8 text-center text-xs text-[#6B7280]">
            Memuat data kontak...
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white border border-[#EFE8E2] rounded-xl p-8 text-center text-xs text-[#6B7280]">
            Belum ada kontak yang sesuai filter ini.
          </div>
        ) : (
          filtered.map((c) => {
            const isSelected = selectedIds.includes(c.id);
            const waUrl = c.normalizedPhone
              ? buildWhatsAppUrl(c.normalizedPhone, renderBankTemplate(message, c, siteConfig.brandWordmark))
              : null;
            return (
              <div
                key={`mob-${c.id}`}
                className={`border rounded-xl p-4 space-y-2.5 ${
                  isSelected ? 'bg-[#FDF0E8]/45 border-[#F0C7AB]' : 'bg-white border-[#EFE8E2]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      aria-label={`Pilih kontak ${c.name}`}
                      checked={isSelected}
                      onChange={() => toggleSelect(c.id)}
                      className="mt-0.5 w-4 h-4 accent-[#EC6523] shrink-0 cursor-pointer"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1E1E24] truncate">{c.name}</p>
                      <p className="font-mono text-xs tabular-nums text-[#52525B]">{c.phone || 'Belum ada nomor'}</p>
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 text-[10px] font-semibold rounded border shrink-0 ${SOURCE_BADGE_CLASSES[c.source]}`}>
                    {c.source}
                  </span>
                </div>
                <div className="pl-6 text-xs text-[#6B7280] space-y-0.5">
                  <p>{c.regionName} · {c.roleOrGroup}</p>
                  {c.address && <p>{c.address}</p>}
                </div>
                <div className="pl-6 pt-2 border-t border-[#F3ECE6] flex items-center justify-between">
                  <span className="text-[11px] text-[#6B7280]">
                    Izin: {c.consentContact ? 'Ya' : 'Tidak'}
                  </span>
                  {waUrl && c.consentContact ? (
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#16A34A] rounded-lg hover:bg-[#15803D]"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WA
                    </a>
                  ) : (
                    <span className="text-[11px] text-[#991B1B]">
                      {!c.consentContact ? 'Tidak diizinkan' : 'Nomor kosong/tidak valid'}
                    </span>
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
                  aria-label="Pilih semua kontak"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAll}
                  className="w-4 h-4 accent-[#EC6523] cursor-pointer"
                />
              </th>
              <th className="px-4 py-3">Nama</th>
              <th className="px-4 py-3">No. HP / WA</th>
              <th className="px-4 py-3">Sumber</th>
              <th className="px-4 py-3">Wilayah</th>
              <th className="px-4 py-3">Peran / Kelompok</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFE8E2]">
            {loading ? (
              <tr><td colSpan={7} className="px-4 py-10 text-center text-xs text-[#6B7280]">Memuat data kontak...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-10 text-center text-xs text-[#6B7280]">Belum ada kontak yang sesuai filter ini.</td></tr>
            ) : (
              filtered.map((c) => {
                const isSelected = selectedIds.includes(c.id);
                const waUrl = c.normalizedPhone
                  ? buildWhatsAppUrl(c.normalizedPhone, renderBankTemplate(message, c, siteConfig.brandWordmark))
                  : null;
                return (
                  <tr
                    key={c.id}
                    className={`hover:bg-[#FAF8F6]/70 ${isSelected ? 'bg-[#FDF0E8]/45' : ''}`}
                  >
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label={`Pilih kontak ${c.name}`}
                        checked={isSelected}
                        onChange={() => toggleSelect(c.id)}
                        className="w-4 h-4 accent-[#EC6523] cursor-pointer"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#1E1E24]">{c.name}</p>
                      {c.address && <p className="text-[11px] text-[#6B7280]">{c.address}</p>}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-[#52525B] whitespace-nowrap">
                      {c.phone || <span className="text-[#991B1B]">Belum diisi</span>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`inline-block px-2 py-0.5 text-[11px] font-medium rounded border ${SOURCE_BADGE_CLASSES[c.source]}`}>
                        {c.source}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#52525B] whitespace-nowrap">{c.regionName}</td>
                    <td className="px-4 py-3 text-xs text-[#52525B]">{c.roleOrGroup}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {waUrl && c.consentContact ? (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#166534] bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg hover:bg-[#BBF7D0]"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          WA
                        </a>
                      ) : (
                        <span className="text-[11px] text-[#991B1B]">
                          {!c.consentContact ? 'Tanpa izin' : 'Tidak valid'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Tracked WA Queue Modal */}
      {queueOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Antrean WA Massal Bank Kontak"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setQueueOpen(false)}
        >
          <div
            className="bg-white border border-[#EFE8E2] rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 border-b border-[#EFE8E2] flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#1E1E24] flex items-center gap-2">
                  <span className="w-8 h-8 rounded-lg bg-[#DCFCE7] text-[#15803D] inline-flex items-center justify-center">
                    <MessageCircle className="w-4 h-4" />
                  </span>
                  Kirim WA Massal — Bank Kontak
                </h2>
                <p className="text-xs text-[#6B7280] mt-1">
                  {validTargets.length} kontak valid dengan izin dihubungi siap menerima pesan melalui <span className="font-mono">wa.me</span>.
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup WA massal bank kontak"
                onClick={() => setQueueOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[#FDF0E8] text-[#52525B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
              <div className="flex flex-wrap gap-2">
                {MESSAGE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setMessage(p.text)}
                    className="px-3 py-1.5 text-xs font-medium text-[#C2410C] bg-[#FDF0E8] border border-[#F6DEC9] rounded-lg hover:bg-[#FBE3D2] cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleCopyNumbers}
                  className="ml-auto inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#1E1E24] bg-white border border-[#EFE8E2] rounded-lg hover:bg-[#FAF8F6] cursor-pointer"
                >
                  {copiedMode === 'numbers' ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedMode === 'numbers' ? 'Nomor Tersalin' : 'Salin Nomor'}
                </button>
              </div>

              <textarea
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-xl focus:outline-none focus:border-[#16A34A]"
              />

              <div className="border border-[#EFE8E2] rounded-xl divide-y divide-[#EFE8E2] max-h-[240px] overflow-y-auto">
                {validTargets.map((c) => {
                  const opened = openedIds.includes(c.id);
                  const waUrl = buildWhatsAppUrl(
                    c.normalizedPhone,
                    renderBankTemplate(message, c, siteConfig.brandWordmark)
                  );
                  return (
                    <div
                      key={`q-${c.id}`}
                      className={`px-4 py-3 flex items-center justify-between gap-3 ${opened ? 'bg-[#F0FDF4]/60' : 'bg-white'}`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#1E1E24] truncate">{c.name}</p>
                        <p className="text-[11px] text-[#6B7280] truncate">
                          <span className="font-mono tabular-nums">{c.normalizedPhone}</span> · {c.source} · {c.regionName}
                        </p>
                      </div>
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => markOpened(c.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg shrink-0 ${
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

            <div className="px-6 py-3.5 border-t border-[#EFE8E2] bg-[#FAF8F6] flex justify-end">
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
