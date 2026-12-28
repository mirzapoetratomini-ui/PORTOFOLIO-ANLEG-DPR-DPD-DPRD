import type {
  Aspiration,
  AspirationStatus,
  Region,
  StaffRole,
} from '../types';

export const ASPIRATION_TRANSITIONS: Record<AspirationStatus, AspirationStatus[]> = {
  Masuk: ['Verifikasi'],
  Verifikasi: ['Survei', 'Ditolak'],
  Survei: ['Diusulkan'],
  Diusulkan: ['Disetujui', 'Ditolak'],
  Disetujui: ['Direalisasikan'],
  Ditolak: [],
  Direalisasikan: ['Selesai'],
  Selesai: [],
};

export const ASPIRATION_STATUS_ORDER: AspirationStatus[] = [
  'Masuk',
  'Verifikasi',
  'Survei',
  'Diusulkan',
  'Disetujui',
  'Direalisasikan',
  'Selesai',
  'Ditolak',
];

export const ROLE_LABELS: Record<StaffRole, string> = {
  anggota_dewan: 'Anggota Dewan',
  admin: 'Admin',
  tenaga_ahli: 'Tenaga Ahli',
  koordinator_wilayah: 'Koordinator Wilayah',
  relawan_lapangan: 'Relawan Lapangan',
};

export const ROLE_DESCRIPTIONS: Record<StaffRole, string> = {
  anggota_dewan: 'Melihat seluruh data daerah pemilihan, aspirasi, dan laporan eksekutif.',
  admin: 'Mengelola pengguna, hak akses, konten website publik, wilayah, dan seluruh data.',
  tenaga_ahli: 'Mengolah aspirasi, program kerja, kelompok penerima, dan penyaluran bantuan.',
  koordinator_wilayah: 'Mengakses dan menindaklanjuti aspirasi, kunjungan, dan relawan di wilayah tugasnya.',
  relawan_lapangan: 'Mencatat aspirasi baru dan laporan kunjungan lapangan di wilayah tugasnya.',
};

export type DashboardModule =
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

export function canTransitionAspiration(
  current: AspirationStatus,
  next: AspirationStatus
): boolean {
  if (current === next) return false;
  return ASPIRATION_TRANSITIONS[current].includes(next);
}

export function getAllowedNextStatuses(current: AspirationStatus): AspirationStatus[] {
  return ASPIRATION_TRANSITIONS[current];
}

export function canAccessModule(role: StaffRole, module: DashboardModule): boolean {
  switch (module) {
    case 'ringkasan':
    case 'aspirasi':
    case 'kunjungan':
      return true;
    case 'wilayah':
    case 'sapa_warga':
      return ['admin', 'anggota_dewan', 'tenaga_ahli', 'koordinator_wilayah'].includes(role);
    case 'relawan':
      return ['admin', 'anggota_dewan', 'tenaga_ahli', 'koordinator_wilayah'].includes(role);
    case 'bantuan':
      return ['admin', 'anggota_dewan', 'tenaga_ahli'].includes(role);
    case 'konten':
    case 'pengguna':
    case 'api_android':
      return role === 'admin';
    case 'laporan':
    case 'audit':
    case 'bank_kontak':
      return ['admin', 'anggota_dewan'].includes(role);
  }
}

export function canEditAssistance(role: StaffRole): boolean {
  return role === 'admin' || role === 'tenaga_ahli';
}

export function filterByRegionScope<T extends { regionId: string }>(
  items: T[],
  role: StaffRole,
  regionIds: string[]
): T[] {
  if (role === 'admin' || role === 'anggota_dewan' || role === 'tenaga_ahli') {
    return items;
  }
  const allowed = new Set(regionIds);
  return items.filter((item) => allowed.has(item.regionId));
}

export function maskNik(rawNik: string): string {
  const digits = rawNik.replace(/\D/g, '');
  if (digits.length < 8) return '••••••••••••';
  const start = digits.slice(0, 4);
  const end = digits.slice(-4);
  return `${start}${'•'.repeat(Math.max(4, digits.length - 8))}${end}`;
}

export function encodeNikDemoCipher(rawNik: string): string {
  const digits = rawNik.replace(/\D/g, '');
  const reversed = digits.split('').reverse().join('');
  return `enc_v1_${btoa(reversed).replace(/=+$/, '')}`;
}

export function isValidIndonesianNik(rawNik: string): boolean {
  return /^\d{16}$/.test(rawNik.replace(/\s/g, ''));
}

export function generateTicketPair(
  year: number,
  sequence: number,
  randomSource: () => number = Math.random
): { ticketNumber: string; verifyCode: string; lookupKey: string } {
  const paddedSeq = String(Math.max(1, sequence) % 10000).padStart(4, '0');
  const ticketNumber = `ASP-${year}-${paddedSeq}`;
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let verifyCode = '';
  for (let i = 0; i < 6; i += 1) {
    const idx = Math.floor(randomSource() * alphabet.length);
    verifyCode += alphabet[idx % alphabet.length];
  }
  return {
    ticketNumber,
    verifyCode,
    lookupKey: buildTicketLookupKey(ticketNumber, verifyCode),
  };
}

export function buildTicketLookupKey(ticketNumber: string, verifyCode: string): string {
  return `${ticketNumber.trim().toUpperCase()}--${verifyCode.trim().toUpperCase()}`;
}

export function buildSlug(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 120);
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateId(isoOrDate: string): string {
  if (!isoOrDate) return '-';
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

export function computeAspirationSummary(aspirations: Pick<Aspiration, 'status' | 'estimatedBudget'>[]) {
  const byStatus: Record<AspirationStatus, number> = {
    Masuk: 0,
    Verifikasi: 0,
    Survei: 0,
    Diusulkan: 0,
    Disetujui: 0,
    Ditolak: 0,
    Direalisasikan: 0,
    Selesai: 0,
  };
  let totalBudget = 0;
  for (const item of aspirations) {
    byStatus[item.status] = (byStatus[item.status] ?? 0) + 1;
    if (typeof item.estimatedBudget === 'number' && Number.isFinite(item.estimatedBudget)) {
      totalBudget += item.estimatedBudget;
    }
  }
  const activeCount = aspirations.filter(
    (a) => !['Selesai', 'Ditolak'].includes(a.status)
  ).length;
  const realizedOrDone = byStatus.Direalisasikan + byStatus.Selesai;
  return { total: aspirations.length, byStatus, activeCount, realizedOrDone, totalBudget };
}

export interface RegionTreeNode extends Region {
  children: RegionTreeNode[];
}

export function buildRegionTree(regions: Region[]): RegionTreeNode[] {
  const map = new Map<string, RegionTreeNode>();
  for (const r of regions) {
    map.set(r.id, { ...r, children: [] });
  }
  const roots: RegionTreeNode[] = [];
  for (const node of map.values()) {
    if (node.parentId && map.has(node.parentId)) {
      map.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvDocument(headers: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return lines.join('\n');
}

export function assertVolunteerBeneficiarySeparation(volunteerRecord: Record<string, unknown>): boolean {
  const forbiddenKeys = ['groupId', 'assistanceId', 'beneficiaryId', 'nikMasked', 'nikCiphertext'];
  return forbiddenKeys.every((k) => !(k in volunteerRecord));
}

export function getStatusToneClasses(status: AspirationStatus): string {
  switch (status) {
    case 'Selesai':
    case 'Direalisasikan':
    case 'Disetujui':
      return 'text-[#14532D]';
    case 'Ditolak':
      return 'text-[#991B1B]';
    case 'Diusulkan':
    case 'Survei':
      return 'text-[#C2410C]';
    case 'Verifikasi':
      return 'text-[#92400E]';
    case 'Masuk':
    default:
      return 'text-[#52525B]';
  }
}

export function makeSafeDocId(prefix: string): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${ts}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function normalizeIndonesianPhone(rawPhone: string): string {
  let digits = String(rawPhone ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8')) {
    digits = `62${digits}`;
  }
  if (digits.length < 10 || digits.length > 15) return '';
  return digits;
}

export function buildWhatsAppUrl(rawPhone: string, message: string): string | null {
  const normalized = normalizeIndonesianPhone(rawPhone);
  if (!normalized) return null;
  const encoded = encodeURIComponent(message.trim());
  return encoded ? `https://wa.me/${normalized}?text=${encoded}` : `https://wa.me/${normalized}`;
}

export function renderVolunteerMessageTemplate(
  template: string,
  volunteer: { name: string; regionName?: string; roleTitle: string }
): string {
  return template
    .replaceAll('{nama}', volunteer.name.trim())
    .replaceAll('{wilayah}', (volunteer.regionName || 'wilayah tugas').trim())
    .replaceAll('{peran}', volunteer.roleTitle.trim());
}

export function formatVolunteerCardNumber(volunteerId: string, year = 2026): string {
  const cleaned = String(volunteerId || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  const suffix = cleaned.slice(-6).padStart(6, '0');
  return `RLW-${year}-${suffix}`;
}

export function getVolunteerInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'RL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export interface CitizenContact {
  key: string;
  name: string;
  rawContact: string;
  normalizedPhone: string;
  regionId: string;
  regionName: string;
  latestTicket: string;
  latestStatus: AspirationStatus;
  latestCategory: string;
  latestTitle: string;
  aspirationCount: number;
  latestUpdatedAt: string;
}

export function extractUniqueCitizensFromAspirations(aspirations: Aspiration[]): CitizenContact[] {
  const map = new Map<string, CitizenContact>();
  const sorted = [...aspirations].sort((a, b) =>
    String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))
  );

  for (const asp of sorted) {
    const normalizedPhone = normalizeIndonesianPhone(asp.reporterContact);
    const key = normalizedPhone || `name:${asp.reporterName.trim().toLowerCase()}:${asp.regionId}`;
    const existing = map.get(key);
    if (existing) {
      existing.aspirationCount += 1;
      continue;
    }
    map.set(key, {
      key,
      name: asp.reporterName.trim(),
      rawContact: asp.reporterContact.trim(),
      normalizedPhone,
      regionId: asp.regionId,
      regionName: (asp.regionName || asp.regionId).trim(),
      latestTicket: asp.ticketNumber,
      latestStatus: asp.status,
      latestCategory: asp.category,
      latestTitle: asp.title,
      aspirationCount: 1,
      latestUpdatedAt: asp.updatedAt || asp.createdAt || '',
    });
  }

  return Array.from(map.values());
}

export function renderCitizenGreetingTemplate(
  template: string,
  citizen: Pick<CitizenContact, 'name' | 'regionName' | 'latestTicket' | 'latestStatus' | 'latestCategory'>
): string {
  return template
    .replaceAll('{nama}', citizen.name.trim())
    .replaceAll('{wilayah}', (citizen.regionName || 'daerah pemilihan').trim())
    .replaceAll('{tiket}', citizen.latestTicket.trim())
    .replaceAll('{status}', citizen.latestStatus)
    .replaceAll('{kategori}', citizen.latestCategory.trim());
}


