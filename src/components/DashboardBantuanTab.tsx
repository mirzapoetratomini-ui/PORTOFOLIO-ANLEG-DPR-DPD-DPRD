import { useState, type FormEvent } from 'react';
import { Lock, MessageCircle, Plus, Users, X } from 'lucide-react';
import {
  addGroupMember,
  createAssistanceRecord,
  createGroupRecord,
  createProgramRecord,
  fetchGroupMembers,
} from '../services/apiService';
import type {
  Assistance,
  AssistanceStatus,
  BeneficiaryGroup,
  BudgetSource,
  GroupKind,
  GroupMember,
  Program,
  Region,
} from '../types';
import {
  buildWhatsAppUrl,
  formatDateId,
  formatRupiah,
  isValidIndonesianNik,
  normalizeIndonesianPhone,
} from '../utils/domain';

interface DashboardBantuanTabProps {
  groups: BeneficiaryGroup[];
  programs: Program[];
  assistances: Assistance[];
  regions: Region[];
  canEdit: boolean;
  actorName: string;
  onRefresh: () => Promise<void>;
}

export function DashboardBantuanTab({
  groups,
  programs,
  assistances,
  regions,
  canEdit,
  actorName,
  onRefresh,
}: DashboardBantuanTabProps) {
  const [subTab, setSubTab] = useState<'bantuan' | 'kelompok' | 'program'>('bantuan');
  const [feedback, setFeedback] = useState('');

  // Group form
  const [grpName, setGrpName] = useState('');
  const [grpKind, setGrpKind] = useState<GroupKind>('Kelompok Tani');
  const [grpLeader, setGrpLeader] = useState('');
  const [grpRegionId, setGrpRegionId] = useState(regions[0]?.id || '');
  const [grpLegal, setGrpLegal] = useState('');
  const [grpPhone, setGrpPhone] = useState('');
  const [grpAddress, setGrpAddress] = useState('');
  const [grpConsent, setGrpConsent] = useState(true);
  const [grpCount, setGrpCount] = useState('25');
  const [grpError, setGrpError] = useState('');

  // Program form
  const [progName, setProgName] = useState('');
  const [progSource, setProgSource] = useState<BudgetSource>('APBN');
  const [progYear, setProgYear] = useState('2026');
  const [progAgency, setProgAgency] = useState('');
  const [progBudget, setProgBudget] = useState('0');

  // Assistance form
  const [astGroupId, setAstGroupId] = useState(groups[0]?.id || '');
  const [astProgramId, setAstProgramId] = useState(programs[0]?.id || '');
  const [astValue, setAstValue] = useState('50000000');
  const [astStatus, setAstStatus] = useState<AssistanceStatus>('Direncanakan');
  const [astDate, setAstDate] = useState('2027-01-15');
  const [astEvidence, setAstEvidence] = useState('');

  // Group members modal
  const [activeGroup, setActiveGroup] = useState<BeneficiaryGroup | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [memName, setMemName] = useState('');
  const [memNik, setMemNik] = useState('');
  const [memPhone, setMemPhone] = useState('');
  const [memRole, setMemRole] = useState('Anggota');
  const [memConsent, setMemConsent] = useState(true);
  const [memError, setMemError] = useState('');

  const handleOpenMembers = async (grp: BeneficiaryGroup) => {
    setActiveGroup(grp);
    setMemError('');
    setLoadingMembers(true);
    try {
      const list = await fetchGroupMembers(grp.id);
      setMembers(list);
    } catch {
      setMembers([]);
    } finally {
      setLoadingMembers(false);
    }
  };

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    setMemError('');
    if (memName.trim().length < 2) {
      setMemError('Nama anggota minimal 2 karakter.');
      return;
    }
    if (!isValidIndonesianNik(memNik)) {
      setMemError('NIK harus terdiri dari tepat 16 digit angka.');
      return;
    }
    if (!normalizeIndonesianPhone(memPhone)) {
      setMemError('Nomor HP/WA anggota wajib diisi dan harus valid.');
      return;
    }
    try {
      await addGroupMember(activeGroup.id, {
        name: memName,
        rawNik: memNik,
        roleInGroup: memRole,
        contactPhone: memPhone.trim(),
        consentContact: memConsent,
      });
      setMemName('');
      setMemNik('');
      setMemPhone('');
      setMemRole('Anggota');
      setMemConsent(true);
      const list = await fetchGroupMembers(activeGroup.id);
      setMembers(list);
    } catch (err) {
      setMemError(err instanceof Error ? err.message : 'Gagal menambahkan anggota.');
    }
  };

  const handleCreateGroup = async (e: FormEvent) => {
    e.preventDefault();
    setGrpError('');
    if (!grpName.trim() || !grpLeader.trim() || !grpLegal.trim()) {
      setGrpError('Lengkapi nama kelompok, nama ketua, dan nomor legalitas.');
      return;
    }
    if (!normalizeIndonesianPhone(grpPhone)) {
      setGrpError('Nomor HP/WA ketua kelompok wajib diisi dan harus valid (contoh: 0812xxxxxxxx).');
      return;
    }
    const region = regions.find((r) => r.id === grpRegionId);
    try {
      await createGroupRecord({
        name: grpName.trim(),
        kind: grpKind,
        leaderName: grpLeader.trim(),
        regionId: grpRegionId,
        regionName: region?.name || grpRegionId,
        legalityNumber: grpLegal.trim(),
        contactPhone: grpPhone.trim(),
        contactAddress: grpAddress.trim(),
        consentContact: grpConsent,
        memberCount: Number(grpCount) || 0,
      });
      setGrpName('');
      setGrpLeader('');
      setGrpLegal('');
      setGrpPhone('');
      setGrpAddress('');
      setGrpConsent(true);
      setFeedback('Kelompok penerima beserta kontak berhasil disimpan.');
      await onRefresh();
    } catch (err) {
      setGrpError(err instanceof Error ? err.message : 'Gagal menyimpan kelompok.');
    }
  };

  const handleCreateProgram = async (e: FormEvent) => {
    e.preventDefault();
    if (!progName.trim() || !progAgency.trim()) return;
    await createProgramRecord({
      name: progName.trim(),
      budgetSource: progSource,
      year: Number(progYear) || 2026,
      agency: progAgency.trim(),
      allocatedBudget: Number(progBudget) || 0,
    });
    setProgName('');
    setProgAgency('');
    setFeedback('Program kerja berhasil ditambahkan.');
    await onRefresh();
  };

  const handleCreateAssistance = async (e: FormEvent) => {
    e.preventDefault();
    const grp = groups.find((g) => g.id === astGroupId) || groups[0];
    const prg = programs.find((p) => p.id === astProgramId) || programs[0];
    if (!grp || !prg) return;
    await createAssistanceRecord({
      groupId: grp.id,
      groupName: grp.name,
      programId: prg.id,
      programName: prg.name,
      regionId: grp.regionId,
      valueAmount: Number(astValue) || 0,
      status: astStatus,
      handoverDate: astDate,
      evidenceKey: astEvidence.trim() || 'belum-diunggah',
    });
    setAstEvidence('');
    setFeedback('Penyaluran bantuan telah dicatat.');
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#1E1E24]">
            Kelompok Penerima &amp; Bantuan
          </h1>
          <p className="mt-1 text-xs text-[#52525B]">
            Basis data ini dipisahkan sepenuhnya dari tabel relawan. NIK anggota disimpan secara tersamar dan terenkripsi.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-[#F3E7DD] rounded-xl self-start">
          {[
            { id: 'bantuan' as const, label: 'Penyaluran' },
            { id: 'kelompok' as const, label: 'Kelompok' },
            { id: 'program' as const, label: 'Program' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                subTab === t.id ? 'bg-white text-[#1E1E24] shadow-sm' : 'text-[#52525B] hover:text-[#1E1E24]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="p-3 text-xs text-[#14532D] bg-[#F0FDF4] border border-[#BBF7D0] rounded flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="text-[#14532D] cursor-pointer">
            Tutup
          </button>
        </div>
      )}

      {/* PENYALURAN BANTUAN */}
      {subTab === 'bantuan' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#EFE8E2] rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#EFE8E2] bg-[#FAF8F6] text-xs font-medium text-[#52525B]">
                  <th className="px-4 py-3">Kelompok Penerima</th>
                  <th className="px-4 py-3">Program</th>
                  <th className="px-4 py-3 text-right">Nilai</th>
                  <th className="px-4 py-3">Tanggal Serah</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Berkas Bukti</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE8E2]">
                {assistances.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-xs text-[#71717A]">
                      Belum ada penyaluran bantuan tercatat.
                    </td>
                  </tr>
                ) : (
                  assistances.map((a) => (
                    <tr key={a.id} className="hover:bg-[#FAF8F6]/70">
                      <td className="px-4 py-3 font-medium text-[#1E1E24]">{a.groupName || a.groupId}</td>
                      <td className="px-4 py-3 text-[#52525B]">{a.programName || a.programId}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#1E1E24]">
                        {formatRupiah(a.valueAmount)}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#52525B] tabular-nums">
                        {formatDateId(a.handoverDate || '')}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-[#C2410C]">{a.status}</td>
                      <td className="px-4 py-3 text-xs font-mono text-[#71717A]">{a.evidenceKey || '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {canEdit && groups.length > 0 && programs.length > 0 && (
            <form onSubmit={handleCreateAssistance} className="bg-white border border-[#EFE8E2] rounded-xl p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-[#1E1E24]">Catat Penyaluran Bantuan</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">Kelompok</label>
                  <select
                    value={astGroupId || groups[0]?.id}
                    onChange={(e) => setAstGroupId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                  >
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">Program</label>
                  <select
                    value={astProgramId || programs[0]?.id}
                    onChange={(e) => setAstProgramId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                  >
                    {programs.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">Nilai Bantuan (Rp)</label>
                  <input
                    type="number"
                    min="0"
                    value={astValue}
                    onChange={(e) => setAstValue(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">Status</label>
                  <select
                    value={astStatus}
                    onChange={(e) => setAstStatus(e.target.value as AssistanceStatus)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                  >
                    <option value="Direncanakan">Direncanakan</option>
                    <option value="Diverifikasi">Diverifikasi</option>
                    <option value="Disalurkan">Disalurkan</option>
                    <option value="Selesai">Selesai</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">Tanggal Penyerahan</label>
                  <input
                    type="date"
                    value={astDate}
                    onChange={(e) => setAstDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">Kunci Berkas / BAST</label>
                  <input
                    type="text"
                    value={astEvidence}
                    onChange={(e) => setAstEvidence(e.target.value)}
                    placeholder="bast-kegiatan-2027.pdf"
                    className="w-full px-3 py-2 text-sm font-mono bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                  />
                </div>
              </div>
              <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#EC6523] rounded hover:bg-[#D4551A] cursor-pointer">
                <Plus className="w-3.5 h-3.5" />
                Simpan Bantuan
              </button>
            </form>
          )}
        </div>
      )}

      {/* KELOMPOK PENERIMA */}
      {subTab === 'kelompok' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#EFE8E2] rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#EFE8E2] bg-[#FAF8F6] text-xs font-medium text-[#52525B]">
                  <th className="px-4 py-3">Nama Kelompok</th>
                  <th className="px-4 py-3">Jenis</th>
                  <th className="px-4 py-3">Ketua &amp; Kontak WA</th>
                  <th className="px-4 py-3">Wilayah</th>
                  <th className="px-4 py-3">Legalitas</th>
                  <th className="px-4 py-3 text-right">Anggota</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE8E2]">
                {groups.map((g) => {
                  const waUrl = g.contactPhone
                    ? buildWhatsAppUrl(g.contactPhone, `Halo ${g.leaderName} (${g.name}), salam dari tim sekretariat.`)
                    : null;
                  return (
                    <tr key={g.id} className="hover:bg-[#FAF8F6]/70">
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#1E1E24]">{g.name}</p>
                        {g.contactAddress && <p className="text-[11px] text-[#6B7280]">{g.contactAddress}</p>}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#52525B]">{g.kind}</td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-medium text-[#1E1E24]">{g.leaderName}</p>
                        <div className="mt-0.5 flex items-center gap-2">
                          <span className="font-mono tabular-nums text-[#52525B]">
                            {g.contactPhone || 'Belum diisi'}
                          </span>
                          {waUrl && (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-semibold text-[#166534] bg-[#DCFCE7] rounded hover:bg-[#BBF7D0]"
                            >
                              <MessageCircle className="w-2.5 h-2.5" />
                              WA
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#52525B]">{g.regionName}</td>
                      <td className="px-4 py-3 font-mono text-xs text-[#71717A]">{g.legalityNumber}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenMembers(g)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#C2410C] hover:underline cursor-pointer"
                        >
                          <Users className="w-3.5 h-3.5" />
                          Kelola Anggota
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {canEdit && (
            <form onSubmit={handleCreateGroup} className="bg-white border border-[#EFE8E2] rounded-xl p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-[#1E1E24]">Tambah Kelompok Penerima (Kontak Wajib)</h2>
              {grpError && (
                <p className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] p-2.5 rounded-lg">
                  {grpError}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <input
                  required
                  type="text"
                  placeholder="Nama kelompok"
                  value={grpName}
                  onChange={(e) => setGrpName(e.target.value)}
                  className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                />
                <select
                  value={grpKind}
                  onChange={(e) => setGrpKind(e.target.value as GroupKind)}
                  className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                >
                  <option value="Kelompok Tani">Kelompok Tani</option>
                  <option value="UMKM">UMKM</option>
                  <option value="Koperasi">Koperasi</option>
                  <option value="Majelis/Komunitas">Majelis/Komunitas</option>
                  <option value="Karang Taruna">Karang Taruna</option>
                  <option value="Pendidikan">Pendidikan</option>
                </select>
                <input
                  required
                  type="text"
                  placeholder="Nama ketua"
                  value={grpLeader}
                  onChange={(e) => setGrpLeader(e.target.value)}
                  className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <input
                  required
                  type="tel"
                  placeholder="No. HP / WA Ketua (wajib)"
                  value={grpPhone}
                  onChange={(e) => setGrpPhone(e.target.value)}
                  className="px-3 py-2 text-sm font-mono bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                />
                <select
                  value={grpRegionId}
                  onChange={(e) => setGrpRegionId(e.target.value)}
                  className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                >
                  {regions.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
                <input
                  required
                  type="text"
                  placeholder="Nomor SK / AHU legalitas"
                  value={grpLegal}
                  onChange={(e) => setGrpLegal(e.target.value)}
                  className="px-3 py-2 text-sm font-mono bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <input
                  type="text"
                  placeholder="Alamat / Desa / RT-RW"
                  value={grpAddress}
                  onChange={(e) => setGrpAddress(e.target.value)}
                  className="sm:col-span-2 px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                />
                <input
                  type="number"
                  min="1"
                  placeholder="Estimasi anggota"
                  value={grpCount}
                  onChange={(e) => setGrpCount(e.target.value)}
                  className="px-3 py-2 text-sm font-mono bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-[#52525B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={grpConsent}
                  onChange={(e) => setGrpConsent(e.target.checked)}
                  className="w-4 h-4 accent-[#EC6523]"
                />
                Ketua kelompok bersedia dihubungi kembali untuk informasi kegiatan &amp; komunikasi mendatang.
              </label>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#EC6523] rounded hover:bg-[#D4551A] cursor-pointer">
                Simpan Kelompok &amp; Kontak
              </button>
            </form>
          )}
        </div>
      )}

      {/* PROGRAM */}
      {subTab === 'program' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#EFE8E2] rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#EFE8E2] bg-[#FAF8F6] text-xs font-medium text-[#52525B]">
                  <th className="px-4 py-3">Nama Program</th>
                  <th className="px-4 py-3">Sumber Anggaran</th>
                  <th className="px-4 py-3">Instansi Mitra</th>
                  <th className="px-4 py-3 text-right">Tahun</th>
                  <th className="px-4 py-3 text-right">Alokasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE8E2]">
                {programs.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-medium text-[#1E1E24]">{p.name}</td>
                    <td className="px-4 py-3 text-xs text-[#52525B]">{p.budgetSource}</td>
                    <td className="px-4 py-3 text-[#52525B]">{p.agency}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{p.year}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{formatRupiah(p.allocatedBudget || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {canEdit && (
            <form onSubmit={handleCreateProgram} className="bg-white border border-[#EFE8E2] rounded-xl p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-[#1E1E24]">Tambah Program Kerja</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input
                  required
                  type="text"
                  placeholder="Nama program"
                  value={progName}
                  onChange={(e) => setProgName(e.target.value)}
                  className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                />
                <input
                  required
                  type="text"
                  placeholder="Instansi pelaksana"
                  value={progAgency}
                  onChange={(e) => setProgAgency(e.target.value)}
                  className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <select
                  value={progSource}
                  onChange={(e) => setProgSource(e.target.value as BudgetSource)}
                  className="px-3 py-2 text-sm bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                >
                  <option value="APBN">APBN</option>
                  <option value="APBD Provinsi">APBD Provinsi</option>
                  <option value="APBD Kab/Kota">APBD Kab/Kota</option>
                  <option value="CSR/Mitra">CSR/Mitra</option>
                  <option value="Swadaya">Swadaya</option>
                </select>
                <input
                  type="number"
                  value={progYear}
                  onChange={(e) => setProgYear(e.target.value)}
                  className="px-3 py-2 text-sm font-mono bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                />
                <input
                  type="number"
                  value={progBudget}
                  onChange={(e) => setProgBudget(e.target.value)}
                  placeholder="Pagu anggaran (Rp)"
                  className="px-3 py-2 text-sm font-mono bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                />
              </div>
              <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#EC6523] rounded hover:bg-[#D4551A] cursor-pointer">
                Simpan Program
              </button>
            </form>
          )}
        </div>
      )}

      {/* Group Members Modal (Encrypted/Masked NIK) */}
      {activeGroup && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setActiveGroup(null)}
        >
          <div
            className="bg-white border border-[#EFE8E2] rounded-xl max-w-xl w-full p-6 space-y-5 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#EFE8E2] pb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#1E1E24]">{activeGroup.name}</h2>
                <p className="text-xs text-[#71717A] mt-1 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  NIK anggota disamarkan untuk perlindungan data pribadi.
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup daftar anggota"
                onClick={() => setActiveGroup(null)}
                className="p-1.5 hover:bg-[#FDF0E8] rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingMembers ? (
              <p className="text-xs text-[#71717A] py-4">Memuat daftar anggota...</p>
            ) : members.length === 0 ? (
              <p className="text-xs text-[#71717A] py-4">Belum ada anggota terdaftar pada kelompok ini.</p>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#EFE8E2] text-[#52525B]">
                    <th className="py-2">Nama</th>
                    <th className="py-2">No. HP / WA</th>
                    <th className="py-2">Jabatan</th>
                    <th className="py-2 text-right">NIK Tersamar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8E2]">
                  {members.map((m) => {
                    const waUrl = m.contactPhone
                      ? buildWhatsAppUrl(m.contactPhone, `Halo ${m.name}, salam dari tim sekretariat.`)
                      : null;
                    return (
                      <tr key={m.id}>
                        <td className="py-2.5 font-medium text-[#1E1E24]">{m.name}</td>
                        <td className="py-2.5 font-mono tabular-nums text-[#52525B]">
                          <div className="inline-flex items-center gap-1.5">
                            <span>{m.contactPhone || '-'}</span>
                            {waUrl && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[10px] font-semibold text-[#166534] bg-[#DCFCE7] px-1.5 py-0.5 rounded"
                              >
                                WA
                              </a>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 text-[#52525B]">{m.roleInGroup || 'Anggota'}</td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-[#71717A]">{m.nikMasked}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {canEdit && (
              <form onSubmit={handleAddMember} className="pt-4 border-t border-[#EFE8E2] space-y-3">
                <p className="text-xs font-semibold text-[#1E1E24]">Tambah Anggota / Warga Penerima (Kontak Wajib)</p>
                {memError && (
                  <p className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] p-2 rounded">
                    {memError}
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    required
                    type="text"
                    placeholder="Nama lengkap"
                    value={memName}
                    onChange={(e) => setMemName(e.target.value)}
                    className="px-3 py-2 text-xs bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                  />
                  <input
                    required
                    type="tel"
                    placeholder="No. HP / WA aktif (wajib)"
                    value={memPhone}
                    onChange={(e) => setMemPhone(e.target.value)}
                    className="px-3 py-2 text-xs font-mono bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                  />
                  <input
                    required
                    type="text"
                    placeholder="NIK (16 digit)"
                    maxLength={16}
                    value={memNik}
                    onChange={(e) => setMemNik(e.target.value)}
                    className="px-3 py-2 text-xs font-mono bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                  />
                  <input
                    type="text"
                    placeholder="Peran"
                    value={memRole}
                    onChange={(e) => setMemRole(e.target.value)}
                    className="px-3 py-2 text-xs bg-[#FAF8F6] border border-[#EFE8E2] rounded"
                  />
                </div>
                <label className="flex items-center gap-2 text-[11px] text-[#52525B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={memConsent}
                    onChange={(e) => setMemConsent(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[#EC6523]"
                  />
                  Bersedia dihubungi kembali untuk informasi program &amp; komunikasi mendatang.
                </label>
                <button type="submit" className="px-4 py-2 text-xs font-medium text-white bg-[#EC6523] rounded hover:bg-[#D4551A] cursor-pointer">
                  Simpan Anggota &amp; Kontak (NIK Terenkripsi)
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
