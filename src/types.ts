export type CouncilLevel = 'DPRD Kab/Kota' | 'DPRD Provinsi' | 'DPR RI' | 'DPD RI';

export type StaffRole =
  | 'anggota_dewan'
  | 'admin'
  | 'tenaga_ahli'
  | 'koordinator_wilayah'
  | 'relawan_lapangan';

export type AspirationStatus =
  | 'Masuk'
  | 'Verifikasi'
  | 'Survei'
  | 'Diusulkan'
  | 'Disetujui'
  | 'Ditolak'
  | 'Direalisasikan'
  | 'Selesai';

export type AspirationPriority = 'Rendah' | 'Sedang' | 'Tinggi' | 'Mendesak';

export type AspirationCategory =
  | 'Infrastruktur & Irigasi'
  | 'Pendidikan'
  | 'Kesehatan'
  | 'UMKM & Koperasi'
  | 'Pertanian'
  | 'Sosial & Lingkungan';

export type RegionKind = 'kabupaten' | 'kota' | 'kecamatan' | 'desa';

export type VisitKind = 'Reses' | 'Kunjungan Kerja' | 'Serap Aspirasi' | 'Monitoring Program';

export type VolunteerStatus = 'Menunggu' | 'Disetujui' | 'Nonaktif';

export type GroupKind =
  | 'Kelompok Tani'
  | 'UMKM'
  | 'Koperasi'
  | 'Majelis/Komunitas'
  | 'Karang Taruna'
  | 'Pendidikan';

export type BudgetSource = 'APBN' | 'APBD Provinsi' | 'APBD Kab/Kota' | 'CSR/Mitra' | 'Swadaya';

export type AssistanceStatus = 'Direncanakan' | 'Diverifikasi' | 'Disalurkan' | 'Selesai';

export type PostKind = 'Berita' | 'Galeri' | 'Opini';

export type NewsScope = 'Caleg' | 'Nasional' | 'Lokal';

export interface SiteConfig {
  memberName: string;
  brandWordmark: string;
  councilLevel: CouncilLevel;
  factionOrParty: string;
  commission: string;
  constituencyName: string;
  termPeriod: string;
  shortBio: string;
  fullBio: string;
  officeAddress: string;
  email: string;
  phone: string;
  whatsapp: string;
  updatedAt?: string;
}

export interface StaffUser {
  id: string;
  uid: string;
  name: string;
  email: string;
  role: StaffRole;
  regionIds: string[];
  twoFactorEnabled?: boolean;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Region {
  id: string;
  code: string;
  name: string;
  kind: RegionKind;
  parentId?: string | null;
  lat: number;
  lng: number;
  aspirationCount: number;
  realizedCount: number;
  programCount: number;
  visitCount: number;
}

export interface Visit {
  id: string;
  regionId: string;
  regionName?: string;
  date: string;
  kind: VisitKind;
  location: string;
  report?: string;
  attendeesCount: number;
  createdByUid: string;
  createdAt?: string;
}

export interface PublicSchedule {
  id: string;
  title: string;
  date: string;
  timeRange: string;
  regionId?: string;
  regionName: string;
  venue: string;
  status: 'Terjadwal' | 'Berlangsung' | 'Selesai';
}

export interface Aspiration {
  id: string;
  ticketNumber: string;
  verifyCode: string;
  reporterName: string;
  reporterContact: string;
  regionId: string;
  regionName?: string;
  category: AspirationCategory;
  title: string;
  description: string;
  status: AspirationStatus;
  priority: AspirationPriority;
  estimatedBudget?: number;
  assigneeName?: string;
  source?: 'Publik' | 'Reses' | 'Lapangan';
  createdAt?: string;
  updatedAt?: string;
}

export interface TicketLookup {
  id?: string;
  ticketNumber: string;
  category: string;
  regionName: string;
  title: string;
  status: AspirationStatus;
  lastNote: string;
  updatedAt: string;
}

export interface AspirationLog {
  id: string;
  aspirationId: string;
  ticketNumber?: string;
  oldStatus: string;
  newStatus: AspirationStatus;
  note: string;
  actorUid?: string;
  actorName: string;
  createdAt?: string;
}

// Intentionally has NO foreign keys linking to groups or assistances
export interface Volunteer {
  id: string;
  name: string;
  contact: string;
  regionId: string;
  regionName?: string;
  roleTitle: string;
  skills: string;
  status: VolunteerStatus;
  consentContact?: boolean;
  approvedAt?: string;
  createdAt?: string;
}

export interface BeneficiaryGroup {
  id: string;
  name: string;
  kind: GroupKind;
  leaderName: string;
  regionId: string;
  regionName?: string;
  legalityNumber: string;
  contactPhone?: string;
  contactAddress?: string;
  consentContact?: boolean;
  memberCount?: number;
  createdAt?: string;
}

export interface GroupMember {
  id: string;
  name: string;
  nikMasked: string;
  nikCiphertext: string;
  roleInGroup?: string;
  contactPhone?: string;
  consentContact?: boolean;
  createdAt?: string;
}

export interface Program {
  id: string;
  name: string;
  budgetSource: BudgetSource;
  year: number;
  agency: string;
  allocatedBudget?: number;
}

export interface Assistance {
  id: string;
  groupId: string;
  groupName?: string;
  programId: string;
  programName?: string;
  aspirationId?: string;
  regionId?: string;
  valueAmount: number;
  status: AssistanceStatus;
  handoverDate?: string;
  evidenceKey?: string;
  createdAt?: string;
}

export interface Post {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  kind: PostKind;
  imageUrl?: string;
  published: boolean;
  publishedAt?: string;
  regionName?: string;
  categoryScope?: NewsScope;
  sourceUrl?: string;
  sourceName?: string;
  isScraped?: boolean;
  lastScrapedAt?: string;
}

export type BankContactSource = 'Relawan' | 'Kelompok Bantuan' | 'Masyarakat/Anggota' | 'Aspirasi';

export interface BankContactItem {
  id: string;
  name: string;
  phone: string;
  normalizedPhone: string;
  source: BankContactSource;
  regionId: string;
  regionName: string;
  roleOrGroup: string;
  address?: string;
  consentContact: boolean;
  createdAt?: string;
}

export interface CampaignPromise {
  id: string;
  sector: string;
  title: string;
  target: string;
  realization?: string;
  progressPercent: number;
  status: 'Dalam Proses' | 'Berjalan' | 'Tercapai';
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  action: string;
  objectType: string;
  objectId?: string;
  summary: string;
  createdAt?: string;
}

export type PublicPage =
  | 'beranda'
  | 'profil'
  | 'kinerja'
  | 'berita'
  | 'galeri'
  | 'peta'
  | 'aspirasi'
  | 'tiket'
  | 'reses'
  | 'relawan'
  | 'kontak'
  | 'privasi';

export type ApiKeyScope =
  | 'read:public'
  | 'read:dashboard'
  | 'write:aspirations'
  | 'write:visits'
  | 'write:volunteers'
  | 'write:news'
  | 'read:contacts'
  | 'write:bantuan';

export interface ApiKeyRecord {
  id: string;
  name: string;
  keyPrefix: string;
  roleBinding: StaffRole;
  scopes: ApiKeyScope[];
  lastUsedAt?: string | null;
  expiresAt?: string | null;
  active: boolean;
  createdAt: string;
}

export type DashboardSection =
  | 'ringkasan'
  | 'wilayah'
  | 'kunjungan'
  | 'aspirasi'
  | 'sapa_warga'
  | 'relawan'
  | 'bantuan'
  | 'bank_kontak'
  | 'konten'
  | 'laporan'
  | 'pengguna'
  | 'api_android'
  | 'audit';
