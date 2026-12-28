import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MapPin,
  MessageSquarePlus,
  Search,
  Send,
  TicketCheck,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { IMAGES } from '../data/seedData';
import {
  checkPublicTicket,
  registerPublicVolunteer,
  submitPublicAspiration,
} from '../services/apiService';
import type {
  AspirationCategory,
  CampaignPromise,
  Post,
  PublicPage,
  PublicSchedule,
  Region,
  SiteConfig,
  TicketLookup,
} from '../types';
import {
  buildRegionTree,
  formatDateId,
  getStatusToneClasses,
} from '../utils/domain';
import { DapilMap } from './DapilMap';
import { SafeImage } from './SafeImage';

interface PublicPortalProps {
  activePage: PublicPage;
  onNavigate: (page: PublicPage) => void;
  siteConfig: SiteConfig;
  regions: Region[];
  promises: CampaignPromise[];
  posts: Post[];
  schedules: PublicSchedule[];
  onOpenDashboard: () => void;
}

const CATEGORIES: AspirationCategory[] = [
  'Infrastruktur & Irigasi',
  'Pendidikan',
  'Kesehatan',
  'UMKM & Koperasi',
  'Pertanian',
  'Sosial & Lingkungan',
];

export function PublicPortal({
  activePage,
  onNavigate,
  siteConfig,
  regions,
  promises,
  posts,
  schedules,
  onOpenDashboard,
}: PublicPortalProps) {
  const [selectedPost, setSelectedPost] = useState<Post | null>(null);
  const [selectedRegion, setSelectedRegion] = useState<Region | null>(null);
  const [newsFilter, setNewsFilter] = useState<'Semua' | 'Caleg' | 'Nasional' | 'Lokal' | 'Opini'>('Semua');
  const [scheduleFilter, setScheduleFilter] = useState<'Semua' | 'Terjadwal' | 'Selesai'>('Semua');
  const [carouselIdx, setCarouselIdx] = useState(0);
  const servicesRef = useRef<HTMLElement | null>(null);

  // Aspiration form state
  const [aspName, setAspName] = useState('');
  const [aspContact, setAspContact] = useState('');
  const [aspRegionId, setAspRegionId] = useState(regions.find((r) => r.kind === 'kecamatan')?.id || regions[0]?.id || '');
  const [aspCategory, setAspCategory] = useState<AspirationCategory>('Infrastruktur & Irigasi');
  const [aspTitle, setAspTitle] = useState('');
  const [aspDesc, setAspDesc] = useState('');
  const [aspError, setAspError] = useState('');
  const [aspSubmitting, setAspSubmitting] = useState(false);
  const [aspReceipt, setAspReceipt] = useState<{ ticketNumber: string; verifyCode: string } | null>(null);

  // Ticket lookup state
  const [lookupTicket, setLookupTicket] = useState('');
  const [lookupCode, setLookupCode] = useState('');
  const [lookupResult, setLookupResult] = useState<TicketLookup | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);

  // Volunteer form state
  const [volName, setVolName] = useState('');
  const [volContact, setVolContact] = useState('');
  const [volRegionId, setVolRegionId] = useState(regions.find((r) => r.kind === 'kecamatan')?.id || regions[0]?.id || '');
  const [volRole, setVolRole] = useState('Relawan Pendampingan Warga');
  const [volSkills, setVolSkills] = useState('');
  const [volError, setVolError] = useState('');
  const [volSubmitting, setVolSubmitting] = useState(false);
  const [volDone, setVolDone] = useState(false);

  const parentRegions = useMemo(
    () => regions.filter((r) => r.kind === 'kabupaten' || r.kind === 'kota'),
    [regions]
  );
  const regionTree = useMemo(() => buildRegionTree(regions), [regions]);

  const totalAggregates = useMemo(() => {
    const base = parentRegions.length > 0 ? parentRegions : regions;
    return base.reduce(
      (acc, r) => ({
        aspirations: acc.aspirations + (r.aspirationCount || 0),
        realized: acc.realized + (r.realizedCount || 0),
        programs: acc.programs + (r.programCount || 0),
        visits: acc.visits + (r.visitCount || 0),
      }),
      { aspirations: 0, realized: 0, programs: 0, visits: 0 }
    );
  }, [parentRegions, regions]);

  const beritaPosts = useMemo(
    () =>
      posts.filter((p) => {
        if (p.kind === 'Galeri') return false;
        const scope = p.categoryScope || 'Caleg';
        if (newsFilter === 'Semua') return true;
        if (newsFilter === 'Opini') return p.kind === 'Opini';
        return p.kind !== 'Opini' && scope === newsFilter;
      }),
    [posts, newsFilter]
  );

  const galeriPosts = useMemo(() => posts.filter((p) => p.kind === 'Galeri'), [posts]);

  const chartData = useMemo(
    () =>
      parentRegions.map((r) => ({
        name: r.name.replace('Kab. ', ''),
        Aspirasi: r.aspirationCount,
        Terealisasi: r.realizedCount,
      })),
    [parentRegions]
  );

  const maxCarouselStart = Math.max(0, posts.length - 3);
  const visibleCarouselPosts = useMemo(
    () => posts.slice(carouselIdx, carouselIdx + 3),
    [posts, carouselIdx]
  );

  const handleSubmitAspiration = async (e: FormEvent) => {
    e.preventDefault();
    setAspError('');
    if (aspName.trim().length < 2) {
      setAspError('Mohon isi nama lengkap pelapor minimal 2 karakter.');
      return;
    }
    if (aspContact.trim().length < 6) {
      setAspError('Mohon isi nomor WhatsApp atau email yang dapat dihubungi.');
      return;
    }
    if (!aspRegionId) {
      setAspError('Mohon pilih wilayah kecamatan atau kabupaten terkait.');
      return;
    }
    if (aspTitle.trim().length < 5) {
      setAspError('Mohon tuliskan judul ringkas aspirasi minimal 5 karakter.');
      return;
    }
    if (aspDesc.trim().length < 15) {
      setAspError('Mohon jelaskan uraian usulan dan lokasi minimal 15 karakter.');
      return;
    }

    const region = regions.find((r) => r.id === aspRegionId);
    setAspSubmitting(true);
    try {
      const receipt = await submitPublicAspiration({
        reporterName: aspName,
        reporterContact: aspContact,
        regionId: aspRegionId,
        regionName: region?.name || aspRegionId,
        category: aspCategory,
        title: aspTitle,
        description: aspDesc,
        source: 'Publik',
      });
      setAspReceipt({ ticketNumber: receipt.ticketNumber, verifyCode: receipt.verifyCode });
      setLookupTicket(receipt.ticketNumber);
      setLookupCode(receipt.verifyCode);
      setAspName('');
      setAspContact('');
      setAspTitle('');
      setAspDesc('');
    } catch {
      setAspError('Gagal menyimpan aspirasi. Periksa koneksi internet dan coba kembali.');
    } finally {
      setAspSubmitting(false);
    }
  };

  const handleLookupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLookupError('');
    setLookupResult(null);
    const t = lookupTicket.trim().toUpperCase();
    const c = lookupCode.trim().toUpperCase();
    if (!/^ASP-\d{4}-\d{4}$/.test(t)) {
      setLookupError('Format nomor tiket harus seperti ASP-2026-0101.');
      return;
    }
    if (!/^[A-Z0-9]{6}$/.test(c)) {
      setLookupError('Kode verifikasi terdiri dari 6 huruf/angka.');
      return;
    }
    setLookupLoading(true);
    try {
      const found = await checkPublicTicket(t, c);
      if (!found) {
        setLookupError('Tiket tidak ditemukan atau kode verifikasi tidak cocok.');
      } else {
        setLookupResult(found);
      }
    } catch {
      setLookupError('Tidak dapat memeriksa status tiket saat ini.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleVolunteerSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setVolError('');
    if (volName.trim().length < 2) {
      setVolError('Mohon isi nama lengkap minimal 2 karakter.');
      return;
    }
    if (volContact.trim().length < 6) {
      setVolError('Mohon isi nomor kontak atau WhatsApp aktif.');
      return;
    }
    if (volSkills.trim().length < 4) {
      setVolError('Mohon tuliskan keahlian atau pengalaman singkat Anda.');
      return;
    }
    const region = regions.find((r) => r.id === volRegionId);
    setVolSubmitting(true);
    try {
      await registerPublicVolunteer({
        name: volName,
        contact: volContact,
        regionId: volRegionId,
        regionName: region?.name || volRegionId,
        roleTitle: volRole,
        skills: volSkills,
      });
      setVolDone(true);
      setVolName('');
      setVolContact('');
      setVolSkills('');
    } catch {
      setVolError('Gagal mengirim pendaftaran relawan. Silakan coba lagi.');
    } finally {
      setVolSubmitting(false);
    }
  };

  const go = (page: PublicPage) => {
    onNavigate(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <main className="min-h-[70vh] bg-white">
      {/* BERANDA — Mengikuti konsep visual referensi: putih bersih + peach #FDF0E8 + aksen oranye #EC6523 */}
      {activePage === 'beranda' && (
        <>
          {/* 1. HERO (Pure White Split with subtle confetti dots & framed portrait) */}
          <section className="relative overflow-hidden bg-white">
            {/* Subtle decorative accent dots in corners */}
            <div aria-hidden="true" className="pointer-events-none hidden lg:block absolute top-14 left-6 w-2 h-2 rounded-full bg-[#EC6523]/75" />
            <div aria-hidden="true" className="pointer-events-none hidden lg:block absolute top-20 left-12 w-1.5 h-1.5 rounded-full bg-[#F59E0B]/60" />
            <div aria-hidden="true" className="pointer-events-none hidden lg:block absolute top-28 left-4 w-3 h-3 rounded-full bg-[#FDE7DA]" />
            <div aria-hidden="true" className="pointer-events-none hidden lg:block absolute bottom-16 right-8 w-2.5 h-2.5 rounded-full bg-[#EC6523]/60" />
            <div aria-hidden="true" className="pointer-events-none hidden lg:block absolute bottom-10 right-16 w-1.5 h-1.5 rounded-full bg-[#F59E0B]/70" />
            <div aria-hidden="true" className="pointer-events-none hidden lg:block absolute bottom-24 right-20 w-3.5 h-3.5 rounded-full bg-[#FDE7DA]" />

            <div className="max-w-[1180px] mx-auto px-6 pt-12 md:pt-16 pb-14">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
                <div className="lg:col-span-6">
                  <p className="text-xs font-semibold text-[#EC6523] tracking-wide">
                    {siteConfig.councilLevel} · Dapil {siteConfig.constituencyName} · {siteConfig.termPeriod}
                  </p>
                  <h1 className="mt-3 text-[clamp(2.2rem,4.2vw,3.35rem)] leading-[1.12] font-extrabold tracking-tight text-[#1E1E24] [text-wrap:balance]">
                    Kami kawal <span className="text-[#EC6523]">aspirasi</span> warga secara nyata
                  </h1>
                  <p className="mt-5 text-[15px] text-[#6B7280] leading-relaxed max-w-lg">
                    {siteConfig.shortBio}
                  </p>
                  <div className="mt-7 flex flex-wrap items-center gap-3.5">
                    <button
                      type="button"
                      onClick={() => go('aspirasi')}
                      className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#EC6523] rounded-md shadow-[0_8px_22px_rgba(236,101,35,0.28)] hover:bg-[#D4551A] transition-colors cursor-pointer"
                    >
                      Kirim Aspirasi
                    </button>
                    <button
                      type="button"
                      onClick={() => go('tiket')}
                      className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-[#EC6523] bg-white border border-[#EC6523] rounded-md hover:bg-[#FDF0E8] transition-colors cursor-pointer"
                    >
                      Cek Status Tiket
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => servicesRef.current?.scrollIntoView({ behavior: 'smooth' })}
                    className="mt-7 inline-flex items-center gap-2.5 text-xs font-semibold text-[#4B5563] hover:text-[#EC6523] transition-colors cursor-pointer"
                  >
                    <span className="w-7 h-7 rounded-full border border-[#F3ECE6] bg-white shadow-sm flex items-center justify-center text-[#EC6523]">
                      <ChevronDown className="w-3.5 h-3.5" />
                    </span>
                    Jelajahi layanan warga
                  </button>
                </div>

                <div className="lg:col-span-6 flex justify-center lg:justify-end">
                  <div className="relative w-full max-w-[440px]">
                    <div
                      aria-hidden="true"
                      className="absolute -bottom-4 -left-4 w-full h-full rounded-[28px] bg-[#FDF0E8]"
                    />
                    <div className="relative aspect-[4/4.3] overflow-hidden rounded-[24px] border border-[#F3ECE6] shadow-[0_18px_40px_rgba(30,30,36,0.09)] bg-[#F9F6F3]">
                      <SafeImage
                        src={IMAGES.portrait}
                        alt={`Potret ${siteConfig.memberName}`}
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 2. 4-CARD SERVICES GRID (Mirroring "We Provide The Best Services") */}
          <section ref={servicesRef} className="max-w-[1180px] mx-auto px-6 py-14 md:py-16">
            <div className="text-center max-w-xl mx-auto">
              <h2 className="text-2xl md:text-3xl font-bold text-[#1E1E24]">
                Layanan Utama <span className="text-[#EC6523]">Warga</span>
              </h2>
              <p className="mt-2.5 text-sm text-[#6B7280]">
                Akses layanan aspirasi, pelacakan tiket, peta program, dan jaringan relawan daerah pemilihan.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {[
                {
                  id: 'aspirasi' as PublicPage,
                  title: 'Kirim Aspirasi',
                  desc: 'Sampaikan usulan pembangunan, irigasi, sekolah, atau UMKM langsung dari wilayah Anda.',
                  color: 'bg-[#F59E0B]',
                  icon: MessageSquarePlus,
                },
                {
                  id: 'tiket' as PublicPage,
                  title: 'Cek Tiket',
                  desc: 'Pantau status verifikasi, survei lapangan, hingga realisasi memakai kode tiket resmi.',
                  color: 'bg-[#10B981]',
                  icon: TicketCheck,
                },
                {
                  id: 'peta' as PublicPage,
                  title: 'Peta Program',
                  desc: 'Telusuri sebaran agregat program dan kunjungan kerja di seluruh kecamatan dapil.',
                  color: 'bg-[#7C3AED]',
                  icon: MapPin,
                },
                {
                  id: 'relawan' as PublicPage,
                  title: 'Daftar Relawan',
                  desc: 'Bergabung mendukung dokumentasi reses serta pendampingan aspirasi masyarakat.',
                  color: 'bg-[#EF4444]',
                  icon: Users,
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => go(card.id)}
                    className="group text-left card-elevated rounded-xl p-6 transition-transform duration-200 hover:-translate-y-1 cursor-pointer flex flex-col"
                  >
                    <div className={`w-12 h-11 rounded-lg ${card.color} text-white flex items-center justify-center shadow-sm`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="mt-5 text-base font-bold text-[#1E1E24] group-hover:text-[#EC6523] transition-colors">
                      {card.title}
                    </h3>
                    <p className="mt-2 text-xs text-[#6B7280] leading-relaxed flex-1">
                      {card.desc}
                    </p>
                    <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#EC6523]">
                      Buka layanan
                      <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. SOFT PEACH BAND — "Alur Mudah Aspirasi!" (Mirroring "Simple Solutions!") */}
          <section className="relative bg-[#FDF0E8] py-16 md:py-20 overflow-hidden">
            <div aria-hidden="true" className="pointer-events-none hidden lg:block absolute bottom-8 right-10 w-2.5 h-2.5 rounded-full bg-[#EC6523]/55" />
            <div aria-hidden="true" className="pointer-events-none hidden lg:block absolute bottom-14 right-20 w-1.5 h-1.5 rounded-full bg-[#F59E0B]/65" />

            <div className="max-w-[1180px] mx-auto px-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
                <div className="lg:col-span-6">
                  <div className="overflow-hidden rounded-2xl border border-white shadow-[0_18px_40px_rgba(30,30,36,0.08)] bg-white">
                    <SafeImage
                      src={IMAGES.reses}
                      alt="Forum dialog reses bersama warga"
                      className="w-full aspect-[4/3] object-cover"
                    />
                  </div>
                  <div className="mt-5 grid grid-cols-3 gap-4 bg-white/85 border border-white rounded-xl p-4 text-center">
                    <div>
                      <p className="font-mono text-xl font-bold text-[#1E1E24] tabular-nums">{totalAggregates.aspirations}</p>
                      <p className="text-[11px] text-[#6B7280]">Aspirasi Masuk</p>
                    </div>
                    <div className="border-x border-[#EFE8E2]">
                      <p className="font-mono text-xl font-bold text-[#EC6523] tabular-nums">{totalAggregates.realized}</p>
                      <p className="text-[11px] text-[#6B7280]">Terealisasi</p>
                    </div>
                    <div>
                      <p className="font-mono text-xl font-bold text-[#1E1E24] tabular-nums">{totalAggregates.visits}</p>
                      <p className="text-[11px] text-[#6B7280]">Kunjungan Reses</p>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <h2 className="text-3xl font-bold text-[#1E1E24]">
                    Alur Mudah <span className="text-[#EC6523]">Aspirasi!</span>
                  </h2>
                  <p className="mt-3 text-sm text-[#6B7280] leading-relaxed max-w-md">
                    Setiap usulan warga dikelola dalam empat tahap jelas dan tercatat otomatis pada riwayat tiket.
                  </p>

                  <ol className="mt-7 space-y-5">
                    {[
                      {
                        num: '1',
                        title: 'Sampaikan Usulan',
                        desc: 'Isi formulir aspirasi online atau sampaikan saat forum reses di desa.',
                      },
                      {
                        num: '2',
                        title: 'Verifikasi & Survei',
                        desc: 'Sekretariat dan koordinator wilayah memvalidasi serta meninjau kondisi lapangan.',
                      },
                      {
                        num: '3',
                        title: 'Diusulkan & Disetujui',
                        desc: 'Program disinergikan bersama instansi terkait dan diprioritaskan sesuai anggaran.',
                      },
                      {
                        num: '4',
                        title: 'Direalisasikan & Selesai',
                        desc: 'Hasil pekerjaan diawasi bersama warga dan status tiket diperbarui hingga tuntas.',
                      },
                    ].map((step) => (
                      <li key={step.num} className="flex items-start gap-4">
                        <span className="w-8 h-8 rounded-full bg-[#EC6523] text-white font-mono text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                          {step.num}
                        </span>
                        <div>
                          <p className="text-sm font-bold text-[#1E1E24]">{step.title}</p>
                          <p className="mt-0.5 text-xs text-[#6B7280] leading-relaxed">{step.desc}</p>
                        </div>
                      </li>
                    ))}
                  </ol>

                  <div className="mt-8 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => go('aspirasi')}
                      className="px-6 py-2.5 text-xs font-semibold text-white bg-[#EC6523] rounded-md shadow-[0_6px_16px_rgba(236,101,35,0.25)] hover:bg-[#D4551A] transition-colors cursor-pointer"
                    >
                      Kirim Aspirasi
                    </button>
                    <button
                      type="button"
                      onClick={() => go('tiket')}
                      className="px-6 py-2.5 text-xs font-semibold text-[#EC6523] bg-transparent border border-[#EC6523] rounded-md hover:bg-white transition-colors cursor-pointer"
                    >
                      Cek Status Tiket
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 4. WHITE SPLIT BAND — "Peta & Kinerja Dapil" (Mirroring "Our Agency" analytics section) */}
          <section className="max-w-[1180px] mx-auto px-6 py-16 md:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
              <div className="lg:col-span-5">
                <h2 className="text-3xl font-bold text-[#1E1E24]">
                  Peta &amp; <span className="text-[#EC6523]">Kinerja</span> Dapil
                </h2>
                <p className="mt-3 text-sm text-[#6B7280] leading-relaxed">
                  Pantau capaian komitmen kerja serta sebaran agregat program di {parentRegions.length} kabupaten/kota Dapil {siteConfig.constituencyName} tanpa menampilkan data pribadi warga.
                </p>

                <div className="mt-6 space-y-4">
                  {promises.slice(0, 3).map((item) => (
                    <div key={item.id}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#1E1E24] truncate pr-2">{item.sector}</span>
                        <span className="font-mono font-medium text-[#EC6523] tabular-nums">{item.progressPercent}%</span>
                      </div>
                      <div className="mt-1.5 h-2 w-full bg-[#F3ECE6] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#EC6523] rounded-full"
                          style={{ width: `${Math.min(100, item.progressPercent)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-8 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => go('kinerja')}
                    className="px-6 py-2.5 text-xs font-semibold text-white bg-[#EC6523] rounded-md shadow-[0_6px_16px_rgba(236,101,35,0.25)] hover:bg-[#D4551A] transition-colors cursor-pointer"
                  >
                    Rincian Kinerja
                  </button>
                  <button
                    type="button"
                    onClick={() => go('peta')}
                    className="px-6 py-2.5 text-xs font-semibold text-[#1E1E24] border border-[#EFE8E2] rounded-md hover:bg-[#FDF0E8] hover:border-[#EC6523]/40 transition-colors cursor-pointer"
                  >
                    Buka Peta Penuh
                  </button>
                </div>
              </div>

              <div className="lg:col-span-7">
                <DapilMap
                  regions={regions}
                  selectedRegionId={selectedRegion?.id ?? null}
                  onSelectRegion={setSelectedRegion}
                  heightClass="h-[360px]"
                />
                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B7280] px-1">
                  <span className="font-semibold text-[#1E1E24]">
                    {selectedRegion ? selectedRegion.name : `Seluruh Dapil ${siteConfig.constituencyName}`}
                  </span>
                  <span className="font-mono tabular-nums">
                    {selectedRegion
                      ? `${selectedRegion.aspirationCount} aspirasi · ${selectedRegion.realizedCount} terealisasi · ${selectedRegion.programCount} program`
                      : `${totalAggregates.aspirations} aspirasi · ${totalAggregates.realized} terealisasi · ${totalAggregates.programs} program`}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* 5. CAROUSEL CARDS — "Kabar & Dokumentasi Dapil" (Mirroring "What Clients Say!") */}
          <section className="max-w-[1180px] mx-auto px-6 py-10">
            <div className="text-center max-w-xl mx-auto">
              <h2 className="text-2xl md:text-3xl font-bold text-[#1E1E24]">
                Kabar &amp; <span className="text-[#EC6523]">Dokumentasi</span> Dapil
              </h2>
              <p className="mt-2 text-sm text-[#6B7280]">
                Ringkasan tindak lanjut lapangan, kegiatan reses, serta peresmian sarana bersama masyarakat.
              </p>
            </div>

            <div className="mt-10 relative">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {visibleCarouselPosts.map((post) => (
                  <article
                    key={post.id}
                    onClick={() => setSelectedPost(post)}
                    className="group card-elevated rounded-xl overflow-hidden cursor-pointer flex flex-col transition-transform duration-200 hover:-translate-y-1"
                  >
                    <div className="aspect-[4/3] overflow-hidden bg-[#F4EFEA]">
                      <SafeImage
                        src={post.imageUrl}
                        alt={post.title}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="p-5 flex flex-col flex-1">
                      <p className="text-[11px] font-medium text-[#EC6523]">
                        {post.regionName} · {formatDateId(post.publishedAt || '')}
                      </p>
                      <h3 className="mt-2 text-sm font-bold text-[#1E1E24] leading-snug group-hover:text-[#EC6523] transition-colors line-clamp-2">
                        {post.title}
                      </h3>
                      <p className="mt-2 text-xs text-[#6B7280] leading-relaxed line-clamp-2 flex-1">
                        {post.excerpt}
                      </p>
                    </div>
                  </article>
                ))}
              </div>

              {posts.length > 3 && (
                <div className="mt-6 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    aria-label="Berita sebelumnya"
                    disabled={carouselIdx === 0}
                    onClick={() => setCarouselIdx((i) => Math.max(0, i - 1))}
                    className="w-9 h-9 rounded-full border border-[#EFE8E2] bg-white shadow-sm flex items-center justify-center text-[#1E1E24] hover:border-[#EC6523] hover:text-[#EC6523] disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => go('berita')}
                    className="px-4 py-2 text-xs font-semibold text-[#4B5563] hover:text-[#EC6523] cursor-pointer"
                  >
                    Lihat Semua Berita
                  </button>
                  <button
                    type="button"
                    aria-label="Berita berikutnya"
                    disabled={carouselIdx >= maxCarouselStart}
                    onClick={() => setCarouselIdx((i) => Math.min(maxCarouselStart, i + 1))}
                    className="w-9 h-9 rounded-full border border-[#EFE8E2] bg-white shadow-sm flex items-center justify-center text-[#1E1E24] hover:border-[#EC6523] hover:text-[#EC6523] disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* 6. COMPACT JADWAL RESES STRIP */}
          <section className="max-w-[1180px] mx-auto px-6 py-12">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-7">
              <div>
                <h2 className="text-2xl font-bold text-[#1E1E24]">
                  Jadwal <span className="text-[#EC6523]">Reses</span> Terdekat
                </h2>
                <p className="mt-1 text-xs text-[#6B7280]">
                  Agenda serap aspirasi terbuka di kecamatan dan desa.
                </p>
              </div>
              <button
                type="button"
                onClick={() => go('reses')}
                className="text-xs font-semibold text-[#EC6523] hover:underline whitespace-nowrap cursor-pointer"
              >
                Lihat seluruh jadwal
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {schedules.slice(0, 3).map((sch) => (
                <div key={sch.id} className="card-elevated rounded-xl p-5">
                  <p className="text-xs font-semibold text-[#EC6523] tabular-nums">
                    {formatDateId(sch.date)} · {sch.timeRange}
                  </p>
                  <h3 className="mt-2 text-sm font-bold text-[#1E1E24] leading-snug">{sch.title}</h3>
                  <p className="mt-2 text-xs text-[#6B7280]">{sch.venue} · {sch.regionName}</p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {/* PROFIL */}
      {activePage === 'profil' && (
        <section className="max-w-[1180px] mx-auto px-6 py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-4">
              <div className="aspect-[3/4] overflow-hidden rounded-2xl border border-[#F3ECE6] shadow-[0_14px_34px_rgba(30,30,36,0.08)] bg-[#F9F6F3]">
                <SafeImage
                  src={IMAGES.portrait}
                  alt={siteConfig.memberName}
                  className="w-full h-full object-cover object-top"
                />
              </div>
              <dl className="mt-6 card-elevated rounded-xl p-5 divide-y divide-[#EFE8E2] text-sm">
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#6B7280]">Lembaga</dt>
                  <dd className="font-semibold text-[#1E1E24] text-right">{siteConfig.councilLevel}</dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#6B7280]">Dapil</dt>
                  <dd className="font-semibold text-[#1E1E24] text-right">{siteConfig.constituencyName}</dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#6B7280]">Periode</dt>
                  <dd className="font-mono tabular-nums text-[#1E1E24] text-right">{siteConfig.termPeriod}</dd>
                </div>
                <div className="py-3 flex justify-between gap-4">
                  <dt className="text-[#6B7280]">Komisi</dt>
                  <dd className="font-semibold text-[#1E1E24] text-right">{siteConfig.commission}</dd>
                </div>
              </dl>
            </div>
            <div className="lg:col-span-8">
              <p className="text-xs font-semibold text-[#EC6523]">Profil Anggota Dewan</p>
              <h1 className="mt-2 text-3xl md:text-4xl font-bold text-[#1E1E24] [text-wrap:balance]">
                {siteConfig.memberName}
              </h1>
              <p className="mt-2 text-sm text-[#6B7280]">{siteConfig.factionOrParty}</p>
              <div className="mt-8 space-y-5 text-[15px] text-[#374151] leading-[1.8] max-w-[68ch]">
                <p>{siteConfig.shortBio}</p>
                <p>{siteConfig.fullBio}</p>
              </div>

              <div className="mt-12 pt-8 border-t border-[#EFE8E2]">
                <h2 className="text-2xl font-bold text-[#1E1E24]">
                  Fokus Kerja <span className="text-[#EC6523]">Legislasi</span> &amp; Pengawasan
                </h2>
                <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-5">
                  {[
                    {
                      num: '1',
                      title: 'Pengairan & Jalan Desa',
                      desc: 'Memastikan alokasi rehabilitasi saluran irigasi tersier dan akses distribusi panen berjalan tepat mutu.',
                    },
                    {
                      num: '2',
                      title: 'Pendidikan Dasar Layak',
                      desc: 'Mendorong pemerataan fasilitas ruang baca, sanitasi sekolah, dan peningkatan mutu tenaga pendidik.',
                    },
                    {
                      num: '3',
                      title: 'Kemandirian Ekonomi Warga',
                      desc: 'Memperluas akses legalitas, sertifikasi halal, dan pelatihan manajemen koperasi untuk pelaku UMKM.',
                    },
                  ].map((item) => (
                    <div key={item.num} className="card-elevated rounded-xl p-5">
                      <span className="w-7 h-7 rounded-full bg-[#EC6523] text-white font-mono text-xs font-semibold flex items-center justify-center">
                        {item.num}
                      </span>
                      <h3 className="mt-3 text-sm font-bold text-[#1E1E24]">{item.title}</h3>
                      <p className="mt-1.5 text-xs text-[#6B7280] leading-relaxed">{item.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* KINERJA & JANJI KAMPANYE */}
      {activePage === 'kinerja' && (
        <section className="max-w-[1180px] mx-auto px-6 py-14">
          <p className="text-xs font-semibold text-[#EC6523]">Akuntabilitas Publik</p>
          <h1 className="mt-2 text-3xl md:text-4xl font-bold text-[#1E1E24]">
            Kinerja &amp; <span className="text-[#EC6523]">Janji Kampanye</span>
          </h1>
          <p className="mt-3 text-sm text-[#6B7280] max-w-2xl leading-relaxed">
            Ringkasan capaian komitmen kerja beserta perbandingan jumlah aspirasi yang masuk dan telah direalisasikan per kabupaten di Dapil {siteConfig.constituencyName}.
          </p>

          <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 space-y-4">
              {promises.map((item) => (
                <div key={item.id} className="card-elevated rounded-xl p-6">
                  <div className="flex items-center justify-between gap-4 text-xs">
                    <span className="text-[#EC6523] font-semibold">{item.sector}</span>
                    <span className="font-mono tabular-nums text-[#1E1E24] font-medium">
                      {item.progressPercent}% · {item.status}
                    </span>
                  </div>
                  <h2 className="mt-2 text-lg font-bold text-[#1E1E24]">{item.title}</h2>
                  <p className="mt-2 text-xs text-[#6B7280]">
                    Target: <span className="text-[#1E1E24] font-medium">{item.target}</span>
                  </p>
                  <p className="mt-1 text-xs text-[#6B7280]">
                    Realisasi: <span className="text-[#1E1E24] font-medium">{item.realization || '-'}</span>
                  </p>
                  <div className="mt-3 h-2 w-full bg-[#F3ECE6] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#EC6523] rounded-full"
                      style={{ width: `${Math.min(100, item.progressPercent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="lg:col-span-5 card-elevated rounded-2xl p-6 self-start">
              <h2 className="text-lg font-bold text-[#1E1E24]">Realisasi Aspirasi per Kabupaten</h2>
              <p className="mt-1 text-xs text-[#6B7280]">
                Perbandingan usulan tercatat dan status selesai/direalisasikan.
              </p>
              <div className="mt-6 h-[290px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 10, right: 8, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EFE8E2" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={{ stroke: '#EFE8E2' }} tickLine={false} />
                    <YAxis tick={{ fontSize: 12, fill: '#6B7280' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #EFE8E2',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="Aspirasi" fill="#FCD3BE" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Terealisasi" fill="#EC6523" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* BERITA */}
      {activePage === 'berita' && (
        <section className="max-w-[1180px] mx-auto px-6 py-14">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#EFE8E2]">
            <div>
              <p className="text-xs font-semibold text-[#EC6523]">Publikasi</p>
              <h1 className="mt-1 text-3xl md:text-4xl font-bold text-[#1E1E24]">
                Berita &amp; <span className="text-[#EC6523]">Laporan</span>
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#FDF0E8] rounded-lg">
              {([
                { id: 'Semua', label: 'Semua' },
                { id: 'Caleg', label: 'Berita Utama' },
                { id: 'Nasional', label: 'Nasional' },
                { id: 'Lokal', label: 'Lokal' },
                { id: 'Opini', label: 'Opini' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setNewsFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    newsFilter === tab.id
                      ? 'bg-[#EC6523] text-white shadow-sm'
                      : 'text-[#6B7280] hover:text-[#1E1E24]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {beritaPosts.length === 0 ? (
            <div className="py-16 text-center text-sm text-[#6B7280]">
              Belum ada publikasi untuk kategori ini.
            </div>
          ) : (
            <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
              {beritaPosts.map((post) => {
                const scope = post.categoryScope || 'Caleg';
                const scopeLabel =
                  post.kind === 'Opini'
                    ? 'Opini'
                    : scope === 'Nasional'
                      ? 'Berita Nasional'
                      : scope === 'Lokal'
                        ? 'Berita Lokal'
                        : 'Berita Utama';
                return (
                  <article
                    key={post.id}
                    onClick={() => setSelectedPost(post)}
                    className="group card-elevated rounded-xl overflow-hidden cursor-pointer flex flex-col"
                  >
                    <div className="aspect-[4/3] overflow-hidden bg-[#F4EFEA]">
                      <SafeImage
                        src={post.imageUrl}
                        alt={post.title}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="p-5 flex-1 flex flex-col">
                      <p className="text-xs text-[#EC6523] font-medium">
                        {scopeLabel}
                        {post.sourceName ? ` · ${post.sourceName}` : post.regionName ? ` · ${post.regionName}` : ''} · {formatDateId(post.publishedAt || '')}
                      </p>
                      <h2 className="mt-1.5 text-base font-bold text-[#1E1E24] group-hover:text-[#EC6523] transition-colors leading-snug">
                        {post.title}
                      </h2>
                      <p className="mt-2 text-xs text-[#6B7280] leading-relaxed line-clamp-3">
                        {post.excerpt}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* GALERI */}
      {activePage === 'galeri' && (
        <section className="max-w-[1180px] mx-auto px-6 py-14">
          <p className="text-xs font-semibold text-[#EC6523]">Dokumentasi</p>
          <h1 className="mt-1 text-3xl md:text-4xl font-bold text-[#1E1E24]">
            Galeri <span className="text-[#EC6523]">Kegiatan</span> Lapangan
          </h1>
          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {galeriPosts.map((item) => (
              <figure
                key={item.id}
                onClick={() => setSelectedPost(item)}
                className="group card-elevated rounded-xl overflow-hidden cursor-pointer"
              >
                <div className="aspect-[4/3] overflow-hidden bg-[#F4EFEA]">
                  <SafeImage
                    src={item.imageUrl}
                    alt={item.title}
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </div>
                <figcaption className="p-5">
                  <p className="text-sm font-bold text-[#1E1E24] group-hover:text-[#EC6523] transition-colors">
                    {item.title}
                  </p>
                  <p className="mt-1 text-xs text-[#6B7280]">
                    {item.regionName} · {formatDateId(item.publishedAt || '')}
                  </p>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      {/* PETA PROGRAM */}
      {activePage === 'peta' && (
        <section className="max-w-[1180px] mx-auto px-6 py-14">
          <p className="text-xs font-semibold text-[#EC6523]">OpenStreetMap · Data Agregat</p>
          <h1 className="mt-1 text-3xl md:text-4xl font-bold text-[#1E1E24]">
            Peta <span className="text-[#EC6523]">Program</span> Daerah Pemilihan
          </h1>
          <p className="mt-2 text-sm text-[#6B7280] max-w-2xl">
            Menampilkan sebaran agregat aspirasi, kunjungan reses, dan program kemitraan di tingkat kabupaten dan kecamatan. Identitas pelapor dan penerima bantuan tidak dipublikasikan.
          </p>

          <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-8">
              <DapilMap
                regions={regions}
                selectedRegionId={selectedRegion?.id ?? null}
                onSelectRegion={setSelectedRegion}
                heightClass="h-[520px]"
              />
            </div>

            <div className="lg:col-span-4 space-y-5">
              <div className="card-elevated rounded-2xl p-6">
                <p className="text-xs text-[#EC6523] font-mono tabular-nums">
                  {selectedRegion ? `Kode ${selectedRegion.code} · ${selectedRegion.kind}` : `Dapil ${siteConfig.constituencyName}`}
                </p>
                <h2 className="mt-1 text-xl font-bold text-[#1E1E24]">
                  {selectedRegion ? selectedRegion.name : 'Ringkasan Seluruh Dapil'}
                </h2>
                <dl className="mt-5 divide-y divide-[#EFE8E2] text-sm">
                  <div className="py-2.5 flex justify-between">
                    <dt className="text-[#6B7280]">Aspirasi Tercatat</dt>
                    <dd className="font-mono tabular-nums font-semibold">
                      {selectedRegion ? selectedRegion.aspirationCount : totalAggregates.aspirations}
                    </dd>
                  </div>
                  <div className="py-2.5 flex justify-between">
                    <dt className="text-[#6B7280]">Terealisasi</dt>
                    <dd className="font-mono tabular-nums font-semibold text-[#EC6523]">
                      {selectedRegion ? selectedRegion.realizedCount : totalAggregates.realized}
                    </dd>
                  </div>
                  <div className="py-2.5 flex justify-between">
                    <dt className="text-[#6B7280]">Program Berjalan</dt>
                    <dd className="font-mono tabular-nums font-semibold">
                      {selectedRegion ? selectedRegion.programCount : totalAggregates.programs}
                    </dd>
                  </div>
                  <div className="py-2.5 flex justify-between">
                    <dt className="text-[#6B7280]">Kunjungan &amp; Reses</dt>
                    <dd className="font-mono tabular-nums font-semibold">
                      {selectedRegion ? selectedRegion.visitCount : totalAggregates.visits}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="card-elevated rounded-2xl p-5">
                <h3 className="text-xs font-bold text-[#1E1E24] mb-3">Daftar Wilayah Bertingkat</h3>
                <div className="space-y-3 max-h-[290px] overflow-y-auto pr-1">
                  {regionTree.map((parent) => (
                    <div key={parent.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedRegion(parent)}
                        className={`w-full text-left py-1.5 text-sm font-semibold flex items-center justify-between cursor-pointer ${
                          selectedRegion?.id === parent.id ? 'text-[#EC6523]' : 'text-[#1E1E24] hover:text-[#EC6523]'
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          {parent.name}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-[#6B7280]">
                          {parent.aspirationCount}
                        </span>
                      </button>
                      {parent.children.length > 0 && (
                        <div className="pl-5 mt-1 space-y-1 border-l border-[#EFE8E2]">
                          {parent.children.map((child) => (
                            <button
                              key={child.id}
                              type="button"
                              onClick={() => setSelectedRegion(child)}
                              className={`w-full text-left py-1 text-xs flex items-center justify-between cursor-pointer ${
                                selectedRegion?.id === child.id
                                  ? 'text-[#EC6523] font-semibold'
                                  : 'text-[#6B7280] hover:text-[#1E1E24]'
                              }`}
                            >
                              <span>{child.name}</span>
                              <span className="font-mono tabular-nums text-[#9CA3AF]">
                                {child.aspirationCount}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* KIRIM ASPIRASI */}
      {activePage === 'aspirasi' && (
        <section className="max-w-[980px] mx-auto px-6 py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold text-[#EC6523]">Layanan Publik</p>
              <h1 className="mt-1 text-3xl md:text-4xl font-bold text-[#1E1E24]">
                Kirim <span className="text-[#EC6523]">Aspirasi</span> Warga
              </h1>
              <p className="mt-4 text-sm text-[#6B7280] leading-relaxed">
                Sampaikan usulan pembangunan, fasilitas pendidikan, kesehatan, maupun pemberdayaan ekonomi di wilayah Dapil {siteConfig.constituencyName}.
              </p>
              <div className="mt-7 p-5 rounded-xl bg-[#FDF0E8] space-y-2 text-xs text-[#4B5563]">
                <p className="font-bold text-[#1E1E24]">Alur Tindak Lanjut</p>
                <p>Masuk → Verifikasi → Survei → Diusulkan → Disetujui / Ditolak → Direalisasikan → Selesai</p>
                <p className="pt-1">
                  Setelah mengirim, Anda memperoleh nomor tiket dan 6 karakter kode verifikasi untuk memeriksa perkembangan secara mandiri.
                </p>
              </div>
              <button
                type="button"
                onClick={() => go('tiket')}
                className="mt-6 text-sm font-semibold text-[#EC6523] hover:underline cursor-pointer"
              >
                Sudah memiliki nomor tiket? Cek status di sini
              </button>
            </div>

            <div className="lg:col-span-7 card-elevated rounded-2xl p-6 md:p-8">
              {aspReceipt ? (
                <div className="space-y-5">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-6 h-6 text-[#10B981] shrink-0 mt-0.5" />
                    <div>
                      <h2 className="text-2xl font-bold text-[#1E1E24]">Aspirasi Berhasil Dicatat</h2>
                      <p className="mt-1 text-sm text-[#6B7280]">
                        Simpan pasangan nomor tiket dan kode verifikasi berikut untuk memantau status tindak lanjut.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-5 border-y border-[#EFE8E2]">
                    <div>
                      <p className="text-xs text-[#6B7280]">Nomor Tiket</p>
                      <p className="mt-1 font-mono text-xl font-bold text-[#1E1E24] tabular-nums">
                        {aspReceipt.ticketNumber}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#6B7280]">Kode Verifikasi</p>
                      <p className="mt-1 font-mono text-xl font-bold text-[#EC6523] tabular-nums">
                        {aspReceipt.verifyCode}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => go('tiket')}
                      className="px-5 py-2.5 text-sm font-semibold text-white bg-[#EC6523] rounded-md hover:bg-[#D4551A] transition-colors cursor-pointer"
                    >
                      Cek Status Tiket Sekarang
                    </button>
                    <button
                      type="button"
                      onClick={() => setAspReceipt(null)}
                      className="px-5 py-2.5 text-sm font-semibold text-[#1E1E24] border border-[#EFE8E2] rounded-md hover:bg-[#FDF0E8] transition-colors cursor-pointer"
                    >
                      Kirim Aspirasi Lain
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmitAspiration} className="space-y-5" noValidate>
                  {aspError && (
                    <div role="alert" className="p-3 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg">
                      {aspError}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="asp-name" className="block text-xs font-semibold text-[#1E1E24] mb-1.5">
                        Nama Lengkap Pelapor
                      </label>
                      <input
                        id="asp-name"
                        type="text"
                        value={aspName}
                        onChange={(e) => setAspName(e.target.value)}
                        placeholder="Contoh: H. Ahmad Fauzi"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523]"
                      />
                    </div>
                    <div>
                      <label htmlFor="asp-contact" className="block text-xs font-semibold text-[#1E1E24] mb-1.5">
                        Nomor WhatsApp / Email
                      </label>
                      <input
                        id="asp-contact"
                        type="text"
                        value={aspContact}
                        onChange={(e) => setAspContact(e.target.value)}
                        placeholder="0812-xxxx-xxxx"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="asp-region" className="block text-xs font-semibold text-[#1E1E24] mb-1.5">
                        Wilayah Dapil
                      </label>
                      <select
                        id="asp-region"
                        value={aspRegionId}
                        onChange={(e) => setAspRegionId(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523]"
                      >
                        {regions.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.kind === 'kecamatan' ? `— ${r.name}` : r.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="asp-category" className="block text-xs font-semibold text-[#1E1E24] mb-1.5">
                        Kategori Bidang
                      </label>
                      <select
                        id="asp-category"
                        value={aspCategory}
                        onChange={(e) => setAspCategory(e.target.value as AspirationCategory)}
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523]"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="asp-title" className="block text-xs font-semibold text-[#1E1E24] mb-1.5">
                      Judul Singkat Usulan
                    </label>
                    <input
                      id="asp-title"
                      type="text"
                      value={aspTitle}
                      onChange={(e) => setAspTitle(e.target.value)}
                      placeholder="Contoh: Perbaikan drainase RW 05 Desa Sukamaju"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523]"
                    />
                  </div>

                  <div>
                    <label htmlFor="asp-desc" className="block text-xs font-semibold text-[#1E1E24] mb-1.5">
                      Uraian Aspirasi &amp; Lokasi Detail
                    </label>
                    <textarea
                      id="asp-desc"
                      rows={4}
                      value={aspDesc}
                      onChange={(e) => setAspDesc(e.target.value)}
                      placeholder="Tuliskan kondisi terkini, lokasi tepat, serta jumlah warga atau lahan yang terdampak."
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={aspSubmitting}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#EC6523] rounded-md shadow-[0_6px_18px_rgba(236,101,35,0.28)] hover:bg-[#D4551A] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    {aspSubmitting ? 'Mengirim Aspirasi...' : 'Kirim Aspirasi'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>
      )}

      {/* CEK TIKET */}
      {activePage === 'tiket' && (
        <section className="max-w-[780px] mx-auto px-6 py-14">
          <p className="text-xs font-semibold text-[#EC6523]">Pelacakan Mandiri</p>
          <h1 className="mt-1 text-3xl md:text-4xl font-bold text-[#1E1E24]">
            Cek Status <span className="text-[#EC6523]">Tiket</span> Aspirasi
          </h1>
          <p className="mt-3 text-sm text-[#6B7280]">
            Masukkan nomor tiket dan 6 karakter kode verifikasi yang diberikan saat aspirasi dicatat. Data pribadi pelapor tidak ditampilkan pada halaman ini.
          </p>

          <form onSubmit={handleLookupSubmit} className="mt-8 card-elevated rounded-2xl p-6 md:p-8 space-y-4">
            {lookupError && (
              <div role="alert" className="p-3 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg">
                {lookupError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ticket-num" className="block text-xs font-semibold text-[#1E1E24] mb-1.5">
                  Nomor Tiket
                </label>
                <input
                  id="ticket-num"
                  type="text"
                  value={lookupTicket}
                  onChange={(e) => setLookupTicket(e.target.value)}
                  placeholder="ASP-2026-0101"
                  className="w-full px-3.5 py-2.5 text-sm font-mono uppercase bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523]"
                />
              </div>
              <div>
                <label htmlFor="ticket-code" className="block text-xs font-semibold text-[#1E1E24] mb-1.5">
                  Kode Verifikasi
                </label>
                <input
                  id="ticket-code"
                  type="text"
                  value={lookupCode}
                  onChange={(e) => setLookupCode(e.target.value)}
                  placeholder="KRW82A"
                  maxLength={6}
                  className="w-full px-3.5 py-2.5 text-sm font-mono uppercase bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523]"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <button
                type="submit"
                disabled={lookupLoading}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#EC6523] rounded-md hover:bg-[#D4551A] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Search className="w-4 h-4" />
                {lookupLoading ? 'Memeriksa...' : 'Periksa Status'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLookupTicket('ASP-2026-0101');
                  setLookupCode('KRW82A');
                }}
                className="text-xs font-medium text-[#6B7280] hover:text-[#EC6523] underline cursor-pointer"
              >
                Gunakan contoh tiket (ASP-2026-0101)
              </button>
            </div>
          </form>

          {lookupResult && (
            <div className="mt-8 card-elevated rounded-2xl p-6 md:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#EFE8E2]">
                <span className="font-mono text-sm font-semibold text-[#1E1E24] tabular-nums">
                  {lookupResult.ticketNumber}
                </span>
                <span className={`text-sm font-bold ${getStatusToneClasses(lookupResult.status)}`}>
                  Status: {lookupResult.status}
                </span>
              </div>
              <h2 className="mt-4 text-xl font-bold text-[#1E1E24]">{lookupResult.title}</h2>
              <p className="mt-1 text-xs text-[#6B7280]">
                {lookupResult.category} · {lookupResult.regionName} · Diperbarui {formatDateId(lookupResult.updatedAt)}
              </p>
              <p className="mt-5 text-sm text-[#374151] leading-relaxed">{lookupResult.lastNote}</p>
            </div>
          )}
        </section>
      )}

      {/* JADWAL RESES */}
      {activePage === 'reses' && (
        <section className="max-w-[1000px] mx-auto px-6 py-14">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#EFE8E2]">
            <div>
              <p className="text-xs font-semibold text-[#EC6523]">Agenda Kunjungan</p>
              <h1 className="mt-1 text-3xl md:text-4xl font-bold text-[#1E1E24]">
                Jadwal <span className="text-[#EC6523]">Reses</span> &amp; Dialog
              </h1>
            </div>
            <div className="inline-flex items-center gap-1 p-1 bg-[#FDF0E8] rounded-lg">
              {(['Semua', 'Terjadwal', 'Selesai'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setScheduleFilter(tab)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    scheduleFilter === tab
                      ? 'bg-[#EC6523] text-white shadow-sm'
                      : 'text-[#6B7280] hover:text-[#1E1E24]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 space-y-4">
            {schedules
              .filter((s) => scheduleFilter === 'Semua' || s.status === scheduleFilter)
              .map((sch) => (
                <div key={sch.id} className="card-elevated rounded-xl p-6 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                  <div className="md:col-span-3 tabular-nums">
                    <p className="text-sm font-bold text-[#1E1E24]">{formatDateId(sch.date)}</p>
                    <p className="text-xs text-[#6B7280] mt-0.5">{sch.timeRange}</p>
                  </div>
                  <div className="md:col-span-7">
                    <h2 className="text-lg font-bold text-[#1E1E24]">{sch.title}</h2>
                    <p className="mt-1 text-xs text-[#6B7280]">{sch.venue} · {sch.regionName}</p>
                  </div>
                  <div className="md:col-span-2 md:text-right text-xs font-bold">
                    <span className={sch.status === 'Selesai' ? 'text-[#10B981]' : 'text-[#EC6523]'}>
                      {sch.status}
                    </span>
                  </div>
                </div>
              ))}
          </div>
        </section>
      )}

      {/* DAFTAR RELAWAN */}
      {activePage === 'relawan' && (
        <section className="max-w-[980px] mx-auto px-6 py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold text-[#EC6523]">Jaringan Dapil</p>
              <h1 className="mt-1 text-3xl md:text-4xl font-bold text-[#1E1E24]">
                Daftar <span className="text-[#EC6523]">Relawan</span>
              </h1>
              <p className="mt-4 text-sm text-[#6B7280] leading-relaxed">
                Relawan membantu dokumentasi kegiatan reses, pendataan aspirasi masyarakat, serta koordinasi lapangan di tingkat kecamatan.
              </p>
              <p className="mt-4 p-4 rounded-xl bg-[#FDF0E8] text-xs text-[#4B5563] leading-relaxed">
                Sebagai prinsip transparansi dan netralitas, basis data relawan dipisahkan sepenuhnya dari basis data kelompok maupun individu penerima bantuan.
              </p>
            </div>

            <div className="lg:col-span-7 card-elevated rounded-2xl p-6 md:p-8">
              {volDone ? (
                <div className="space-y-4">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-6 h-6 text-[#10B981] shrink-0 mt-0.5" />
                    <div>
                      <h2 className="text-2xl font-bold text-[#1E1E24]">Pendaftaran Diterima</h2>
                      <p className="mt-1 text-sm text-[#6B7280]">
                        Koordinator wilayah akan meninjau data Anda dan menghubungi untuk konfirmasi penugasan.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setVolDone(false)}
                    className="px-4 py-2 text-sm font-semibold text-[#EC6523] border border-[#EC6523] rounded-md hover:bg-[#FDF0E8] cursor-pointer"
                  >
                    Daftarkan Relawan Lain
                  </button>
                </div>
              ) : (
                <form onSubmit={handleVolunteerSubmit} className="space-y-5" noValidate>
                  {volError && (
                    <div role="alert" className="p-3 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg">
                      {volError}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="vol-name" className="block text-xs font-semibold text-[#1E1E24] mb-1.5">
                        Nama Lengkap
                      </label>
                      <input
                        id="vol-name"
                        type="text"
                        value={volName}
                        onChange={(e) => setVolName(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523]"
                      />
                    </div>
                    <div>
                      <label htmlFor="vol-contact" className="block text-xs font-semibold text-[#1E1E24] mb-1.5">
                        Nomor WhatsApp
                      </label>
                      <input
                        id="vol-contact"
                        type="text"
                        value={volContact}
                        onChange={(e) => setVolContact(e.target.value)}
                        placeholder="0812-xxxx-xxxx"
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="vol-region" className="block text-xs font-semibold text-[#1E1E24] mb-1.5">
                        Wilayah Tugas Pilihan
                      </label>
                      <select
                        id="vol-region"
                        value={volRegionId}
                        onChange={(e) => setVolRegionId(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523]"
                      >
                        {regions.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.kind === 'kecamatan' ? `— ${r.name}` : r.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="vol-role" className="block text-xs font-semibold text-[#1E1E24] mb-1.5">
                        Peran yang Diminati
                      </label>
                      <select
                        id="vol-role"
                        value={volRole}
                        onChange={(e) => setVolRole(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523]"
                      >
                        <option value="Relawan Pendampingan Warga">Relawan Pendampingan Warga</option>
                        <option value="Dokumentasi Kegiatan">Dokumentasi Kegiatan</option>
                        <option value="Pemetaan & Survei Wilayah">Pemetaan &amp; Survei Wilayah</option>
                        <option value="Koordinator Komunikasi">Koordinator Komunikasi</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="vol-skills" className="block text-xs font-semibold text-[#1E1E24] mb-1.5">
                      Keahlian atau Pengalaman Singkat
                    </label>
                    <textarea
                      id="vol-skills"
                      rows={3}
                      value={volSkills}
                      onChange={(e) => setVolSkills(e.target.value)}
                      placeholder="Contoh: Koordinasi kegiatan desa, olah data lapangan, fotografi."
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={volSubmitting}
                    className="px-6 py-3 text-sm font-semibold text-white bg-[#EC6523] rounded-md shadow-[0_6px_18px_rgba(236,101,35,0.28)] hover:bg-[#D4551A] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {volSubmitting ? 'Mengirim...' : 'Kirim Pendaftaran'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>
      )}

      {/* KONTAK */}
      {activePage === 'kontak' && (
        <section className="max-w-[960px] mx-auto px-6 py-14">
          <p className="text-xs font-semibold text-[#EC6523]">Sekretariat Dapil</p>
          <h1 className="mt-1 text-3xl md:text-4xl font-bold text-[#1E1E24]">
            Kontak &amp; <span className="text-[#EC6523]">Rumah Aspirasi</span>
          </h1>
          <div className="mt-10 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="card-elevated rounded-2xl p-7 space-y-3">
              <h2 className="text-lg font-bold text-[#1E1E24]">Alamat Kantor</h2>
              <p className="text-sm text-[#6B7280] leading-relaxed">{siteConfig.officeAddress}</p>
              <p className="text-xs text-[#6B7280]">Jam Layanan: Senin – Jumat, 08.30 – 16.00 WIB</p>
            </div>
            <div className="card-elevated rounded-2xl p-7 space-y-2.5 text-sm">
              <h2 className="text-lg font-bold text-[#1E1E24]">Saluran Resmi</h2>
              <p className="text-[#6B7280]">
                Telepon: <span className="font-mono text-[#1E1E24] tabular-nums">{siteConfig.phone}</span>
              </p>
              <p className="text-[#6B7280]">
                Email: <span className="text-[#1E1E24]">{siteConfig.email}</span>
              </p>
              <p className="text-[#6B7280]">
                WhatsApp Layanan: <span className="font-mono text-[#1E1E24] tabular-nums">+{siteConfig.whatsapp}</span>
              </p>
              <div className="pt-3 flex gap-3">
                <button
                  type="button"
                  onClick={() => go('aspirasi')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#EC6523] rounded-md hover:bg-[#D4551A] cursor-pointer"
                >
                  Kirim Aspirasi Online
                </button>
                <button
                  type="button"
                  onClick={onOpenDashboard}
                  className="px-4 py-2 text-xs font-semibold text-[#1E1E24] border border-[#EFE8E2] rounded-md hover:bg-[#FDF0E8] cursor-pointer"
                >
                  Masuk Tim
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* KEBIJAKAN PRIVASI */}
      {activePage === 'privasi' && (
        <section className="max-w-[740px] mx-auto px-6 py-14">
          <p className="text-xs font-semibold text-[#EC6523]">Perlindungan Data</p>
          <h1 className="mt-1 text-3xl md:text-4xl font-bold text-[#1E1E24]">
            Kebijakan <span className="text-[#EC6523]">Privasi</span>
          </h1>
          <div className="mt-8 space-y-6 text-sm text-[#374151] leading-[1.8]">
            <div className="card-elevated rounded-xl p-6">
              <h2 className="text-base font-bold text-[#1E1E24]">1. Data yang Dikumpulkan</h2>
              <p className="mt-2 text-[#6B7280]">
                Portal ini hanya mengumpulkan nama, kontak, dan uraian aspirasi yang secara sukarela dikirimkan warga untuk keperluan verifikasi dan pemberitahuan status tindak lanjut.
              </p>
            </div>
            <div className="card-elevated rounded-xl p-6">
              <h2 className="text-base font-bold text-[#1E1E24]">2. Peta &amp; Publikasi Agregat</h2>
              <p className="mt-2 text-[#6B7280]">
                Seluruh angka pada peta program dan laporan kinerja publik disajikan secara agregat per wilayah tanpa menampilkan identitas pelapor, nomor telepon, atau daftar anggota kelompok penerima bantuan.
              </p>
            </div>
            <div className="card-elevated rounded-xl p-6">
              <h2 className="text-base font-bold text-[#1E1E24]">3. Pemisahan Data Relawan &amp; Penerima Bantuan</h2>
              <p className="mt-2 text-[#6B7280]">
                Sesuai prinsip tata kelola yang akuntabel, basis data relawan lapangan tidak dihubungkan dengan basis data kelompok maupun individu penerima bantuan. Nomor Induk Kependudukan (NIK) anggota kelompok disimpan secara tersamar dan terenkripsi serta hanya dapat diakses oleh Admin dan Tenaga Ahli yang berwenang.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Article / Gallery Detail Modal */}
      {selectedPost && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selectedPost.title}
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setSelectedPost(null)}
        >
          <div
            className="bg-white border border-[#F3ECE6] rounded-2xl max-w-2xl w-full max-h-[88vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-[16/10] bg-[#F4EFEA]">
              <SafeImage
                src={selectedPost.imageUrl}
                alt={selectedPost.title}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                aria-label="Tutup detail artikel"
                onClick={() => setSelectedPost(null)}
                className="absolute top-3 right-3 w-9 h-9 bg-white/95 text-[#1E1E24] rounded-full flex items-center justify-center hover:bg-white shadow-sm cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 md:p-8">
              <p className="text-xs font-medium text-[#EC6523]">
                {selectedPost.kind} · {selectedPost.regionName} · {formatDateId(selectedPost.publishedAt || '')}
              </p>
              <h2 className="mt-2 text-2xl font-bold text-[#1E1E24] leading-snug">
                {selectedPost.title}
              </h2>
              <div className="mt-5 space-y-4 text-sm text-[#374151] leading-[1.8]">
                {selectedPost.body.split('\n\n').map((para, i) => (
                  <p key={i}>{para}</p>
                ))}
              </div>
              {selectedPost.sourceUrl && (
                <div className="mt-6 pt-4 border-t border-[#EFE8E2] flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-[#6B7280]">
                    Sumber berita: <strong className="text-[#1E1E24]">{selectedPost.sourceName || 'Media eksternal'}</strong>
                  </span>
                  <a
                    href={selectedPost.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#EC6523] rounded-lg hover:bg-[#D4551A]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Baca di Sumber Asli
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
