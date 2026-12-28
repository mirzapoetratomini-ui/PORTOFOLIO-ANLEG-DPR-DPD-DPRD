import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertVolunteerBeneficiarySeparation,
  buildCsvDocument,
  buildRegionTree,
  buildTicketLookupKey,
  buildWhatsAppUrl,
  canAccessModule,
  canEditAssistance,
  canTransitionAspiration,
  computeAspirationSummary,
  extractUniqueCitizensFromAspirations,
  filterByRegionScope,
  formatVolunteerCardNumber,
  generateTicketPair,
  getVolunteerInitials,
  isValidIndonesianNik,
  maskNik,
  normalizeIndonesianPhone,
  renderCitizenGreetingTemplate,
  renderVolunteerMessageTemplate,
} from './domain';

test('aspiration state machine enforces spec workflow transitions', () => {
  assert.equal(canTransitionAspiration('Masuk', 'Verifikasi'), true);
  assert.equal(canTransitionAspiration('Masuk', 'Disetujui'), false);
  assert.equal(canTransitionAspiration('Verifikasi', 'Survei'), true);
  assert.equal(canTransitionAspiration('Verifikasi', 'Ditolak'), true);
  assert.equal(canTransitionAspiration('Survei', 'Diusulkan'), true);
  assert.equal(canTransitionAspiration('Diusulkan', 'Disetujui'), true);
  assert.equal(canTransitionAspiration('Diusulkan', 'Ditolak'), true);
  assert.equal(canTransitionAspiration('Disetujui', 'Direalisasikan'), true);
  assert.equal(canTransitionAspiration('Direalisasikan', 'Selesai'), true);
  assert.equal(canTransitionAspiration('Selesai', 'Masuk'), false);
  assert.equal(canTransitionAspiration('Ditolak', 'Disetujui'), false);
});

test('RBAC matrix enforces access boundaries across all 5 roles', () => {
  assert.equal(canAccessModule('admin', 'pengguna'), true);
  assert.equal(canAccessModule('admin', 'konten'), true);
  assert.equal(canAccessModule('admin', 'bank_kontak'), true);
  assert.equal(canAccessModule('admin', 'api_android'), true);
  assert.equal(canAccessModule('anggota_dewan', 'laporan'), true);
  assert.equal(canAccessModule('anggota_dewan', 'bank_kontak'), true);
  assert.equal(canAccessModule('anggota_dewan', 'api_android'), false);
  assert.equal(canAccessModule('anggota_dewan', 'pengguna'), false);
  assert.equal(canAccessModule('tenaga_ahli', 'bantuan'), true);
  assert.equal(canAccessModule('tenaga_ahli', 'bank_kontak'), false);
  assert.equal(canEditAssistance('tenaga_ahli'), true);
  assert.equal(canEditAssistance('anggota_dewan'), false);
  assert.equal(canAccessModule('koordinator_wilayah', 'bantuan'), false);
  assert.equal(canAccessModule('koordinator_wilayah', 'relawan'), true);
  assert.equal(canAccessModule('koordinator_wilayah', 'sapa_warga'), true);
  assert.equal(canAccessModule('koordinator_wilayah', 'bank_kontak'), false);
  assert.equal(canAccessModule('relawan_lapangan', 'bantuan'), false);
  assert.equal(canAccessModule('relawan_lapangan', 'relawan'), false);
  assert.equal(canAccessModule('relawan_lapangan', 'sapa_warga'), false);
  assert.equal(canAccessModule('relawan_lapangan', 'bank_kontak'), false);
  assert.equal(canAccessModule('relawan_lapangan', 'aspirasi'), true);
  assert.equal(canAccessModule('relawan_lapangan', 'kunjungan'), true);
});

test('region scoping restricts coordinators and field volunteers to assigned regions', () => {
  const records = [
    { id: '1', regionId: 'reg-karawang' },
    { id: '2', regionId: 'reg-bekasi' },
    { id: '3', regionId: 'reg-purwakarta' },
  ];
  assert.equal(filterByRegionScope(records, 'admin', []).length, 3);
  assert.equal(filterByRegionScope(records, 'anggota_dewan', []).length, 3);
  assert.equal(filterByRegionScope(records, 'koordinator_wilayah', ['reg-karawang']).length, 1);
  assert.deepEqual(
    filterByRegionScope(records, 'relawan_lapangan', ['reg-bekasi', 'reg-purwakarta']).map((r) => r.id),
    ['2', '3']
  );
});

test('NIK masking and validation protect citizen identity numbers', () => {
  assert.equal(isValidIndonesianNik('3215011203900004'), true);
  assert.equal(isValidIndonesianNik('32150112'), false);
  assert.equal(maskNik('3215011203900004'), '3215••••••••0004');
  assert.equal(maskNik('1234'), '••••••••••••');
});

test('ticket pair generation and lookup keys are deterministic and normalized', () => {
  const pair = generateTicketPair(2026, 42, () => 0);
  assert.equal(pair.ticketNumber, 'ASP-2026-0042');
  assert.equal(pair.verifyCode.length, 6);
  assert.equal(pair.lookupKey, `ASP-2026-0042--${pair.verifyCode}`);
  assert.equal(buildTicketLookupKey(' asp-2026-0042 ', ' abc234 '), 'ASP-2026-0042--ABC234');
});

test('region tree nests kecamatan under parent kabupaten', () => {
  const tree = buildRegionTree([
    {
      id: 'reg-karawang',
      code: '32.15',
      name: 'Kab. Karawang',
      kind: 'kabupaten',
      parentId: null,
      lat: -6.32,
      lng: 107.33,
      aspirationCount: 10,
      realizedCount: 4,
      programCount: 3,
      visitCount: 5,
    },
    {
      id: 'kec-telukjambe',
      code: '32.15.03',
      name: 'Kec. Telukjambe Timur',
      kind: 'kecamatan',
      parentId: 'reg-karawang',
      lat: -6.33,
      lng: 107.29,
      aspirationCount: 4,
      realizedCount: 2,
      programCount: 1,
      visitCount: 2,
    },
  ]);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].children.length, 1);
  assert.equal(tree[0].children[0].name, 'Kec. Telukjambe Timur');
});

test('aspiration summary computes counts and budget accurately', () => {
  const summary = computeAspirationSummary([
    { status: 'Masuk', estimatedBudget: 100000000 },
    { status: 'Direalisasikan', estimatedBudget: 250000000 },
    { status: 'Selesai', estimatedBudget: 50000000 },
    { status: 'Ditolak', estimatedBudget: 0 },
  ]);
  assert.equal(summary.total, 4);
  assert.equal(summary.activeCount, 2);
  assert.equal(summary.realizedOrDone, 2);
  assert.equal(summary.totalBudget, 400000000);
});

test('volunteer records never contain beneficiary links', () => {
  assert.equal(assertVolunteerBeneficiarySeparation({ name: 'Budi', regionId: 'reg-1', skills: 'Logistik' }), true);
  assert.equal(assertVolunteerBeneficiarySeparation({ name: 'Budi', groupId: 'grp-1' }), false);
  assert.equal(assertVolunteerBeneficiarySeparation({ name: 'Budi', assistanceId: 'ast-1' }), false);
});

test('CSV export properly quotes commas and double quotes', () => {
  const csv = buildCsvDocument(['Nama', 'Catatan'], [['Kelompok "Maju"', 'Bekasi, Jabar']]);
  assert.equal(csv, 'Nama,Catatan\n"Kelompok ""Maju""","Bekasi, Jabar"');
});

test('WhatsApp phone normalization and URL builder handle Indonesian formats', () => {
  assert.equal(normalizeIndonesianPhone('0812-3004-9811'), '6281230049811');
  assert.equal(normalizeIndonesianPhone('+62 813 4421 0092'), '6281344210092');
  assert.equal(normalizeIndonesianPhone('85691205503'), '6285691205503');
  assert.equal(normalizeIndonesianPhone('12345'), '');
  assert.equal(
    buildWhatsAppUrl('0812-3004-9811', 'Halo Budi!'),
    'https://wa.me/6281230049811?text=Halo%20Budi!'
  );
  assert.equal(buildWhatsAppUrl('123', 'Halo'), null);
});

test('volunteer card ID, initials, and WA message template render accurately', () => {
  assert.equal(formatVolunteerCardNumber('vol-seed-1', 2026), 'RLW-2026-LSEED1');
  assert.equal(getVolunteerInitials('Rizky Maulana'), 'RM');
  assert.equal(getVolunteerInitials('Dewi'), 'DE');
  assert.equal(
    renderVolunteerMessageTemplate('Halo {nama}, tugas di {wilayah} sebagai {peran}.', {
      name: 'Rizky Maulana',
      regionName: 'Kec. Telukjambe Timur',
      roleTitle: 'Relawan Lapangan',
    }),
    'Halo Rizky Maulana, tugas di Kec. Telukjambe Timur sebagai Relawan Lapangan.'
  );
});

test('extractUniqueCitizensFromAspirations deduplicates by normalized phone and keeps latest ticket', () => {
  const citizens = extractUniqueCitizensFromAspirations([
    {
      id: '1',
      ticketNumber: 'ASP-2026-0001',
      verifyCode: 'AAA111',
      reporterName: 'Pak Ahmad',
      reporterContact: '0812-3333-4444',
      regionId: 'reg-karawang',
      regionName: 'Kab. Karawang',
      category: 'Pertanian',
      title: 'Saluran Irigasi Lama',
      description: 'Perlu perbaikan',
      status: 'Verifikasi',
      priority: 'Sedang',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: '2',
      ticketNumber: 'ASP-2026-0009',
      verifyCode: 'BBB222',
      reporterName: 'Ahmad Hidayat',
      reporterContact: '+62 812 3333 4444',
      regionId: 'reg-karawang',
      regionName: 'Kab. Karawang',
      category: 'Infrastruktur & Irigasi',
      title: 'Normalisasi Saluran Desa',
      description: 'Lanjutan',
      status: 'Direalisasikan',
      priority: 'Tinggi',
      updatedAt: '2026-12-20T10:00:00.000Z',
    },
    {
      id: '3',
      ticketNumber: 'ASP-2026-0010',
      verifyCode: 'CCC333',
      reporterName: 'Ibu Siti',
      reporterContact: '0856-9999-0000',
      regionId: 'reg-bekasi',
      regionName: 'Kab. Bekasi',
      category: 'UMKM & Koperasi',
      title: 'Pelatihan Kemasan',
      description: 'Usulan pelatihan',
      status: 'Masuk',
      priority: 'Sedang',
      updatedAt: '2026-12-15T10:00:00.000Z',
    },
  ]);

  assert.equal(citizens.length, 2);
  assert.equal(citizens[0].normalizedPhone, '6281233334444');
  assert.equal(citizens[0].latestTicket, 'ASP-2026-0009');
  assert.equal(citizens[0].aspirationCount, 2);
  assert.equal(citizens[1].name, 'Ibu Siti');
});

test('renderCitizenGreetingTemplate replaces all supported placeholders', () => {
  const rendered = renderCitizenGreetingTemplate(
    'Halo {nama} di {wilayah}, tiket {tiket} ({kategori}) saat ini berstatus {status}.',
    {
      name: 'Ibu Siti',
      regionName: 'Kab. Bekasi',
      latestTicket: 'ASP-2026-0010',
      latestCategory: 'UMKM & Koperasi',
      latestStatus: 'Disetujui',
    }
  );
  assert.equal(
    rendered,
    'Halo Ibu Siti di Kab. Bekasi, tiket ASP-2026-0010 (UMKM & Koperasi) saat ini berstatus Disetujui.'
  );
});


