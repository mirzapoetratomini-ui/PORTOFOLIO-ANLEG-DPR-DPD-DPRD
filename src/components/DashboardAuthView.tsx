import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Database, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import {
  fetchAuthStatus,
  loginWithPassword,
  setupInitialAdmin,
  type SessionUser,
} from '../services/apiService';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '../utils/domain';
import type { StaffRole } from '../types';

interface DashboardAuthViewProps {
  onBackToPublic: () => void;
  onAuthenticated: (user: SessionUser, dbEngine: 'mysql' | 'sqlite') => void;
}

const ROLE_ORDER: StaffRole[] = [
  'anggota_dewan',
  'admin',
  'tenaga_ahli',
  'koordinator_wilayah',
  'relawan_lapangan',
];

export function DashboardAuthView({
  onBackToPublic,
  onAuthenticated,
}: DashboardAuthViewProps) {
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [dbEngine, setDbEngine] = useState<'mysql' | 'sqlite'>('sqlite');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const status = await fetchAuthStatus();
        if (!active) return;
        setNeedsSetup(status.needsSetup);
        setDbEngine(status.dbEngine);
      } catch {
        if (!active) return;
        setError('Tidak dapat terhubung ke server autentikasi.');
      } finally {
        if (active) setCheckingStatus(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Masukkan alamat email yang valid.');
      return;
    }

    if (needsSetup) {
      if (name.trim().length < 2) {
        setError('Nama lengkap minimal 2 karakter.');
        return;
      }
      if (password.length < 8) {
        setError('Kata sandi Admin minimal 8 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Konfirmasi kata sandi tidak cocok.');
        return;
      }
      setLoading(true);
      try {
        const res = await setupInitialAdmin({ name: name.trim(), email: cleanEmail, password });
        onAuthenticated(res.user, res.dbEngine);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal membuat akun Admin.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!password) {
      setError('Masukkan kata sandi Anda.');
      return;
    }

    setLoading(true);
    try {
      const res = await loginWithPassword(cleanEmail, password);
      onAuthenticated(res.user, res.dbEngine);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Email atau kata sandi tidak sesuai.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <header className="border-b border-[#F3ECE6] bg-white">
        <div className="max-w-[1100px] mx-auto px-6 h-16 flex items-center justify-between">
          <button
            type="button"
            onClick={onBackToPublic}
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#4B5563] hover:text-[#EC6523] transition-colors whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            Kembali ke Website Publik
          </button>
          <span className="hidden sm:inline text-xs text-[#6B7280] whitespace-nowrap">
            Akses Internal Sekretariat
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="max-w-[960px] w-full grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-5 bg-white border border-[#F3ECE6] shadow-[0_12px_32px_rgba(30,30,36,0.06)] rounded-2xl p-8 flex flex-col justify-center">
            <div className="w-11 h-11 rounded-xl bg-[#FDF0E8] flex items-center justify-center text-[#EC6523]">
              <ShieldCheck className="w-5 h-5" />
            </div>

            {checkingStatus ? (
              <p className="mt-6 text-sm text-[#6B7280]">Memeriksa kesiapan server autentikasi...</p>
            ) : (
              <div>
                <h1 className="mt-5 text-3xl font-bold text-[#1E1E24] leading-tight">
                  {needsSetup ? (
                    <>
                      Buat Akun <span className="text-[#EC6523]">Admin</span> Pertama
                    </>
                  ) : (
                    <>
                      Masuk Dashboard <span className="text-[#EC6523]">Internal</span>
                    </>
                  )}
                </h1>
                <p className="mt-2.5 text-sm text-[#6B7280] leading-relaxed">
                  {needsSetup
                    ? 'Tentukan email dan kata sandi Admin utama untuk pertama kali. Pengaturan ini otomatis terkunci setelah disimpan.'
                    : 'Masukkan email dan kata sandi akun tim yang tersimpan aman pada database aplikasi ini.'}
                </p>

                {error && (
                  <div
                    role="alert"
                    className="mt-4 p-3 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg"
                  >
                    {error}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="mt-5 space-y-3.5" noValidate>
                  {needsSetup && (
                    <div>
                      <label htmlFor="auth-name" className="block text-xs font-semibold text-[#1E1E24] mb-1">
                        Nama Lengkap Admin
                      </label>
                      <input
                        id="auth-name"
                        type="text"
                        autoComplete="name"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Contoh: Administrator Sekretariat"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523] focus:bg-white transition-colors"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="auth-email" className="block text-xs font-semibold text-[#1E1E24] mb-1">
                      Alamat Email
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@instansi.id"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523] focus:bg-white transition-colors"
                    />
                  </div>

                  <div>
                    <label htmlFor="auth-password" className="block text-xs font-semibold text-[#1E1E24] mb-1">
                      Kata Sandi
                    </label>
                    <div className="relative">
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={needsSetup ? 'new-password' : 'current-password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={needsSetup ? 'Minimal 8 karakter' : 'Masukkan kata sandi'}
                        className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523] focus:bg-white transition-colors"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B7280] hover:text-[#1E1E24] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {needsSetup && (
                    <div>
                      <label htmlFor="auth-confirm-password" className="block text-xs font-semibold text-[#1E1E24] mb-1">
                        Konfirmasi Kata Sandi
                      </label>
                      <input
                        id="auth-confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Ulangi kata sandi"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523] focus:bg-white transition-colors"
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#EC6523] rounded-md shadow-[0_6px_18px_rgba(236,101,35,0.28)] hover:bg-[#D4551A] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {loading
                      ? 'Memproses...'
                      : needsSetup
                        ? 'Simpan Akun Admin & Masuk'
                        : 'Masuk ke Dashboard'}
                  </button>
                </form>

                <div className="mt-5 pt-4 border-t border-[#F3ECE6] flex items-center gap-2 text-[11px] text-[#6B7280]">
                  <Database className="w-3.5 h-3.5 text-[#EC6523] shrink-0" />
                  <span>
                    {dbEngine === 'mysql'
                      ? 'Terhubung ke database MySQL.'
                      : 'Kata sandi dienkripsi dengan scrypt di database SQL lokal (siap dihubungkan ke MySQL lewat pengaturan env).'}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-[#FDF0E8] border border-[#F6DEC9] rounded-2xl p-8 flex flex-col justify-center">
            <h2 className="text-xl font-bold text-[#1E1E24]">
              Tingkatan Hak <span className="text-[#EC6523]">Akses</span> Internal
            </h2>
            <dl className="mt-5 divide-y divide-[#F0D5C1]">
              {ROLE_ORDER.map((r) => (
                <div key={r} className="py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <dt className="sm:col-span-4 text-sm font-semibold text-[#1E1E24]">
                    {ROLE_LABELS[r]}
                  </dt>
                  <dd className="sm:col-span-8 text-xs text-[#4B5563] leading-relaxed">
                    {ROLE_DESCRIPTIONS[r]}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-5 pt-4 border-t border-[#F0D5C1] text-xs text-[#6B7280] leading-relaxed">
              Akun tim tambahan dibuat langsung oleh Admin melalui menu <strong>Pengguna</strong> di dalam dashboard, dengan kata sandi tersimpan aman dalam bentuk hash.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
