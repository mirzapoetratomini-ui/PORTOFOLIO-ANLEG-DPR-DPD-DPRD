import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  Check,
  Code2,
  Copy,
  Download,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import {
  checkV1Health,
  createApiKey,
  deleteApiKey,
  fetchApiKeys,
  toggleApiKey,
} from '../services/apiService';
import type { ApiKeyRecord, ApiKeyScope, SiteConfig, StaffRole } from '../types';
import { formatDateId, ROLE_LABELS } from '../utils/domain';

interface DashboardApiTabProps {
  siteConfig: SiteConfig;
}

const SCOPE_OPTIONS: { id: ApiKeyScope; label: string; desc: string }[] = [
  { id: 'read:public', label: 'Baca Publik', desc: 'Portofolio, jadwal reses, dan berita' },
  { id: 'read:dashboard', label: 'Baca Dashboard', desc: 'Ringkasan, aspirasi, kunjungan, relawan, dan program' },
  { id: 'write:aspirations', label: 'Ubah Aspirasi', desc: 'Perbarui status & catatan tindak lanjut aspirasi' },
  { id: 'write:visits', label: 'Catat Kunjungan', desc: 'Tambah laporan kunjungan lapangan & reses' },
  { id: 'write:volunteers', label: 'Kelola Relawan', desc: 'Setujui atau nonaktifkan data relawan' },
  { id: 'write:bantuan', label: 'Kelola Bantuan', desc: 'Tambah kelompok & anggota penerima bantuan' },
  { id: 'read:contacts', label: 'Baca Bank Kontak', desc: 'Kontak terpadu (tanpa NIK) khusus Admin/Dewan' },
  { id: 'write:news', label: 'Kelola Berita', desc: 'Terbitkan berita & jalankan scraper Nasional/Lokal' },
];

const ENDPOINT_GROUPS = [
  {
    title: 'Publik (Aplikasi Warga)',
    items: [
      { method: 'GET', path: '/api/v1/health', desc: 'Cek status server & database' },
      { method: 'GET', path: '/api/v1/public/portfolio', desc: 'Profil dewan, wilayah, janji, jadwal, dan berita (?scope=Caleg|Nasional|Lokal)' },
      { method: 'POST', path: '/api/v1/public/aspirations', desc: 'Kirim aspirasi warga & terima nomor tiket' },
      { method: 'POST', path: '/api/v1/public/tickets/check', desc: 'Lacak status tiket aspirasi warga' },
      { method: 'POST', path: '/api/v1/public/volunteers', desc: 'Pendaftaran relawan baru dari HP' },
    ],
  },
  {
    title: 'Autentikasi Staf Android',
    items: [
      { method: 'POST', path: '/api/v1/auth/login', desc: 'Login staf internal (email & kata sandi) → Bearer token' },
      { method: 'GET', path: '/api/v1/auth/me', desc: 'Ambil profil pengguna aktif / informasi API key' },
      { method: 'POST', path: '/api/v1/auth/logout', desc: 'Akhiri sesi Bearer token' },
    ],
  },
  {
    title: 'Operasional Admin & Lapangan',
    items: [
      { method: 'GET', path: '/api/v1/admin/summary', desc: 'Ringkasan KPI untuk layar utama Android' },
      { method: 'GET', path: '/api/v1/admin/regions', desc: 'Daftar hierarki wilayah dapil' },
      { method: 'GET / PATCH', path: '/api/v1/admin/aspirations', desc: 'Daftar aspirasi & ubah status (/aspirations/{id})' },
      { method: 'GET / POST', path: '/api/v1/admin/visits', desc: 'Daftar dan input kunjungan / reses lapangan' },
      { method: 'GET / PATCH', path: '/api/v1/admin/volunteers', desc: 'Daftar dan verifikasi relawan (/volunteers/{id})' },
      { method: 'GET / POST', path: '/api/v1/admin/groups', desc: 'Kelompok penerima & anggota (/groups/{id}/members)' },
      { method: 'GET', path: '/api/v1/admin/programs', desc: 'Daftar program bantuan & penyaluran (/assistances)' },
      { method: 'GET', path: '/api/v1/admin/contacts', desc: 'Bank Kontak terpadu (tanpa NIK)' },
      { method: 'GET / POST', path: '/api/v1/admin/posts', desc: 'Berita & konten portal' },
      { method: 'POST', path: '/api/v1/admin/news/scrape', desc: 'Scrape berita Nasional / Lokal dari tautan' },
      { method: 'GET', path: '/api/v1/admin/audit-logs', desc: 'Riwayat aktivitas admin' },
    ],
  },
];

export function DashboardApiTab({ siteConfig }: DashboardApiTabProps) {
  const [keys, setKeys] = useState<ApiKeyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Health check
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [healthInfo, setHealthInfo] = useState<{
    ok: boolean;
    version: string;
    dbEngine: string;
    timestamp: string;
  } | null>(null);

  // Form create API key
  const [keyName, setKeyName] = useState('');
  const [roleBinding, setRoleBinding] = useState<StaffRole>('koordinator_wilayah');
  const [expiresDays, setExpiresDays] = useState('90');
  const [selectedScopes, setSelectedScopes] = useState<ApiKeyScope[]>([
    'read:public',
    'read:dashboard',
    'write:visits',
  ]);
  const [creating, setCreating] = useState(false);
  const [revealedKey, setRevealedKey] = useState<{ name: string; rawKey: string } | null>(null);

  // Snippet state
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [snippetTab, setSnippetTab] = useState<'kotlin' | 'curl' | 'flutter'>('kotlin');

  const baseUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/v1` : 'https://domain-anda.id/api/v1';

  const loadKeys = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const list = await fetchApiKeys();
      setKeys(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat daftar kunci API.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      setBanner('Gagal menyalin otomatis. Silakan tandai dan salin teks secara manual.');
    }
  };

  const handleHealthCheck = async () => {
    setCheckingHealth(true);
    setErrorMsg('');
    try {
      const res = await checkV1Health();
      setHealthInfo(res);
      setBanner(`API Android v${res.version} aktif dan terhubung ke ${res.dbEngine === 'mysql' ? 'MySQL' : 'SQL Lokal'}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memeriksa status API.');
    } finally {
      setCheckingHealth(false);
    }
  };

  const toggleScope = (scope: ApiKeyScope) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleCreateKey = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setBanner('');
    if (keyName.trim().length < 3) {
      setErrorMsg('Nama kunci API minimal 3 karakter.');
      return;
    }
    if (selectedScopes.length === 0) {
      setErrorMsg('Pilih minimal satu izin akses (scope).');
      return;
    }
    setCreating(true);
    try {
      const res = await createApiKey({
        name: keyName.trim(),
        roleBinding,
        scopes: selectedScopes,
        expiresDays: Number(expiresDays) || 0,
      });
      setRevealedKey({ name: res.record.name, rawKey: res.apiKey });
      setKeyName('');
      await loadKeys();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat kunci API baru.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (item: ApiKeyRecord) => {
    try {
      await toggleApiKey(item.id, !item.active);
      setBanner(`Kunci API "${item.name}" ${!item.active ? 'diaktifkan kembali' : 'dinonaktifkan'}.`);
      await loadKeys();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui status kunci API.');
    }
  };

  const handleDelete = async (item: ApiKeyRecord) => {
    try {
      await deleteApiKey(item.id);
      setBanner(`Kunci API "${item.name}" berhasil dihapus.`);
      await loadKeys();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus kunci API.');
    }
  };

  const kotlinSnippet = `// Retrofit Interface — Kotlin Android
interface PortalDewanApi {
    @GET("public/portfolio")
    suspend fun getPortfolio(@Query("scope") scope: String? = null): PortfolioResponse

    @POST("auth/login")
    suspend fun login(@Body body: LoginRequest): LoginResponse

    @GET("admin/summary")
    suspend fun getSummary(
        @Header("Authorization") bearer: String? = null,
        @Header("X-API-Key") apiKey: String? = null
    ): SummaryResponse

    @GET("admin/aspirations")
    suspend fun getAspirations(
        @Header("Authorization") bearer: String,
        @Query("status") status: String? = null
    ): AspirationsResponse
}

val retrofit = Retrofit.Builder()
    .baseUrl("${baseUrl}/")
    .addConverterFactory(GsonConverterFactory.create())
    .build()`;

  const curlSnippet = `# 1) Cek status server & database
curl -s "${baseUrl}/health"

# 2) Login staf internal (mendapat Bearer token)
curl -s -X POST "${baseUrl}/auth/login" \\
  -H "Content-Type: application/json" \\
  -d '{"email":"admin@contoh.id","password":"KATASANDI_ANDA"}'

# 3) Akses ringkasan dashboard memakai X-API-Key Android
curl -s "${baseUrl}/admin/summary" \\
  -H "X-API-Key: pad_live_TEMPEL_KUNCI_ANDA"`;

  const flutterSnippet = `// Dart / Flutter (package:http)
import 'dart:convert';
import 'package:http/http.dart' as http;

const baseUrl = '${baseUrl}';

Future<Map<String, dynamic>> fetchSummary(String apiKey) async {
  final res = await http.get(
    Uri.parse('\$baseUrl/admin/summary'),
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': apiKey,
    },
  );
  if (res.statusCode != 200) throw Exception('Gagal memuat data');
  return jsonDecode(res.body) as Map<String, dynamic>;
}`;

  const activeSnippet =
    snippetTab === 'kotlin' ? kotlinSnippet : snippetTab === 'curl' ? curlSnippet : flutterSnippet;

  const getMethodTone = (method: string) => {
    if (method.includes('POST')) return 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]';
    if (method.includes('PATCH')) return 'bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA]';
    return 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#1E1E24] flex items-center gap-2">
            <Smartphone className="w-6 h-6 text-[#EC6523]" />
            API Aplikasi Android
          </h1>
          <p className="mt-1 text-xs text-[#52525B]">
            Hubungkan aplikasi Android ({siteConfig.brandWordmark}) menggunakan REST API v1, spesifikasi OpenAPI, dan kunci akses terbatas.
          </p>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleHealthCheck}
            disabled={checkingHealth}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1E1E24] bg-white border border-[#EFE8E2] rounded-xl hover:bg-[#FDF0E8] disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Activity className={`w-3.5 h-3.5 text-[#16A34A] ${checkingHealth ? 'animate-pulse' : ''}`} />
            {checkingHealth ? 'Memeriksa...' : 'Cek Status API'}
          </button>
          <a
            href="/api/v1/openapi.json"
            download="portal-dewan-openapi.json"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#EC6523] rounded-xl hover:bg-[#D4551A] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh OpenAPI JSON
          </a>
        </div>
      </div>

      {banner && (
        <div className="p-3.5 text-xs text-[#14532D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl flex items-center justify-between gap-3">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner('')} className="text-[#166534] hover:underline cursor-pointer">
            Tutup
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-xl flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} className="text-[#991B1B] hover:underline cursor-pointer">
            Tutup
          </button>
        </div>
      )}

      {/* Base URL & Health Card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-[#EFE8E2] rounded-2xl p-5 space-y-2.5">
          <p className="text-xs font-semibold text-[#52525B]">Base URL API v1</p>
          <div className="flex items-center gap-2 bg-[#FAF8F6] border border-[#EFE8E2] rounded-xl px-3.5 py-2.5">
            <code className="font-mono text-xs sm:text-sm text-[#1E1E24] truncate flex-1">{baseUrl}</code>
            <button
              type="button"
              onClick={() => handleCopy('base-url', baseUrl)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#C2410C] bg-[#FDF0E8] rounded-lg hover:bg-[#FBE3D2] cursor-pointer shrink-0"
            >
              {copiedId === 'base-url' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedId === 'base-url' ? 'Tersalin' : 'Salin'}
            </button>
          </div>
          <p className="text-[11px] text-[#6B7280]">
            Mendukung autentikasi ganda: <strong>Authorization: Bearer &lt;token&gt;</strong> (dari login staf) atau header <strong>X-API-Key: pad_live_...</strong>.
          </p>
        </div>

        <div className="bg-[#FDF0E8] border border-[#F6DEC9] rounded-2xl p-5 flex flex-col justify-between gap-2">
          <div className="flex items-center gap-2 text-[#C2410C]">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <p className="text-xs font-bold">Keamanan Koneksi Android</p>
          </div>
          <p className="text-xs text-[#52525B] leading-relaxed">
            Kunci API disimpan terenkripsi satu arah. Hanya Admin yang dapat membuat, menonaktifkan, atau menghapus kunci.
          </p>
          {healthInfo && (
            <p className="text-[11px] font-mono text-[#14532D] pt-1 border-t border-[#F2D5BE]">
              v{healthInfo.version} · {healthInfo.dbEngine === 'mysql' ? 'MySQL' : 'SQL Lokal'} · Aktif
            </p>
          )}
        </div>
      </div>

      {/* Create API Key Form */}
      <form onSubmit={handleCreateKey} className="bg-white border border-[#EFE8E2] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[#EC6523]" />
          <h2 className="font-display text-lg font-bold text-[#1E1E24]">Buat Kunci API Android Baru</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#52525B] mb-1">Nama Aplikasi / Perangkat</label>
            <input
              required
              type="text"
              placeholder="cth: Aplikasi Koordinator Dapil"
              value={keyName}
              onChange={(e) => setKeyName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-xl focus:outline-none focus:border-[#EC6523]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#52525B] mb-1">Batasan Peran Akses</label>
            <select
              value={roleBinding}
              onChange={(e) => setRoleBinding(e.target.value as StaffRole)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-xl focus:outline-none focus:border-[#EC6523]"
            >
              <option value="relawan_lapangan">Relawan Lapangan</option>
              <option value="koordinator_wilayah">Koordinator Wilayah</option>
              <option value="tenaga_ahli">Tenaga Ahli</option>
              <option value="anggota_dewan">Anggota Dewan</option>
              <option value="admin">Admin Penuh</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#52525B] mb-1">Masa Berlaku</label>
            <select
              value={expiresDays}
              onChange={(e) => setExpiresDays(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-xl focus:outline-none focus:border-[#EC6523]"
            >
              <option value="30">30 Hari</option>
              <option value="90">90 Hari</option>
              <option value="180">180 Hari</option>
              <option value="365">1 Tahun</option>
              <option value="0">Tanpa Kedaluwarsa</option>
            </select>
          </div>
        </div>

        <div>
          <p className="text-xs font-medium text-[#52525B] mb-2">Pilih Izin Akses (Scope)</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {SCOPE_OPTIONS.map((scope) => {
              const checked = selectedScopes.includes(scope.id);
              return (
                <label
                  key={scope.id}
                  className={`flex items-start gap-2.5 p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                    checked
                      ? 'bg-[#FDF0E8]/70 border-[#EC6523]'
                      : 'bg-[#FAF8F6] border-[#EFE8E2] hover:bg-white'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleScope(scope.id)}
                    className="mt-0.5 w-4 h-4 accent-[#EC6523] shrink-0"
                  />
                  <span>
                    <span className="block font-semibold text-[#1E1E24]">{scope.label}</span>
                    <span className="block text-[11px] text-[#6B7280] mt-0.5">{scope.desc}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#EC6523] rounded-xl hover:bg-[#D4551A] disabled:opacity-60 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {creating ? 'Membuat Kunci...' : 'Buat Kunci API'}
        </button>
      </form>

      {/* Existing API Keys */}
      <div className="bg-white border border-[#EFE8E2] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EFE8E2] flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-[#1E1E24]">Daftar Kunci API Aktif</h2>
          <button
            type="button"
            onClick={() => void loadKeys()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52525B] hover:text-[#1E1E24] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-[#71717A]">Memuat daftar kunci API...</div>
        ) : keys.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#71717A]">
            Belum ada kunci API dibuat. Gunakan formulir di atas untuk membuat kunci bagi aplikasi Android.
          </div>
        ) : (
          <div className="divide-y divide-[#EFE8E2]">
            {keys.map((item) => (
              <div key={item.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-[#1E1E24]">{item.name}</p>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${
                        item.active
                          ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                          : 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                      }`}
                    >
                      {item.active ? 'Aktif' : 'Nonaktif'}
                    </span>
                    <span className="px-2 py-0.5 text-[10px] font-medium bg-[#FAF8F6] border border-[#EFE8E2] rounded text-[#52525B]">
                      {ROLE_LABELS[item.roleBinding] || item.roleBinding}
                    </span>
                  </div>
                  <p className="font-mono text-xs text-[#52525B]">
                    {item.keyPrefix}••••••••••••••••
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.scopes.map((sc) => (
                      <span
                        key={sc}
                        className="px-2 py-0.5 text-[10px] font-mono bg-[#FDF0E8] text-[#C2410C] rounded"
                      >
                        {sc}
                      </span>
                    ))}
                  </div>
                  <p className="text-[11px] text-[#71717A]">
                    Dibuat {formatDateId(item.createdAt)}
                    {item.expiresAt ? ` · Kedaluwarsa ${formatDateId(item.expiresAt)}` : ' · Tanpa batas waktu'}
                    {item.lastUsedAt ? ` · Terakhir dipakai ${formatDateId(item.lastUsedAt)}` : ' · Belum pernah dipakai'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(item)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                      item.active
                        ? 'text-[#9A3412] bg-[#FFF7ED] border-[#FED7AA] hover:bg-[#FFEDD5]'
                        : 'text-[#166534] bg-[#F0FDF4] border-[#BBF7D0] hover:bg-[#DCFCE7]'
                    }`}
                  >
                    {item.active ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Hapus kunci ${item.name}`}
                    onClick={() => void handleDelete(item)}
                    className="p-2 text-[#991B1B] hover:bg-[#FEF2F2] rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Code Snippets for Android / cURL / Flutter */}
      <div className="bg-white border border-[#EFE8E2] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EFE8E2] flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-[#1E1E24] flex items-center gap-2">
            <Code2 className="w-4 h-4 text-[#EC6523]" />
            Contoh Integrasi Cepat
          </h2>
          <div className="flex items-center gap-1 bg-[#FAF8F6] p-1 rounded-xl border border-[#EFE8E2]">
            {(
              [
                { id: 'kotlin', label: 'Kotlin (Retrofit)' },
                { id: 'flutter', label: 'Flutter' },
                { id: 'curl', label: 'cURL' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSnippetTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  snippetTab === tab.id
                    ? 'bg-[#EC6523] text-white'
                    : 'text-[#52525B] hover:text-[#1E1E24]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        <div className="relative p-4 sm:p-5 bg-[#1E1E24] text-[#F9FAFB]">
          <button
            type="button"
            onClick={() => void handleCopy('snippet', activeSnippet)}
            className="absolute top-3 right-3 inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-white/10 hover:bg-white/20 text-white rounded-lg cursor-pointer"
          >
            {copiedId === 'snippet' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedId === 'snippet' ? 'Tersalin' : 'Salin Kode'}
          </button>
          <pre className="font-mono text-xs leading-relaxed overflow-x-auto pr-20">{activeSnippet}</pre>
        </div>
      </div>

      {/* Endpoint Catalog */}
      <div className="space-y-4">
        <h2 className="font-display text-lg font-bold text-[#1E1E24]">Katalog Endpoint REST API v1</h2>
        <div className="grid grid-cols-1 gap-4">
          {ENDPOINT_GROUPS.map((group) => (
            <div key={group.title} className="bg-white border border-[#EFE8E2] rounded-2xl overflow-hidden">
              <div className="px-5 py-3 bg-[#FAF8F6] border-b border-[#EFE8E2]">
                <h3 className="text-xs font-bold text-[#1E1E24]">{group.title}</h3>
              </div>
              <div className="divide-y divide-[#EFE8E2]">
                {group.items.map((ep) => (
                  <div
                    key={`${ep.method}-${ep.path}`}
                    className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className={`px-2 py-0.5 text-[10px] font-mono font-bold rounded border shrink-0 ${getMethodTone(ep.method)}`}>
                        {ep.method}
                      </span>
                      <code className="font-mono text-[#1E1E24] break-all">{ep.path}</code>
                    </div>
                    <span className="text-[#6B7280] sm:text-right">{ep.desc}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* One-time API Key Reveal Modal */}
      {revealedKey && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-[#EFE8E2] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[#1E1E24]">Kunci API Berhasil Dibuat</h3>
                <p className="text-xs text-[#6B7280] mt-0.5">{revealedKey.name}</p>
              </div>
              <button
                type="button"
                aria-label="Tutup jendela kunci API"
                onClick={() => setRevealedKey(null)}
                className="p-1.5 rounded-lg hover:bg-[#FDF0E8] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 text-xs text-[#9A3412] bg-[#FFF7ED] border border-[#FED7AA] rounded-xl leading-relaxed">
              Simpan kunci ini sekarang. Demi keamanan, kunci lengkap <strong>hanya ditampilkan satu kali</strong> dan tidak dapat dilihat lagi setelah jendela ini ditutup.
            </div>

            <div className="flex items-center gap-2 bg-[#FAF8F6] border border-[#EFE8E2] rounded-xl px-3 py-2.5">
              <code className="font-mono text-xs text-[#1E1E24] break-all flex-1">{revealedKey.rawKey}</code>
              <button
                type="button"
                onClick={() => void handleCopy('revealed', revealedKey.rawKey)}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#EC6523] rounded-lg hover:bg-[#D4551A] cursor-pointer shrink-0"
              >
                {copiedId === 'revealed' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedId === 'revealed' ? 'Disalin' : 'Salin'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setRevealedKey(null)}
              className="w-full py-2.5 text-xs font-semibold text-[#1E1E24] bg-[#FAF8F6] border border-[#EFE8E2] rounded-xl hover:bg-[#FDF0E8] cursor-pointer"
            >
              Saya Sudah Menyimpan Kunci Ini
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
