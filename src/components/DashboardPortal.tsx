import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Calendar,
  CreditCard,
  Download,
  ExternalLink,
  FileText,
  Globe,
  HandHeart,
  Inbox,
  LayoutDashboard,
  Link2,
  LogOut,
  MapPin,
  Menu,
  MessageCircle,
  RefreshCw,
  Shield,
  Smartphone,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  createRegionRecord,
  createVisitRecord,
  deletePostRecord,
  fetchDashboardBundle,
  refreshScrapedNews,
  savePostRecord,
  saveSiteConfigRecord,
  saveStaffUserRecord,
  scrapeNewsUrl,
  seedInitialWorkspaceData,
  updateAspirationStatus,
  updateVolunteerStatus,
} from '../services/apiService';
import type {
  Aspiration,
  AspirationLog,
  AspirationPriority,
  AspirationStatus,
  Assistance,
  AuditLog,
  BeneficiaryGroup,
  CouncilLevel,
  DashboardSection,
  Post,
  PostKind,
  Program,
  Region,
  SiteConfig,
  StaffRole,
  StaffUser,
  Visit,
  VisitKind,
  Volunteer,
} from '../types';
import {
  ASPIRATION_STATUS_ORDER,
  buildCsvDocument,
  buildRegionTree,
  buildSlug,
  buildWhatsAppUrl,
  canAccessModule,
  canEditAssistance,
  computeAspirationSummary,
  formatDateId,
  formatRupiah,
  getAllowedNextStatuses,
  getStatusToneClasses,
  ROLE_LABELS,
} from '../utils/domain';
import { DapilMap } from './DapilMap';
import { DashboardApiTab } from './DashboardApiTab';
import { DashboardBankKontakTab } from './DashboardBankKontakTab';
import { DashboardBantuanTab } from './DashboardBantuanTab';
import { DashboardSapaWargaTab } from './DashboardSapaWargaTab';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallBanner';
import { VolunteerBulkWaModal } from './VolunteerBulkWaModal';
import { VolunteerCardModal } from './VolunteerCardModal';

interface DashboardPortalProps {
  userName: string;
  userEmail: string;
  userRole: StaffRole;
  userRegionIds: string[];
  dbEngine: 'mysql' | 'sqlite';
  siteConfig: SiteConfig;
  onSiteConfigUpdated: () => Promise<void>;
  onOpenPublic: () => void;
  onSignOut: () => void;
}

const NAV_ITEMS: { id: DashboardSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'ringkasan', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'wilayah', label: 'Wilayah Dapil', icon: MapPin },
  { id: 'kunjungan', label: 'Kunjungan & Reses', icon: Calendar },
  { id: 'aspirasi', label: 'Aspirasi', icon: Inbox },
  { id: 'sapa_warga', label: 'Sapa Warga', icon: MessageCircle },
  { id: 'relawan', label: 'Relawan', icon: Users },
  { id: 'bantuan', label: 'Penerima Bantuan', icon: HandHeart },
  { id: 'bank_kontak', label: 'Bank Kontak', icon: BookOpen },
  { id: 'konten', label: 'Konten Website', icon: FileText },
  { id: 'laporan', label: 'Laporan', icon: BarChart3 },
  { id: 'pengguna', label: 'Pengguna', icon: Shield },
  { id: 'api_android', label: 'API Android', icon: Smartphone },
  { id: 'audit', label: 'Log Aktivitas', icon: Activity },
];

export function DashboardPortal({
  userName,
  userEmail,
  userRole,
  userRegionIds,
  dbEngine,
  siteConfig,
  onSiteConfigUpdated,
  onOpenPublic,
  onSignOut,
}: DashboardPortalProps) {
  const [section, setSection] = useState<DashboardSection>('ringkasan');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [banner, setBanner] = useState('');

  const [aspirations, setAspirations] = useState<Aspiration[]>([]);
  const [aspirationLogs, setAspirationLogs] = useState<AspirationLog[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [volunteers, setVolunteers] = useState<Volunteer[]>([]);
  const [groups, setGroups] = useState<BeneficiaryGroup[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [assistances, setAssistances] = useState<Assistance[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  // Filters & active detail states
  const [aspFilter, setAspFilter] = useState<'Semua' | AspirationStatus>('Semua');
  const [aspSearch, setAspSearch] = useState('');
  const [activeAsp, setActiveAsp] = useState<Aspiration | null>(null);
  const [nextStatus, setNextStatus] = useState<AspirationStatus>('Verifikasi');
  const [aspNote, setAspNote] = useState('');
  const [aspBudget, setAspBudget] = useState('0');
  const [aspPriority, setAspPriority] = useState<AspirationPriority>('Sedang');
  const [aspAssignee, setAspAssignee] = useState('');
  const [selectedMapRegion, setSelectedMapRegion] = useState<Region | null>(null);

  // Volunteers: member card, filter, bulk selection & WA queue
  const [volFilter, setVolFilter] = useState<'Semua' | 'Disetujui' | 'Menunggu' | 'Nonaktif'>('Semua');
  const [selectedVolIds, setSelectedVolIds] = useState<string[]>([]);
  const [activeCardVol, setActiveCardVol] = useState<Volunteer | null>(null);
  const [bulkWaOpen, setBulkWaOpen] = useState(false);

  // Visit form
  const [visRegionId, setVisRegionId] = useState('');
  const [visDate, setVisDate] = useState('2027-01-12');
  const [visKind, setVisKind] = useState<VisitKind>('Reses');
  const [visLocation, setVisLocation] = useState('');
  const [visAttendees, setVisAttendees] = useState('60');
  const [visReport, setVisReport] = useState('');

  // Region form
  const [regCode, setRegCode] = useState('');
  const [regName, setRegName] = useState('');
  const [regKind, setRegKind] = useState<'kabupaten' | 'kota' | 'kecamatan'>('kecamatan');
  const [regParentId, setRegParentId] = useState('');
  const [regLat, setRegLat] = useState('-6.32');
  const [regLng, setRegLng] = useState('107.33');

  // Content & config state
  const [cfgForm, setCfgForm] = useState<SiteConfig>(siteConfig);
  const [postTitle, setPostTitle] = useState('');
  const [postKind, setPostKind] = useState<PostKind>('Berita');
  const [postRegion, setPostRegion] = useState('');
  const [postExcerpt, setPostExcerpt] = useState('');
  const [postBody, setPostBody] = useState('');

  // News scraper state (Nasional & Lokal)
  const [scrapeUrl, setScrapeUrl] = useState('');
  const [scrapeScope, setScrapeScope] = useState<'Nasional' | 'Lokal'>('Nasional');
  const [scrapeRegion, setScrapeRegion] = useState('');
  const [scraping, setScraping] = useState(false);
  const [refreshingScrapes, setRefreshingScrapes] = useState(false);
  const [scrapeMsg, setScrapeMsg] = useState('');
  const [scrapeError, setScrapeError] = useState('');

  // Staff user form
  const [staffPassword, setStaffPassword] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRoleInput, setStaffRoleInput] = useState<StaffRole>('koordinator_wilayah');
  const [staffRegionsText, setStaffRegionsText] = useState('');

  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const bundle = await fetchDashboardBundle();
      setAspirations(bundle.aspirations);
      setAspirationLogs(bundle.aspirationLogs);
      setVisits(bundle.visits);
      setVolunteers(bundle.volunteers);
      setGroups(bundle.groups);
      setPrograms(bundle.programs);
      setAssistances(bundle.assistances);
      setPosts(bundle.posts);
      setRegions(bundle.regions);
      setStaffUsers(bundle.staffUsers);
      setAuditLogs(bundle.auditLogs);
      if (!visRegionId && bundle.regions[0]) {
        setVisRegionId(bundle.regions[0].id);
      }
      if (!selectedMapRegion && bundle.regions[0]) {
        setSelectedMapRegion(bundle.regions[0]);
      }
    } catch {
      setBanner('Sebagian data belum dapat dimuat dari database.');
    } finally {
      setLoading(false);
      setHasLoadedOnce(true);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    setCfgForm(siteConfig);
  }, [siteConfig]);

  const visibleNav = useMemo(
    () => NAV_ITEMS.filter((item) => canAccessModule(userRole, item.id)),
    [userRole]
  );

  const summary = useMemo(() => computeAspirationSummary(aspirations), [aspirations]);
  const regionTree = useMemo(() => buildRegionTree(regions), [regions]);

  const filteredAspirations = useMemo(() => {
    return aspirations.filter((a) => {
      if (aspFilter !== 'Semua' && a.status !== aspFilter) return false;
      if (aspSearch.trim()) {
        const q = aspSearch.toLowerCase();
        return (
          a.ticketNumber.toLowerCase().includes(q) ||
          a.title.toLowerCase().includes(q) ||
          a.reporterName.toLowerCase().includes(q) ||
          (a.regionName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [aspirations, aspFilter, aspSearch]);

  const filteredVolunteers = useMemo(() => {
    if (volFilter === 'Semua') return volunteers;
    return volunteers.filter((v) => v.status === volFilter);
  }, [volunteers, volFilter]);

  const selectedVisibleVolunteers = useMemo(
    () => filteredVolunteers.filter((v) => selectedVolIds.includes(v.id)),
    [filteredVolunteers, selectedVolIds]
  );

  const bulkWaTargets =
    selectedVisibleVolunteers.length > 0 ? selectedVisibleVolunteers : filteredVolunteers;

  const allVisibleVolsSelected =
    filteredVolunteers.length > 0 &&
    filteredVolunteers.every((v) => selectedVolIds.includes(v.id));

  const toggleVolunteerSelection = (id: string) => {
    setSelectedVolIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllVolunteers = () => {
    const visibleIds = filteredVolunteers.map((v) => v.id);
    if (allVisibleVolsSelected) {
      setSelectedVolIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedVolIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    setBanner('');
    try {
      await seedInitialWorkspaceData();
      setBanner('Data contoh awal berhasil dimuat ke database.');
      await loadData();
      await onSiteConfigUpdated();
    } catch {
      setBanner('Gagal memuat data awal.');
    } finally {
      setSeeding(false);
    }
  };

  const openAspirationDrawer = (asp: Aspiration) => {
    setActiveAsp(asp);
    const allowed = getAllowedNextStatuses(asp.status);
    setNextStatus(allowed[0] ?? asp.status);
    setAspNote('');
    setAspBudget(String(asp.estimatedBudget ?? 0));
    setAspPriority(asp.priority);
    setAspAssignee(asp.assigneeName || userName);
  };

  const handleUpdateAspiration = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeAsp) return;
    await updateAspirationStatus({
      aspiration: activeAsp,
      newStatus: nextStatus,
      note: aspNote || `Tindak lanjut status ke ${nextStatus}`,
      priority: aspPriority,
      estimatedBudget: Number(aspBudget) || 0,
      assigneeName: aspAssignee,
    });
    setActiveAsp(null);
    setBanner(`Tiket ${activeAsp.ticketNumber} berhasil diperbarui.`);
    await loadData();
  };

  const handleCreateVisit = async (e: FormEvent) => {
    e.preventDefault();
    if (!visLocation.trim()) return;
    const region = regions.find((r) => r.id === visRegionId);
    await createVisitRecord({
      regionId: visRegionId,
      regionName: region?.name || visRegionId,
      date: visDate,
      kind: visKind,
      location: visLocation.trim(),
      report: visReport.trim(),
      attendeesCount: Number(visAttendees) || 0,
    });
    setVisLocation('');
    setVisReport('');
    setBanner('Laporan kunjungan lapangan berhasil dicatat.');
    await loadData();
  };

  const handleCreateRegion = async (e: FormEvent) => {
    e.preventDefault();
    if (!regCode.trim() || !regName.trim()) return;
    await createRegionRecord({
      code: regCode.trim(),
      name: regName.trim(),
      kind: regKind,
      parentId: regParentId || null,
      lat: Number(regLat) || -6.32,
      lng: Number(regLng) || 107.33,
      aspirationCount: 0,
      realizedCount: 0,
      programCount: 0,
      visitCount: 0,
    });
    setRegCode('');
    setRegName('');
    setBanner('Wilayah dapil baru telah ditambahkan.');
    await loadData();
    await onSiteConfigUpdated();
  };

  const handleSaveConfig = async (e: FormEvent) => {
    e.preventDefault();
    await saveSiteConfigRecord(cfgForm);
    setBanner('Konfigurasi website dan tingkat lembaga diperbarui.');
    await onSiteConfigUpdated();
  };

  const handleCreatePost = async (e: FormEvent) => {
    e.preventDefault();
    if (postTitle.trim().length < 4 || postExcerpt.trim().length < 10 || postBody.trim().length < 10) {
      setBanner('Lengkapi judul, ringkasan, dan isi konten (minimal 10 karakter).');
      return;
    }
    await savePostRecord({
      title: postTitle.trim(),
      slug: buildSlug(postTitle),
      excerpt: postExcerpt.trim(),
      body: postBody.trim(),
      kind: postKind,
      published: true,
      publishedAt: new Date().toISOString().slice(0, 10),
      regionName: postRegion.trim() || siteConfig.constituencyName,
      categoryScope: 'Caleg',
    });
    setPostTitle('');
    setPostExcerpt('');
    setPostBody('');
    setBanner('Berita anggota dewan berhasil diterbitkan.');
    await loadData();
    await onSiteConfigUpdated();
  };

  const handleScrapeNews = async (e: FormEvent) => {
    e.preventDefault();
    setScrapeMsg('');
    setScrapeError('');
    if (!scrapeUrl.trim()) {
      setScrapeError('Masukkan tautan (URL) berita terlebih dahulu.');
      return;
    }
    setScraping(true);
    try {
      const result = await scrapeNewsUrl({
        url: scrapeUrl.trim(),
        scope: scrapeScope,
        regionName: scrapeRegion.trim() || (scrapeScope === 'Nasional' ? 'Nasional' : siteConfig.constituencyName),
      });
      setScrapeUrl('');
      setScrapeRegion('');
      setScrapeMsg(
        result.updated
          ? `Berita ${scrapeScope} berhasil diperbarui dari ${result.post.sourceName || 'sumber'}.`
          : `Berita ${scrapeScope} berhasil diambil dan diterbitkan otomatis dari ${result.post.sourceName || 'sumber'}.`
      );
      await loadData();
      await onSiteConfigUpdated();
    } catch (err) {
      setScrapeError(
        err instanceof Error
          ? `${err.message} Anda juga dapat menuliskan ringkasannya pada formulir di bawah jika situs menolak akses otomatis.`
          : 'Gagal mengambil metadata berita.'
      );
    } finally {
      setScraping(false);
    }
  };

  const handleRefreshAllScraped = async () => {
    setRefreshingScrapes(true);
    setScrapeMsg('');
    setScrapeError('');
    try {
      const res = await refreshScrapedNews();
      setScrapeMsg(`Sinkronisasi selesai: ${res.updated} berita diperbarui, ${res.failed} gagal dari ${res.total} tautan.`);
      await loadData();
      await onSiteConfigUpdated();
    } catch (err) {
      setScrapeError(err instanceof Error ? err.message : 'Gagal menyegarkan tautan berita.');
    } finally {
      setRefreshingScrapes(false);
    }
  };

  const handleSaveStaff = async (e: FormEvent) => {
    e.preventDefault();
    if (!staffName.trim() || !staffEmail.trim()) return;
    try {
      await saveStaffUserRecord({
        name: staffName.trim(),
        email: staffEmail.trim(),
        role: staffRoleInput,
        regionIds: staffRegionsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        password: staffPassword.trim() || undefined,
      });
      setStaffPassword('');
      setStaffName('');
      setStaffEmail('');
      setStaffRegionsText('');
      setBanner('Data pengguna dan hak akses berhasil disimpan.');
      await loadData();
    } catch (err) {
      setBanner(err instanceof Error ? err.message : 'Gagal menyimpan pengguna.');
    }
  };

  const downloadCsv = (filename: string, headers: string[], rows: (string | number | undefined)[][]) => {
    const csv = buildCsvDocument(headers, rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const canEditAspiration = ['admin', 'tenaga_ahli', 'koordinator_wilayah'].includes(userRole);

  const mobileBottomItems = useMemo(() => {
    const preferredOrder: DashboardSection[] = ['ringkasan', 'aspirasi', 'sapa_warga', 'kunjungan', 'bank_kontak', 'relawan'];
    const picked: typeof visibleNav = [];
    for (const id of preferredOrder) {
      if (picked.length >= 4) break;
      const found = visibleNav.find((n) => n.id === id);
      if (found) picked.push(found);
    }
    if (picked.length < 4) {
      for (const n of visibleNav) {
        if (picked.length >= 4) break;
        if (!picked.some((p) => p.id === n.id)) picked.push(n);
      }
    }
    return picked;
  }, [visibleNav]);

  return (
    <div className="min-h-screen bg-[#FAF8F6] flex">
      {/* Mobile Drawer Backdrop */}
      {sidebarOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-30 bg-black/45 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[264px] lg:w-[250px] bg-white border-r border-[#EFE8E2] flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 lg:shadow-none ${
          sidebarOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-[#EFE8E2] flex items-center justify-between">
          <div>
            <p className="font-display text-base font-semibold text-[#1E1E24] leading-tight">
              {siteConfig.brandWordmark}
            </p>
            <p className="text-[11px] text-[#71717A]">{siteConfig.councilLevel} · Dapil</p>
          </div>
          <button
            type="button"
            aria-label="Tutup panel menu"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded hover:bg-[#FDF0E8] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#EC6523] text-white font-medium'
                    : 'text-[#52525B] hover:text-[#1E1E24] hover:bg-[#FDF0E8]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#EFE8E2] space-y-3">
          <PWAInstallButton variant="block" label="Pasang Aplikasi Android" />
          <div className="text-xs">
            <p className="font-medium text-[#1E1E24] truncate">{userName}</p>
            <p className="text-[#71717A] truncate">
              {ROLE_LABELS[userRole]} · {dbEngine === 'mysql' ? 'MySQL' : 'SQL Lokal'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenPublic}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-[#1E1E24] border border-[#EFE8E2] rounded hover:bg-[#FDF0E8] cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Situs
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-medium text-[#991B1B] border border-[#EFE8E2] rounded hover:bg-[#FEF2F2] cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-14 lg:h-16 bg-white/95 backdrop-blur-md border-b border-[#EFE8E2] px-4 lg:px-6 flex items-center justify-between gap-3 safe-top">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              aria-label="Buka menu samping"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-[#FDF0E8] cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <p className="text-xs text-[#71717A] truncate">
              Dashboard / <span className="text-[#1E1E24] font-semibold">{visibleNav.find((n) => n.id === section)?.label}</span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {userRole === 'admin' && aspirations.length === 0 && (
              <button
                type="button"
                onClick={handleSeed}
                disabled={seeding}
                className="px-3 py-1.5 text-xs font-medium text-white bg-[#EC6523] rounded-lg hover:bg-[#D4551A] disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {seeding ? 'Memuat...' : 'Muat Data Awal'}
              </button>
            )}
            <span className="hidden sm:inline text-xs text-[#71717A]">{userEmail}</span>
          </div>
        </header>

        <main className="flex-1 p-4 pb-24 md:p-6 lg:p-8 lg:pb-8 max-w-[1280px] w-full mx-auto">
          {banner && (
            <div className="mb-6 p-3.5 text-xs bg-white border border-[#EFE8E2] rounded flex items-center justify-between">
              <span className="text-[#1E1E24]">{banner}</span>
              <button type="button" onClick={() => setBanner('')} className="text-[#71717A] hover:text-[#1E1E24] cursor-pointer">
                Tutup
              </button>
            </div>
          )}

          {loading && !hasLoadedOnce ? (
            <div className="space-y-4">
              <div className="h-24 bg-[#F3E7DD] rounded animate-pulse" />
              <div className="h-64 bg-[#F3E7DD] rounded animate-pulse" />
            </div>
          ) : (
            <>
              {/* RINGKASAN */}
              {section === 'ringkasan' && (
                <div className="space-y-8">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <h1 className="font-display text-3xl font-bold text-[#1E1E24]">
                        Ringkasan Operasional Dapil
                      </h1>
                      <p className="mt-1 text-sm text-[#52525B]">
                        {siteConfig.councilLevel} · Dapil {siteConfig.constituencyName} · Periode {siteConfig.termPeriod}
                      </p>
                    </div>
                    {userRole === 'admin' && (
                      <button
                        type="button"
                        onClick={handleSeed}
                        disabled={seeding}
                        className="px-4 py-2 text-xs font-medium text-[#1E1E24] bg-white border border-[#EFE8E2] rounded hover:bg-[#FDF0E8] cursor-pointer"
                      >
                        {seeding ? 'Memuat...' : 'Sinkronkan Data Contoh'}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#EFE8E2] bg-white divide-y lg:divide-y-0 lg:divide-x divide-[#EFE8E2] rounded-xl">
                    <div className="p-5">
                      <p className="text-xs text-[#71717A]">Total Aspirasi</p>
                      <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[#1E1E24]">
                        {summary.total}
                      </p>
                      <p className="mt-1 text-xs text-[#52525B]">{summary.activeCount} dalam proses</p>
                    </div>
                    <div className="p-5">
                      <p className="text-xs text-[#71717A]">Terealisasi / Selesai</p>
                      <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[#14532D]">
                        {summary.realizedOrDone}
                      </p>
                      <p className="mt-1 text-xs text-[#52525B]">Estimasi {formatRupiah(summary.totalBudget)}</p>
                    </div>
                    <div className="p-5">
                      <p className="text-xs text-[#71717A]">Kunjungan Tercatat</p>
                      <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[#1E1E24]">
                        {visits.length}
                      </p>
                      <p className="mt-1 text-xs text-[#52525B]">Reses &amp; monitoring</p>
                    </div>
                    <div className="p-5">
                      <p className="text-xs text-[#71717A]">Relawan Aktif</p>
                      <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[#C2410C]">
                        {volunteers.filter((v) => v.status === 'Disetujui').length}
                      </p>
                      <p className="mt-1 text-xs text-[#52525B]">
                        {volunteers.filter((v) => v.status === 'Menunggu').length} menunggu verifikasi
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                    <div className="lg:col-span-7 bg-white border border-[#EFE8E2] rounded-xl p-6">
                      <h2 className="font-display text-lg font-bold text-[#1E1E24]">
                        Distribusi Tahapan Aspirasi
                      </h2>
                      <div className="mt-4 divide-y divide-[#EFE8E2] text-sm">
                        {ASPIRATION_STATUS_ORDER.map((status) => (
                          <div key={status} className="py-2.5 flex items-center justify-between gap-4">
                            <span className={`font-medium ${getStatusToneClasses(status)}`}>{status}</span>
                            <div className="flex items-center gap-3 flex-1 max-w-[260px]">
                              <div className="flex-1 h-1.5 bg-[#F3E7DD] rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-[#EC6523]"
                                  style={{
                                    width: `${summary.total ? Math.round((summary.byStatus[status] / summary.total) * 100) : 0}%`,
                                  }}
                                />
                              </div>
                              <span className="font-mono text-xs tabular-nums w-6 text-right">
                                {summary.byStatus[status]}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="lg:col-span-5 bg-white border border-[#EFE8E2] rounded-xl p-6">
                      <h2 className="font-display text-lg font-bold text-[#1E1E24]">
                        Aspirasi Terbaru
                      </h2>
                      <div className="mt-4 divide-y divide-[#EFE8E2]">
                        {aspirations.length === 0 ? (
                          <p className="py-8 text-xs text-[#71717A] text-center">
                            Belum ada aspirasi tercatat. Gunakan tombol &ldquo;Muat Data Awal&rdquo; untuk mengisi contoh.
                          </p>
                        ) : (
                          aspirations.slice(0, 5).map((a) => (
                            <button
                              key={a.id}
                              type="button"
                              onClick={() => {
                                setSection('aspirasi');
                                openAspirationDrawer(a);
                              }}
                              className="w-full text-left py-3 hover:bg-[#FAF8F6] transition-colors cursor-pointer"
                            >
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-mono text-[#71717A] tabular-nums">{a.ticketNumber}</span>
                                <span className={`font-medium ${getStatusToneClasses(a.status)}`}>{a.status}</span>
                              </div>
                              <p className="mt-1 text-sm font-medium text-[#1E1E24] truncate">{a.title}</p>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* WILAYAH DAPIL */}
              {section === 'wilayah' && (
                <div className="space-y-6">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-[#1E1E24]">
                      Wilayah Daerah Pemilihan
                    </h1>
                    <p className="mt-1 text-xs text-[#52525B]">
                      Struktur wilayah disusun bertingkat melalui parent_id untuk mendukung dapil kabupaten, kota, maupun kecamatan.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    <div className="lg:col-span-7">
                      <DapilMap
                        regions={regions}
                        selectedRegionId={selectedMapRegion?.id ?? null}
                        onSelectRegion={setSelectedMapRegion}
                        heightClass="h-[420px]"
                      />
                    </div>
                    <div className="lg:col-span-5 bg-white border border-[#EFE8E2] rounded-xl p-5 max-h-[420px] overflow-y-auto space-y-3">
                      <h2 className="text-xs font-semibold text-[#1E1E24]">Hierarki Wilayah</h2>
                      {regionTree.map((parent) => (
                        <div key={parent.id}>
                          <button
                            type="button"
                            onClick={() => setSelectedMapRegion(parent)}
                            className="w-full text-left py-1.5 text-sm font-medium flex justify-between hover:text-[#EC6523] cursor-pointer"
                          >
                            <span>{parent.name}</span>
                            <span className="font-mono text-xs text-[#71717A] tabular-nums">{parent.code}</span>
                          </button>
                          {parent.children.length > 0 && (
                            <div className="pl-4 border-l border-[#EFE8E2] space-y-1">
                              {parent.children.map((child) => (
                                <button
                                  key={child.id}
                                  type="button"
                                  onClick={() => setSelectedMapRegion(child)}
                                  className="w-full text-left py-1 text-xs text-[#52525B] flex justify-between hover:text-[#1E1E24] cursor-pointer"
                                >
                                  <span>{child.name}</span>
                                  <span className="font-mono tabular-nums">{child.aspirationCount} asp</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {userRole === 'admin' && (
                    <form onSubmit={handleCreateRegion} className="bg-white border border-[#EFE8E2] rounded-xl p-6 space-y-4">
                      <h2 className="font-display text-lg font-bold text-[#1E1E24]">Tambah Wilayah Baru</h2>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <input required type="text" placeholder="Kode (cth: 32.15.20)" value={regCode} onChange={(e) => setRegCode(e.target.value)} className="px-3 py-2 text-sm font-mono bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                        <input required type="text" placeholder="Nama wilayah" value={regName} onChange={(e) => setRegName(e.target.value)} className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                        <select value={regKind} onChange={(e) => setRegKind(e.target.value as 'kabupaten' | 'kota' | 'kecamatan')} className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded">
                          <option value="kabupaten">Kabupaten</option>
                          <option value="kota">Kota</option>
                          <option value="kecamatan">Kecamatan</option>
                        </select>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <select value={regParentId} onChange={(e) => setRegParentId(e.target.value)} className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded">
                          <option value="">Tanpa induk (level atas)</option>
                          {regions.filter((r) => r.kind !== 'kecamatan').map((r) => (
                            <option key={r.id} value={r.id}>Induk: {r.name}</option>
                          ))}
                        </select>
                        <input type="number" step="any" placeholder="Latitude" value={regLat} onChange={(e) => setRegLat(e.target.value)} className="px-3 py-2 text-sm font-mono bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                        <input type="number" step="any" placeholder="Longitude" value={regLng} onChange={(e) => setRegLng(e.target.value)} className="px-3 py-2 text-sm font-mono bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                      </div>
                      <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#EC6523] rounded hover:bg-[#D4551A] cursor-pointer">
                        Simpan Wilayah
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* KUNJUNGAN & RESES */}
              {section === 'kunjungan' && (
                <div className="space-y-6">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-[#1E1E24]">Kunjungan &amp; Reses</h1>
                    <p className="mt-1 text-xs text-[#52525B]">Catatan lapangan, jumlah hadir, dan ringkasan hasil serap aspirasi.</p>
                  </div>

                  <div className="bg-white border border-[#EFE8E2] rounded-xl overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-[#EFE8E2] bg-[#FAF8F6] text-xs font-medium text-[#52525B]">
                          <th className="px-4 py-3">Tanggal</th>
                          <th className="px-4 py-3">Jenis</th>
                          <th className="px-4 py-3">Lokasi</th>
                          <th className="px-4 py-3">Wilayah</th>
                          <th className="px-4 py-3 text-right">Hadir</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFE8E2]">
                        {visits.length === 0 ? (
                          <tr><td colSpan={5} className="px-4 py-10 text-center text-xs text-[#71717A]">Belum ada kunjungan tercatat.</td></tr>
                        ) : (
                          visits.map((v) => (
                            <tr key={v.id} className="hover:bg-[#FAF8F6]/70">
                              <td className="px-4 py-3 text-xs tabular-nums whitespace-nowrap">{formatDateId(v.date)}</td>
                              <td className="px-4 py-3 text-xs font-medium text-[#C2410C]">{v.kind}</td>
                              <td className="px-4 py-3">
                                <p className="font-medium text-[#1E1E24]">{v.location}</p>
                                {v.report && <p className="text-xs text-[#71717A] mt-0.5 line-clamp-1">{v.report}</p>}
                              </td>
                              <td className="px-4 py-3 text-xs text-[#52525B]">{v.regionName || v.regionId}</td>
                              <td className="px-4 py-3 text-right font-mono tabular-nums">{v.attendeesCount}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <form onSubmit={handleCreateVisit} className="bg-white border border-[#EFE8E2] rounded-xl p-6 space-y-4">
                    <h2 className="font-display text-lg font-bold text-[#1E1E24]">Catat Kunjungan Baru</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                      <select value={visRegionId} onChange={(e) => setVisRegionId(e.target.value)} className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded">
                        {regions.map((r) => (<option key={r.id} value={r.id}>{r.name}</option>))}
                      </select>
                      <input type="date" value={visDate} onChange={(e) => setVisDate(e.target.value)} className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                      <select value={visKind} onChange={(e) => setVisKind(e.target.value as VisitKind)} className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded">
                        <option value="Reses">Reses</option>
                        <option value="Kunjungan Kerja">Kunjungan Kerja</option>
                        <option value="Serap Aspirasi">Serap Aspirasi</option>
                        <option value="Monitoring Program">Monitoring Program</option>
                      </select>
                      <input type="number" min="0" placeholder="Jumlah hadir" value={visAttendees} onChange={(e) => setVisAttendees(e.target.value)} className="px-3 py-2 text-sm font-mono bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                    </div>
                    <input required type="text" placeholder="Lokasi / balai desa / pendopo" value={visLocation} onChange={(e) => setVisLocation(e.target.value)} className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                    <textarea rows={2} placeholder="Ringkasan laporan kunjungan" value={visReport} onChange={(e) => setVisReport(e.target.value)} className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                    <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#EC6523] rounded hover:bg-[#D4551A] cursor-pointer">
                      Simpan Kunjungan
                    </button>
                  </form>
                </div>
              )}

              {/* ASPIRASI */}
              {section === 'aspirasi' && (
                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div>
                      <h1 className="font-display text-2xl font-bold text-[#1E1E24]">Kelola Aspirasi Warga</h1>
                      <p className="mt-1 text-xs text-[#52525B]">Setiap perubahan status tercatat otomatis di aspiration_logs dan memperbarui indeks cek tiket publik.</p>
                    </div>
                    <input
                      type="search"
                      placeholder="Cari tiket, judul, atau pelapor..."
                      value={aspSearch}
                      onChange={(e) => setAspSearch(e.target.value)}
                      className="px-3.5 py-2 text-xs bg-white border border-[#EFE8E2] rounded w-full sm:w-64"
                    />
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(['Semua', ...ASPIRATION_STATUS_ORDER] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setAspFilter(st)}
                        className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors cursor-pointer ${
                          aspFilter === st
                            ? 'bg-[#EC6523] text-white border-[#EC6523]'
                            : 'bg-white text-[#52525B] border-[#EFE8E2] hover:text-[#1E1E24]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>

                  <div className="bg-white border border-[#EFE8E2] rounded-xl overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-[#EFE8E2] bg-[#FAF8F6] text-xs font-medium text-[#52525B]">
                          <th className="px-4 py-3">Tiket</th>
                          <th className="px-4 py-3">Judul Usulan</th>
                          <th className="px-4 py-3">Pelapor</th>
                          <th className="px-4 py-3">Wilayah</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3 text-right">Tindak Lanjut</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFE8E2]">
                        {filteredAspirations.length === 0 ? (
                          <tr><td colSpan={6} className="px-4 py-10 text-center text-xs text-[#71717A]">Tidak ada aspirasi yang sesuai filter.</td></tr>
                        ) : (
                          filteredAspirations.map((a) => (
                            <tr key={a.id} className="hover:bg-[#FAF8F6]/70">
                              <td className="px-4 py-3 font-mono text-xs tabular-nums text-[#1E1E24] whitespace-nowrap">
                                {a.ticketNumber}
                              </td>
                              <td className="px-4 py-3">
                                <p className="font-medium text-[#1E1E24] max-w-xs truncate">{a.title}</p>
                                <p className="text-[11px] text-[#71717A]">{a.category} · {a.priority}</p>
                              </td>
                              <td className="px-4 py-3 text-xs text-[#52525B]">
                                <p>{a.reporterName}</p>
                                <p className="font-mono text-[#71717A]">{a.reporterContact}</p>
                              </td>
                              <td className="px-4 py-3 text-xs text-[#52525B]">{a.regionName || a.regionId}</td>
                              <td className={`px-4 py-3 text-xs font-semibold ${getStatusToneClasses(a.status)}`}>{a.status}</td>
                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => openAspirationDrawer(a)}
                                  className="text-xs font-medium text-[#C2410C] hover:underline cursor-pointer"
                                >
                                  Buka Detail
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* SAPA WARGA */}
              {section === 'sapa_warga' && (
                <DashboardSapaWargaTab
                  aspirations={aspirations}
                  regions={regions}
                  siteConfig={siteConfig}
                />
              )}

              {/* RELAWAN (terpisah dari penerima bantuan) */}
              {section === 'relawan' && (
                <div className="space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                      <h1 className="font-display text-2xl font-bold text-[#1E1E24]">Direktori Relawan</h1>
                      <p className="mt-1 text-xs text-[#52525B]">
                        Data relawan dikelola terpisah dan tidak dihubungkan dengan data kelompok penerima bantuan.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={bulkWaTargets.length === 0}
                      onClick={() => setBulkWaOpen(true)}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#16A34A] rounded-xl hover:bg-[#15803D] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                    >
                      <MessageCircle className="w-4 h-4" />
                      {selectedVisibleVolunteers.length > 0
                        ? `Kirim WA Massal (${selectedVisibleVolunteers.length} Dipilih)`
                        : `Kirim WA Massal (${filteredVolunteers.length})`}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {(['Semua', 'Disetujui', 'Menunggu', 'Nonaktif'] as const).map((status) => {
                        const count =
                          status === 'Semua'
                            ? volunteers.length
                            : volunteers.filter((v) => v.status === status).length;
                        const active = volFilter === status;
                        return (
                          <button
                            key={status}
                            type="button"
                            onClick={() => setVolFilter(status)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#FDF0E8] border-[#EC6523] text-[#C2410C]'
                                : 'bg-white border-[#EFE8E2] text-[#52525B] hover:bg-[#FAF8F6]'
                            }`}
                          >
                            {status} <span className="font-mono tabular-nums ml-1">{count}</span>
                          </button>
                        );
                      })}
                    </div>

                    {selectedVisibleVolunteers.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedVolIds([])}
                        className="text-xs font-medium text-[#6B7280] hover:text-[#1E1E24] hover:underline cursor-pointer"
                      >
                        Bersihkan pilihan ({selectedVisibleVolunteers.length})
                      </button>
                    )}
                  </div>

                  {/* Mobile Card List */}
                  <div className="md:hidden space-y-3">
                    {filteredVolunteers.length === 0 ? (
                      <div className="bg-white border border-[#EFE8E2] rounded-xl px-4 py-10 text-center text-xs text-[#71717A]">
                        Belum ada data relawan pada filter ini.
                      </div>
                    ) : (
                      filteredVolunteers.map((v) => {
                        const isSelected = selectedVolIds.includes(v.id);
                        const quickWaUrl = buildWhatsAppUrl(
                          v.contact,
                          `Halo ${v.name}, salam dari Sekretariat ${siteConfig.brandWordmark}.`
                        );
                        const statusBadgeClass =
                          v.status === 'Disetujui'
                            ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                            : v.status === 'Nonaktif'
                              ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                              : 'bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA]';
                        return (
                          <div
                            key={`mob-${v.id}`}
                            className={`border border-[#EFE8E2] rounded-xl p-4 space-y-3 ${
                              isSelected ? 'bg-[#FDF0E8]/45 border-[#F0C7AB]' : 'bg-white'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  aria-label={`Pilih relawan ${v.name}`}
                                  checked={isSelected}
                                  onChange={() => toggleVolunteerSelection(v.id)}
                                  className="mt-0.5 w-4 h-4 rounded border-[#D4C8BE] accent-[#EC6523] cursor-pointer shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-[#1E1E24] truncate">{v.name}</p>
                                  <p className="font-mono text-xs tabular-nums text-[#52525B]">{v.contact}</p>
                                </div>
                              </div>
                              <span className={`px-2 py-0.5 text-[11px] font-medium rounded border shrink-0 ${statusBadgeClass}`}>
                                {v.status}
                              </span>
                            </div>
                            <div className="text-xs space-y-0.5 pl-6">
                              <p className="font-medium text-[#1E1E24]">{v.roleTitle}</p>
                              <p className="text-[#6B7280]">{v.regionName || v.regionId} · {v.skills}</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 pl-6 pt-2 border-t border-[#F3ECE6]">
                              <button
                                type="button"
                                onClick={() => setActiveCardVol(v)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#C2410C] bg-[#FDF0E8] border border-[#F6DEC9] rounded-lg hover:bg-[#FBE3D2] cursor-pointer"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                Kartu
                              </button>
                              {quickWaUrl && (
                                <a
                                  href={quickWaUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Kirim WhatsApp ke ${v.name}`}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#166534] bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg hover:bg-[#BBF7D0]"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  WA
                                </a>
                              )}
                              {(userRole === 'admin' || userRole === 'koordinator_wilayah') && v.status !== 'Disetujui' && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await updateVolunteerStatus(v, 'Disetujui');
                                    await loadData();
                                  }}
                                  className="text-xs font-medium text-[#14532D] hover:underline cursor-pointer ml-auto"
                                >
                                  Setujui
                                </button>
                              )}
                              {(userRole === 'admin' || userRole === 'koordinator_wilayah') && v.status === 'Disetujui' && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await updateVolunteerStatus(v, 'Nonaktif');
                                    await loadData();
                                  }}
                                  className="text-xs font-medium text-[#991B1B] hover:underline cursor-pointer ml-auto"
                                >
                                  Nonaktifkan
                                </button>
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
                              aria-label="Pilih semua relawan"
                              checked={allVisibleVolsSelected}
                              onChange={toggleSelectAllVolunteers}
                              className="w-4 h-4 rounded border-[#D4C8BE] accent-[#EC6523] cursor-pointer"
                            />
                          </th>
                          <th className="px-4 py-3">Nama</th>
                          <th className="px-4 py-3">Kontak</th>
                          <th className="px-4 py-3">Wilayah</th>
                          <th className="px-4 py-3">Peran &amp; Keahlian</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFE8E2]">
                        {filteredVolunteers.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-10 text-center text-xs text-[#71717A]">
                              Belum ada data relawan pada filter ini.
                            </td>
                          </tr>
                        ) : (
                          filteredVolunteers.map((v) => {
                            const isSelected = selectedVolIds.includes(v.id);
                            const quickWaUrl = buildWhatsAppUrl(
                              v.contact,
                              `Halo ${v.name}, salam dari Sekretariat ${siteConfig.brandWordmark}.`
                            );
                            const statusBadgeClass =
                              v.status === 'Disetujui'
                                ? 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]'
                                : v.status === 'Nonaktif'
                                  ? 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                                  : 'bg-[#FFF7ED] text-[#9A3412] border-[#FED7AA]';
                            return (
                              <tr
                                key={v.id}
                                className={`hover:bg-[#FAF8F6]/70 ${isSelected ? 'bg-[#FDF0E8]/45' : ''}`}
                              >
                                <td className="px-4 py-3">
                                  <input
                                    type="checkbox"
                                    aria-label={`Pilih relawan ${v.name}`}
                                    checked={isSelected}
                                    onChange={() => toggleVolunteerSelection(v.id)}
                                    className="w-4 h-4 rounded border-[#D4C8BE] accent-[#EC6523] cursor-pointer"
                                  />
                                </td>
                                <td className="px-4 py-3 font-medium text-[#1E1E24] whitespace-nowrap">{v.name}</td>
                                <td className="px-4 py-3 font-mono text-xs tabular-nums text-[#52525B] whitespace-nowrap">
                                  {v.contact}
                                </td>
                                <td className="px-4 py-3 text-xs text-[#52525B] whitespace-nowrap">
                                  {v.regionName || v.regionId}
                                </td>
                                <td className="px-4 py-3 text-xs">
                                  <p className="font-medium text-[#1E1E24]">{v.roleTitle}</p>
                                  <p className="text-[#71717A]">{v.skills}</p>
                                </td>
                                <td className="px-4 py-3 whitespace-nowrap">
                                  <span className={`inline-block px-2 py-0.5 text-[11px] font-medium rounded border ${statusBadgeClass}`}>
                                    {v.status}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setActiveCardVol(v)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#C2410C] bg-[#FDF0E8] border border-[#F6DEC9] rounded-lg hover:bg-[#FBE3D2] transition-colors cursor-pointer"
                                    >
                                      <CreditCard className="w-3.5 h-3.5" />
                                      Kartu
                                    </button>
                                    {quickWaUrl && (
                                      <a
                                        href={quickWaUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        aria-label={`Kirim WhatsApp ke ${v.name}`}
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#166534] bg-[#DCFCE7] border border-[#BBF7D0] rounded-lg hover:bg-[#BBF7D0] transition-colors"
                                      >
                                        <MessageCircle className="w-3.5 h-3.5" />
                                        WA
                                      </a>
                                    )}
                                    {(userRole === 'admin' || userRole === 'koordinator_wilayah') && v.status !== 'Disetujui' && (
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          await updateVolunteerStatus(v, 'Disetujui');
                                          await loadData();
                                        }}
                                        className="text-xs font-medium text-[#14532D] hover:underline cursor-pointer ml-1"
                                      >
                                        Setujui
                                      </button>
                                    )}
                                    {(userRole === 'admin' || userRole === 'koordinator_wilayah') && v.status === 'Disetujui' && (
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          await updateVolunteerStatus(v, 'Nonaktif');
                                          await loadData();
                                        }}
                                        className="text-xs font-medium text-[#991B1B] hover:underline cursor-pointer ml-1"
                                      >
                                        Nonaktifkan
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* PENERIMA BANTUAN */}
              {section === 'bantuan' && (
                <DashboardBantuanTab
                  groups={groups}
                  programs={programs}
                  assistances={assistances}
                  regions={regions}
                  canEdit={canEditAssistance(userRole)}
                  actorName={userName}
                  onRefresh={loadData}
                />
              )}

              {/* BANK KONTAK */}
              {section === 'bank_kontak' && (
                <DashboardBankKontakTab siteConfig={siteConfig} />
              )}

              {/* KONTEN WEBSITE */}
              {section === 'konten' && (
                <div className="space-y-8">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-[#1E1E24]">Konten Website &amp; Konfigurasi Lembaga</h1>
                    <p className="mt-1 text-xs text-[#52525B]">Atur tingkat perwakilan (DPRD Kab/Kota, DPRD Provinsi, DPR RI, DPD RI), profil publik, dan publikasi berita.</p>
                  </div>

                  <form onSubmit={handleSaveConfig} className="bg-white border border-[#EFE8E2] rounded-xl p-6 space-y-4">
                    <h2 className="font-display text-lg font-bold text-[#1E1E24]">Konfigurasi Anggota Dewan</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-[#52525B] mb-1">Nama Lengkap &amp; Gelar</label>
                        <input type="text" value={cfgForm.memberName} onChange={(e) => setCfgForm({ ...cfgForm, memberName: e.target.value })} className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#52525B] mb-1">Tingkat Lembaga</label>
                        <select value={cfgForm.councilLevel} onChange={(e) => setCfgForm({ ...cfgForm, councilLevel: e.target.value as CouncilLevel })} className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded">
                          <option value="DPRD Kab/Kota">DPRD Kab/Kota</option>
                          <option value="DPRD Provinsi">DPRD Provinsi</option>
                          <option value="DPR RI">DPR RI</option>
                          <option value="DPD RI">DPD RI</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#52525B] mb-1">Daerah Pemilihan</label>
                        <input type="text" value={cfgForm.constituencyName} onChange={(e) => setCfgForm({ ...cfgForm, constituencyName: e.target.value })} className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-[#52525B] mb-1">Komisi</label>
                        <input type="text" value={cfgForm.commission} onChange={(e) => setCfgForm({ ...cfgForm, commission: e.target.value })} className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#52525B] mb-1">Alamat Sekretariat</label>
                        <input type="text" value={cfgForm.officeAddress} onChange={(e) => setCfgForm({ ...cfgForm, officeAddress: e.target.value })} className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                      </div>
                    </div>
                    <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#EC6523] rounded hover:bg-[#D4551A] cursor-pointer">
                      Simpan Konfigurasi
                    </button>
                  </form>

                  {/* SCRAPER BERITA OTOMATIS (NASIONAL & LOKAL) */}
                  <form onSubmit={handleScrapeNews} className="bg-white border border-[#EFE8E2] rounded-xl p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div>
                        <h2 className="font-display text-lg font-bold text-[#1E1E24] flex items-center gap-2">
                          <Globe className="w-4 h-4 text-[#EC6523]" />
                          Scraper Berita Otomatis (Nasional &amp; Lokal)
                        </h2>
                        <p className="text-xs text-[#6B7280] mt-0.5">
                          Tempel link artikel berita nasional atau lokal. Sistem otomatis mengambil judul, ringkasan, gambar sampul, dan tanggal terbit.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={refreshingScrapes}
                        onClick={handleRefreshAllScraped}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#C2410C] bg-[#FDF0E8] border border-[#F6DEC9] rounded-lg hover:bg-[#FBE3D2] disabled:opacity-60 cursor-pointer shrink-0"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${refreshingScrapes ? 'animate-spin' : ''}`} />
                        {refreshingScrapes ? 'Menyegarkan...' : 'Segarkan Semua Link'}
                      </button>
                    </div>

                    {scrapeMsg && (
                      <div className="p-3 text-xs text-[#14532D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg">
                        {scrapeMsg}
                      </div>
                    )}
                    {scrapeError && (
                      <div className="p-3 text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg">
                        {scrapeError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div className="sm:col-span-2 relative">
                        <Link2 className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          required
                          type="url"
                          placeholder="https://contoh-portal-berita.id/artikel..."
                          value={scrapeUrl}
                          onChange={(e) => setScrapeUrl(e.target.value)}
                          className="w-full pl-9 pr-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523]"
                        />
                      </div>
                      <select
                        aria-label="Kategori berita scraper"
                        value={scrapeScope}
                        onChange={(e) => setScrapeScope(e.target.value as 'Nasional' | 'Lokal')}
                        className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523]"
                      >
                        <option value="Nasional">Berita Nasional</option>
                        <option value="Lokal">Berita Lokal</option>
                      </select>
                      <input
                        type="text"
                        placeholder={scrapeScope === 'Nasional' ? 'Label (mis. Nasional)' : 'Kota/Kecamatan lokal'}
                        value={scrapeRegion}
                        onChange={(e) => setScrapeRegion(e.target.value)}
                        className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded-lg focus:outline-none focus:border-[#EC6523]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={scraping}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#EC6523] rounded-lg hover:bg-[#D4551A] disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${scraping ? 'animate-spin' : ''}`} />
                      {scraping ? 'Mengambil Artikel...' : 'Ambil & Terbitkan Otomatis'}
                    </button>
                  </form>

                  {/* BERITA CALEG / ANGGOTA DEWAN (DITULIS SENDIRI) */}
                  <form onSubmit={handleCreatePost} className="bg-white border border-[#EFE8E2] rounded-xl p-6 space-y-4">
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#1E1E24]">Tulis Berita Caleg / Anggota Dewan</h2>
                      <p className="text-xs text-[#6B7280] mt-0.5">
                        Berita kegiatan, rilis resmi, opini, dan galeri yang ditulis langsung oleh tim untuk profil publik.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <input type="text" placeholder="Judul publikasi" value={postTitle} onChange={(e) => setPostTitle(e.target.value)} className="sm:col-span-2 px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                      <select value={postKind} onChange={(e) => setPostKind(e.target.value as PostKind)} className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded">
                        <option value="Berita">Berita Anggota</option>
                        <option value="Opini">Opini</option>
                        <option value="Galeri">Galeri</option>
                      </select>
                    </div>
                    <input type="text" placeholder="Wilayah terkait" value={postRegion} onChange={(e) => setPostRegion(e.target.value)} className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                    <input type="text" placeholder="Ringkasan singkat" value={postExcerpt} onChange={(e) => setPostExcerpt(e.target.value)} className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                    <textarea rows={3} placeholder="Isi lengkap berita" value={postBody} onChange={(e) => setPostBody(e.target.value)} className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                    <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#EC6523] rounded hover:bg-[#D4551A] cursor-pointer">
                      Terbitkan Berita Anggota
                    </button>
                  </form>

                  <div className="bg-white border border-[#EFE8E2] rounded-xl divide-y divide-[#EFE8E2]">
                    {posts.map((p) => {
                      const scope = p.categoryScope || 'Caleg';
                      const scopeBadge =
                        scope === 'Nasional'
                          ? 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]'
                          : scope === 'Lokal'
                            ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                            : 'bg-[#FDF0E8] text-[#C2410C] border-[#F6DEC9]';
                      return (
                        <div key={p.id} className="p-4 flex items-center justify-between gap-4">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${scopeBadge}`}>
                                {scope === 'Caleg' ? 'Berita Caleg' : `Berita ${scope}`}
                              </span>
                              <p className="text-sm font-medium text-[#1E1E24] truncate">{p.title}</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-[#71717A]">
                              <span>{p.kind} · {p.regionName} · {p.publishedAt}</span>
                              {p.sourceUrl && (
                                <a
                                  href={p.sourceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[#C2410C] hover:underline"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  {p.sourceName || 'Sumber'}
                                </a>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Hapus ${p.title}`}
                            onClick={async () => {
                              await deletePostRecord(p.id);
                              await loadData();
                              await onSiteConfigUpdated();
                            }}
                            className="p-2 text-[#991B1B] hover:bg-[#FEF2F2] rounded cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* LAPORAN & EKSPOR CSV */}
              {section === 'laporan' && (
                <div className="space-y-6">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-[#1E1E24]">Laporan &amp; Ekspor Data</h1>
                    <p className="mt-1 text-xs text-[#52525B]">Rekapitulasi data operasional untuk kebutuhan pelaporan anggota dewan dan evaluasi dapil.</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="bg-white border border-[#EFE8E2] rounded-xl p-6 flex flex-col justify-between">
                      <div>
                        <h2 className="font-display text-lg font-bold text-[#1E1E24]">Rekap Aspirasi</h2>
                        <p className="mt-2 text-xs text-[#52525B]">{aspirations.length} tiket tercatat dengan estimasi anggaran {formatRupiah(summary.totalBudget)}.</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          downloadCsv(
                            'rekap-aspirasi.csv',
                            ['Tiket', 'Pelapor', 'Kontak', 'Wilayah', 'Kategori', 'Judul', 'Status', 'Prioritas', 'Estimasi Biaya'],
                            aspirations.map((a) => [a.ticketNumber, a.reporterName, a.reporterContact, a.regionName, a.category, a.title, a.status, a.priority, a.estimatedBudget])
                          )
                        }
                        className="mt-5 inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-white bg-[#EC6523] rounded hover:bg-[#D4551A] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Unduh CSV Aspirasi
                      </button>
                    </div>

                    <div className="bg-white border border-[#EFE8E2] rounded-xl p-6 flex flex-col justify-between">
                      <div>
                        <h2 className="font-display text-lg font-bold text-[#1E1E24]">Rekap Kunjungan</h2>
                        <p className="mt-2 text-xs text-[#52525B]">{visits.length} agenda reses dan kunjungan kerja lapangan.</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          downloadCsv(
                            'rekap-kunjungan.csv',
                            ['Tanggal', 'Jenis', 'Wilayah', 'Lokasi', 'Jumlah Hadir', 'Laporan'],
                            visits.map((v) => [v.date, v.kind, v.regionName, v.location, v.attendeesCount, v.report])
                          )
                        }
                        className="mt-5 inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-white bg-[#EC6523] rounded hover:bg-[#D4551A] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Unduh CSV Kunjungan
                      </button>
                    </div>

                    <div className="bg-white border border-[#EFE8E2] rounded-xl p-6 flex flex-col justify-between">
                      <div>
                        <h2 className="font-display text-lg font-bold text-[#1E1E24]">Rekap Bantuan</h2>
                        <p className="mt-2 text-xs text-[#52525B]">{assistances.length} penyaluran bantuan kepada kelompok penerima terverifikasi.</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          downloadCsv(
                            'rekap-bantuan.csv',
                            ['Kelompok', 'Program', 'Nilai', 'Status', 'Tanggal Serah', 'Bukti'],
                            assistances.map((a) => [a.groupName, a.programName, a.valueAmount, a.status, a.handoverDate, a.evidenceKey])
                          )
                        }
                        className="mt-5 inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium text-white bg-[#EC6523] rounded hover:bg-[#D4551A] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Unduh CSV Bantuan
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* PENGGUNA */}
              {section === 'pengguna' && (
                <div className="space-y-6">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-[#1E1E24]">Pengguna &amp; Hak Akses</h1>
                    <p className="mt-1 text-xs text-[#52525B]">Kelola peran akun tim internal serta pembatasan akses per wilayah dapil.</p>
                  </div>

                  <div className="bg-white border border-[#EFE8E2] rounded-xl overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-[#EFE8E2] bg-[#FAF8F6] text-xs font-medium text-[#52525B]">
                          <th className="px-4 py-3">Nama</th>
                          <th className="px-4 py-3">Email</th>
                          <th className="px-4 py-3">Peran</th>
                          <th className="px-4 py-3">Cakupan Wilayah</th>
                          <th className="px-4 py-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFE8E2]">
                        {staffUsers.length === 0 ? (
                          <tr><td colSpan={5} className="px-4 py-8 text-center text-xs text-[#71717A]">Belum ada pengguna tambahan selain Admin utama.</td></tr>
                        ) : (
                          staffUsers.map((u) => (
                            <tr key={u.id}>
                              <td className="px-4 py-3 font-medium text-[#1E1E24]">{u.name}</td>
                              <td className="px-4 py-3 text-xs text-[#52525B]">{u.email}</td>
                              <td className="px-4 py-3 text-xs font-medium text-[#C2410C]">{ROLE_LABELS[u.role]}</td>
                              <td className="px-4 py-3 text-xs font-mono text-[#71717A]">
                                {u.regionIds?.length ? u.regionIds.join(', ') : 'Semua wilayah'}
                              </td>
                              <td className="px-4 py-3 text-xs">{u.active ? 'Aktif' : 'Nonaktif'}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <form onSubmit={handleSaveStaff} className="bg-white border border-[#EFE8E2] rounded-xl p-6 space-y-4">
                    <h2 className="font-display text-lg font-bold text-[#1E1E24]">Daftarkan / Perbarui Pengguna Tim</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <input required type="text" placeholder="Nama lengkap" value={staffName} onChange={(e) => setStaffName(e.target.value)} className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                      <input required type="email" placeholder="Email tim" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <input type="password" placeholder="Kata sandi (min. 8 karakter)" value={staffPassword} onChange={(e) => setStaffPassword(e.target.value)} className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                      <select value={staffRoleInput} onChange={(e) => setStaffRoleInput(e.target.value as StaffRole)} className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded">
                        <option value="anggota_dewan">Anggota Dewan</option>
                        <option value="admin">Admin</option>
                        <option value="tenaga_ahli">Tenaga Ahli</option>
                        <option value="koordinator_wilayah">Koordinator Wilayah</option>
                        <option value="relawan_lapangan">Relawan Lapangan</option>
                      </select>
                      <input type="text" placeholder="ID wilayah dipisah koma" value={staffRegionsText} onChange={(e) => setStaffRegionsText(e.target.value)} className="px-3 py-2 text-sm font-mono bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                    </div>
                    <p className="text-[11px] text-[#6B7280]">
                      Untuk pengguna baru, kata sandi wajib diisi (minimal 8 karakter). Untuk memperbarui peran pengguna yang sudah ada, biarkan kata sandi kosong jika tidak ingin menggantinya.
                    </p>
                    <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#EC6523] rounded hover:bg-[#D4551A] cursor-pointer">
                      Simpan Pengguna
                    </button>
                  </form>
                </div>
              )}

              {/* API ANDROID */}
              {section === 'api_android' && userRole === 'admin' && (
                <DashboardApiTab siteConfig={siteConfig} />
              )}

              {/* AUDIT LOG */}
              {section === 'audit' && (
                <div className="space-y-6">
                  <div>
                    <h1 className="font-display text-2xl font-bold text-[#1E1E24]">Log Aktivitas Sistem</h1>
                    <p className="mt-1 text-xs text-[#52525B]">Rekam jejak perubahan data yang bersifat append-only untuk akuntabilitas tim.</p>
                  </div>
                  <div className="bg-white border border-[#EFE8E2] rounded-xl overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[#EFE8E2] bg-[#FAF8F6] text-[#52525B]">
                          <th className="px-4 py-3">Waktu</th>
                          <th className="px-4 py-3">Pengguna</th>
                          <th className="px-4 py-3">Aksi</th>
                          <th className="px-4 py-3">Objek</th>
                          <th className="px-4 py-3">Ringkasan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFE8E2]">
                        {auditLogs.length === 0 ? (
                          <tr><td colSpan={5} className="px-4 py-8 text-center text-[#71717A]">Belum ada aktivitas tercatat.</td></tr>
                        ) : (
                          auditLogs.map((log) => (
                            <tr key={log.id}>
                              <td className="px-4 py-3 font-mono tabular-nums text-[#71717A] whitespace-nowrap">
                                {formatDateId(log.createdAt || '')}
                              </td>
                              <td className="px-4 py-3 font-medium text-[#1E1E24]">{log.userName}</td>
                              <td className="px-4 py-3 font-mono text-[#C2410C]">{log.action}</td>
                              <td className="px-4 py-3 text-[#52525B]">{log.objectType}</td>
                              <td className="px-4 py-3 text-[#27272A]">{log.summary}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Aspiration Detail & Status Transition Modal */}
      {activeAsp && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setActiveAsp(null)}
        >
          <div
            className="bg-white border border-[#EFE8E2] rounded-xl max-w-2xl w-full max-h-[88vh] overflow-y-auto p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#EFE8E2] pb-4">
              <div>
                <p className="font-mono text-xs text-[#71717A] tabular-nums">
                  {activeAsp.ticketNumber} · Kode Verifikasi: {activeAsp.verifyCode}
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold text-[#1E1E24]">{activeAsp.title}</h2>
                <p className="mt-1 text-xs text-[#52525B]">
                  {activeAsp.reporterName} ({activeAsp.reporterContact}) · {activeAsp.regionName}
                </p>
              </div>
              <button type="button" aria-label="Tutup detail aspirasi" onClick={() => setActiveAsp(null)} className="p-1.5 hover:bg-[#FDF0E8] rounded cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-sm text-[#27272A] leading-relaxed">{activeAsp.description}</div>

            {(() => {
              const citizenWaUrl = buildWhatsAppUrl(
                activeAsp.reporterContact,
                `Halo Bapak/Ibu ${activeAsp.reporterName}, salam hangat dari Sekretariat ${siteConfig.brandWordmark}. Terkait aspirasi Anda "${activeAsp.title}" (${activeAsp.ticketNumber}) yang saat ini berstatus ${activeAsp.status}, kami ingin menyapa sekaligus mengabarkan perkembangannya.`
              );
              return citizenWaUrl ? (
                <div>
                  <a
                    href={citizenWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#16A34A] rounded-lg hover:bg-[#15803D] transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Sapa Warga via WA
                  </a>
                </div>
              ) : null;
            })()}

            {canEditAspiration && getAllowedNextStatuses(activeAsp.status).length > 0 && (
              <form onSubmit={handleUpdateAspiration} className="pt-4 border-t border-[#EFE8E2] space-y-4">
                <h3 className="text-xs font-semibold text-[#1E1E24]">
                  Perbarui Status Tindak Lanjut (saat ini: {activeAsp.status})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#52525B] mb-1">Status Berikutnya</label>
                    <select value={nextStatus} onChange={(e) => setNextStatus(e.target.value as AspirationStatus)} className="w-full px-3 py-2 text-xs bg-[#FAF8F6] border border-[#EFE8E2] rounded">
                      {getAllowedNextStatuses(activeAsp.status).map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#52525B] mb-1">Prioritas</label>
                    <select value={aspPriority} onChange={(e) => setAspPriority(e.target.value as AspirationPriority)} className="w-full px-3 py-2 text-xs bg-[#FAF8F6] border border-[#EFE8E2] rounded">
                      <option value="Rendah">Rendah</option>
                      <option value="Sedang">Sedang</option>
                      <option value="Tinggi">Tinggi</option>
                      <option value="Mendesak">Mendesak</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#52525B] mb-1">Estimasi Biaya (Rp)</label>
                    <input type="number" min="0" value={aspBudget} onChange={(e) => setAspBudget(e.target.value)} className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                  </div>
                </div>
                <input type="text" placeholder="Penanggung jawab" value={aspAssignee} onChange={(e) => setAspAssignee(e.target.value)} className="w-full px-3 py-2 text-xs bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                <textarea rows={2} placeholder="Catatan tindak lanjut (akan tampil pada cek tiket warga)" value={aspNote} onChange={(e) => setAspNote(e.target.value)} className="w-full px-3 py-2 text-xs bg-[#FAF8F6] border border-[#EFE8E2] rounded" />
                <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#EC6523] rounded hover:bg-[#D4551A] cursor-pointer">
                  Simpan Perubahan Status
                </button>
              </form>
            )}

            <div className="pt-4 border-t border-[#EFE8E2]">
              <h3 className="text-xs font-semibold text-[#1E1E24] mb-3">Riwayat Perubahan Status</h3>
              <div className="space-y-2.5">
                {aspirationLogs
                  .filter((l) => l.aspirationId === activeAsp.id || l.ticketNumber === activeAsp.ticketNumber)
                  .map((l) => (
                    <div key={l.id} className="text-xs pb-2.5 border-b border-[#F3E7DD] last:border-b-0">
                      <p className="font-medium text-[#1E1E24]">
                        {l.oldStatus} → {l.newStatus} · <span className="text-[#71717A] font-normal">{l.actorName}</span>
                      </p>
                      <p className="text-[#52525B] mt-0.5">{l.note}</p>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeCardVol && (
        <VolunteerCardModal
          volunteer={activeCardVol}
          siteConfig={siteConfig}
          onClose={() => setActiveCardVol(null)}
        />
      )}

      {bulkWaOpen && (
        <VolunteerBulkWaModal
          volunteers={bulkWaTargets}
          siteConfig={siteConfig}
          onClose={() => setBulkWaOpen(false)}
        />
      )}

      {/* Mobile Android-style Bottom Navigation Bar for Dashboard */}
      <nav
        aria-label="Navigasi bawah dashboard"
        className="lg:hidden fixed bottom-0 inset-x-0 z-20 bg-white/95 backdrop-blur-md border-t border-[#EFE8E2] shadow-[0_-4px_20px_rgba(30,30,36,0.06)] safe-bottom"
      >
        <div className="grid grid-cols-5 h-16 items-center px-1">
          {mobileBottomItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            const shortLabel =
              item.id === 'sapa_warga'
                ? 'Sapa'
                : item.id === 'bank_kontak'
                  ? 'Kontak'
                  : item.id === 'kunjungan'
                    ? 'Reses'
                    : item.id === 'ringkasan'
                      ? 'Ringkasan'
                      : item.label;
            return (
              <button
                key={`mob-nav-${item.id}`}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer min-w-0"
              >
                <span
                  className={`px-3 py-1 rounded-full transition-colors ${
                    active ? 'bg-[#FDF0E8] text-[#EC6523]' : 'text-[#6B7280]'
                  }`}
                >
                  <Icon className="w-4 h-4" strokeWidth={active ? 2.4 : 1.9} />
                </span>
                <span
                  className={`text-[10px] leading-none font-semibold truncate max-w-full px-0.5 ${
                    active ? 'text-[#EC6523]' : 'text-[#6B7280]'
                  }`}
                >
                  {shortLabel}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            aria-label="Menu dashboard lainnya"
            onClick={() => setSidebarOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 h-full cursor-pointer"
          >
            <span
              className={`px-3 py-1 rounded-full transition-colors ${
                !mobileBottomItems.some((i) => i.id === section)
                  ? 'bg-[#FDF0E8] text-[#EC6523]'
                  : 'text-[#6B7280]'
              }`}
            >
              <Menu className="w-4 h-4" strokeWidth={2} />
            </span>
            <span
              className={`text-[10px] leading-none font-semibold ${
                !mobileBottomItems.some((i) => i.id === section)
                  ? 'text-[#EC6523]'
                  : 'text-[#6B7280]'
              }`}
            >
              Lainnya
            </span>
          </button>
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
}
