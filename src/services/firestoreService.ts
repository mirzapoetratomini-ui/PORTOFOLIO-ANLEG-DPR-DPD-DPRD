import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  DEFAULT_POSTS,
  DEFAULT_PROMISES,
  DEFAULT_REGIONS,
  DEFAULT_SCHEDULES,
  DEFAULT_SITE_CONFIG,
  SEED_ASPIRATION_LOGS,
  SEED_ASPIRATIONS,
  SEED_ASSISTANCES,
  SEED_GROUPS,
  SEED_PROGRAMS,
  SEED_VISITS,
  SEED_VOLUNTEERS,
} from '../data/seedData';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  Aspiration,
  AspirationCategory,
  AspirationLog,
  AspirationPriority,
  AspirationStatus,
  Assistance,
  AuditLog,
  BeneficiaryGroup,
  CampaignPromise,
  GroupMember,
  Post,
  Program,
  PublicSchedule,
  Region,
  SiteConfig,
  StaffRole,
  StaffUser,
  TicketLookup,
  Visit,
  Volunteer,
} from '../types';
import {
  buildTicketLookupKey,
  encodeNikDemoCipher,
  generateTicketPair,
  makeSafeDocId,
  maskNik,
} from '../utils/domain';

function nowIso() {
  return new Date().toISOString();
}

export async function fetchPublicPortfolioData(): Promise<{
  siteConfig: SiteConfig;
  regions: Region[];
  promises: CampaignPromise[];
  posts: Post[];
  schedules: PublicSchedule[];
  fromFirestore: boolean;
}> {
  let siteConfig = DEFAULT_SITE_CONFIG;
  let regions = DEFAULT_REGIONS;
  let promises = DEFAULT_PROMISES;
  let posts = DEFAULT_POSTS;
  let schedules = DEFAULT_SCHEDULES;
  let fromFirestore = false;

  try {
    const configSnap = await getDoc(doc(db, 'site_config', 'main'));
    if (configSnap.exists()) {
      siteConfig = configSnap.data() as SiteConfig;
      fromFirestore = true;
    }

    const [regSnap, prmSnap, postSnap, schSnap] = await Promise.all([
      getDocs(query(collection(db, 'regions'), limit(50))),
      getDocs(query(collection(db, 'promises'), limit(20))),
      getDocs(query(collection(db, 'posts'), where('published', '==', true), limit(24))),
      getDocs(query(collection(db, 'public_schedules'), limit(20))),
    ]);

    if (!regSnap.empty) {
      regions = regSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Region, 'id'>) }));
      fromFirestore = true;
    }
    if (!prmSnap.empty) {
      promises = prmSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CampaignPromise, 'id'>) }));
    }
    if (!postSnap.empty) {
      posts = postSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Post, 'id'>) }))
        .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
    }
    if (!schSnap.empty) {
      schedules = schSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<PublicSchedule, 'id'>) }))
        .sort((a, b) => a.date.localeCompare(b.date));
    }
  } catch (error) {
    console.warn('Menggunakan data bawaan portofolio publik:', error);
  }

  return { siteConfig, regions, promises, posts, schedules, fromFirestore };
}

export async function submitPublicAspiration(input: {
  reporterName: string;
  reporterContact: string;
  regionId: string;
  regionName: string;
  category: AspirationCategory;
  title: string;
  description: string;
  source?: 'Publik' | 'Reses' | 'Lapangan';
}): Promise<{ id: string; ticketNumber: string; verifyCode: string }> {
  const sequence = Math.floor(100 + Math.random() * 8900);
  const { ticketNumber, verifyCode, lookupKey } = generateTicketPair(new Date().getFullYear(), sequence);
  const id = makeSafeDocId('asp');
  const timestamp = nowIso();

  const payload = {
    ticketNumber,
    verifyCode,
    reporterName: input.reporterName.trim(),
    reporterContact: input.reporterContact.trim(),
    regionId: input.regionId,
    regionName: input.regionName,
    category: input.category,
    title: input.title.trim(),
    description: input.description.trim(),
    status: 'Masuk' as AspirationStatus,
    priority: 'Sedang' as AspirationPriority,
    estimatedBudget: 0,
    assigneeName: 'Belum ditugaskan',
    source: input.source ?? 'Publik',
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const lookupPayload: TicketLookup = {
    ticketNumber,
    category: input.category,
    regionName: input.regionName,
    title: input.title.trim(),
    status: 'Masuk',
    lastNote: 'Aspirasi telah diterima dan menunggu verifikasi awal tim sekretariat.',
    updatedAt: timestamp,
  };

  try {
    await setDoc(doc(db, 'aspirations', id), payload);
    await setDoc(doc(db, 'ticket_lookups', lookupKey), lookupPayload);
    await setDoc(doc(db, 'aspiration_logs', makeSafeDocId('alog')), {
      aspirationId: id,
      ticketNumber,
      oldStatus: 'Baru',
      newStatus: 'Masuk',
      note: 'Usulan warga masuk melalui portal publik.',
      actorName: 'Warga Pengusul',
      createdAt: timestamp,
    });
    return { id, ticketNumber, verifyCode };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `aspirations/${id}`);
  }
}

export async function checkPublicTicket(
  ticketNumber: string,
  verifyCode: string
): Promise<TicketLookup | null> {
  const key = buildTicketLookupKey(ticketNumber, verifyCode);
  try {
    const snap = await getDoc(doc(db, 'ticket_lookups', key));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as TicketLookup) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `ticket_lookups/${key}`);
  }
}

export async function registerPublicVolunteer(input: {
  name: string;
  contact: string;
  regionId: string;
  regionName: string;
  roleTitle: string;
  skills: string;
}): Promise<string> {
  const id = makeSafeDocId('vol');
  const payload = {
    name: input.name.trim(),
    contact: input.contact.trim(),
    regionId: input.regionId,
    regionName: input.regionName,
    roleTitle: input.roleTitle.trim(),
    skills: input.skills.trim(),
    status: 'Menunggu' as const,
    createdAt: nowIso(),
  };
  try {
    await setDoc(doc(db, 'volunteers', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `volunteers/${id}`);
  }
}

export async function writeAuditLog(
  actorName: string,
  action: string,
  objectType: string,
  objectId: string,
  summary: string
) {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  try {
    await setDoc(doc(db, 'audit_logs', makeSafeDocId('aud')), {
      userId: uid,
      userName: actorName,
      action,
      objectType,
      objectId,
      summary: summary.slice(0, 300),
      createdAt: nowIso(),
    });
  } catch (err) {
    console.warn('Gagal mencatat log aktivitas:', err);
  }
}

export async function fetchStaffProfile(uid: string): Promise<StaffUser | null> {
  try {
    const snap = await getDoc(doc(db, 'staff_users', uid));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<StaffUser, 'id'>) };
  } catch {
    return null;
  }
}

export async function fetchDashboardBundle(role: StaffRole, regionIds: string[]) {
  const result = {
    aspirations: [] as Aspiration[],
    aspirationLogs: [] as AspirationLog[],
    visits: [] as Visit[],
    volunteers: [] as Volunteer[],
    groups: [] as BeneficiaryGroup[],
    programs: [] as Program[],
    assistances: [] as Assistance[],
    posts: [] as Post[],
    regions: [] as Region[],
    schedules: [] as PublicSchedule[],
    staffUsers: [] as StaffUser[],
    auditLogs: [] as AuditLog[],
  };

  const isGlobal = role === 'admin' || role === 'anggota_dewan' || role === 'tenaga_ahli';

  const safeRegions = isGlobal ? null : regionIds.slice(0, 10);

  // Publicly readable structural tables
  const [regSnap, schSnap] = await Promise.all([
    getDocs(query(collection(db, 'regions'), limit(50))),
    getDocs(query(collection(db, 'public_schedules'), limit(30))),
  ]);
  result.regions = regSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Region, 'id'>) }));
  result.schedules = schSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PublicSchedule, 'id'>) }));

  // Aspirations (scoped by region for coordinator/field volunteer)
  try {
    const aspQ =
      safeRegions && safeRegions.length > 0
        ? query(collection(db, 'aspirations'), where('regionId', 'in', safeRegions), limit(100))
        : isGlobal
          ? query(collection(db, 'aspirations'), limit(100))
          : null;
    if (aspQ) {
      const snap = await getDocs(aspQ);
      result.aspirations = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Aspiration, 'id'>) }))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    }
  } catch (e) {
    console.warn('Tidak dapat membaca aspirasi:', e);
  }

  try {
    const logSnap = await getDocs(query(collection(db, 'aspiration_logs'), limit(100)));
    result.aspirationLogs = logSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AspirationLog, 'id'>) }))
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch (e) {
    console.warn('Tidak dapat membaca riwayat aspirasi:', e);
  }

  // Visits
  try {
    const visitQ =
      safeRegions && safeRegions.length > 0
        ? query(collection(db, 'visits'), where('regionId', 'in', safeRegions), limit(100))
        : isGlobal
          ? query(collection(db, 'visits'), limit(100))
          : null;
    if (visitQ) {
      const snap = await getDocs(visitQ);
      result.visits = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Visit, 'id'>) }))
        .sort((a, b) => b.date.localeCompare(a.date));
    }
  } catch (e) {
    console.warn('Tidak dapat membaca kunjungan:', e);
  }

  // Volunteers (not accessible to field volunteers)
  if (role !== 'relawan_lapangan') {
    try {
      const volQ =
        safeRegions && safeRegions.length > 0
          ? query(collection(db, 'volunteers'), where('regionId', 'in', safeRegions), limit(100))
          : isGlobal
            ? query(collection(db, 'volunteers'), limit(100))
            : null;
      if (volQ) {
        const snap = await getDocs(volQ);
        result.volunteers = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Volunteer, 'id'>) }))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      }
    } catch (e) {
      console.warn('Tidak dapat membaca relawan:', e);
    }
  }

  // Groups, Programs, Assistances (Admin, Anggota Dewan, Tenaga Ahli only)
  if (role === 'admin' || role === 'anggota_dewan' || role === 'tenaga_ahli') {
    try {
      const [grpSnap, prgSnap, astSnap] = await Promise.all([
        getDocs(query(collection(db, 'groups'), limit(80))),
        getDocs(query(collection(db, 'programs'), limit(50))),
        getDocs(query(collection(db, 'assistances'), limit(80))),
      ]);
      result.groups = grpSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BeneficiaryGroup, 'id'>) }));
      result.programs = prgSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Program, 'id'>) }));
      result.assistances = astSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Assistance, 'id'>) }));
    } catch (e) {
      console.warn('Tidak dapat membaca bantuan/kelompok:', e);
    }
  }

  // Posts (Admin manages all, others see published)
  try {
    const postQ =
      role === 'admin'
        ? query(collection(db, 'posts'), limit(50))
        : query(collection(db, 'posts'), where('published', '==', true), limit(50));
    const snap = await getDocs(postQ);
    result.posts = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Post, 'id'>) }));
  } catch (e) {
    console.warn('Tidak dapat membaca konten:', e);
  }

  if (role === 'admin' || role === 'anggota_dewan') {
    try {
      const [staffSnap, audSnap] = await Promise.all([
        getDocs(query(collection(db, 'staff_users'), limit(50))),
        getDocs(query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(60))),
      ]);
      result.staffUsers = staffSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffUser, 'id'>) }));
      result.auditLogs = audSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }));
    } catch (e) {
      console.warn('Tidak dapat membaca pengguna/audit:', e);
    }
  }

  return result;
}

export async function updateAspirationStatus(params: {
  aspiration: Aspiration;
  newStatus: AspirationStatus;
  note: string;
  priority: AspirationPriority;
  estimatedBudget: number;
  assigneeName: string;
  actorName: string;
}) {
  const { aspiration, newStatus, note, priority, estimatedBudget, assigneeName, actorName } = params;
  const timestamp = nowIso();
  const lookupKey = buildTicketLookupKey(aspiration.ticketNumber, aspiration.verifyCode);

  try {
    await updateDoc(doc(db, 'aspirations', aspiration.id), {
      status: newStatus,
      priority,
      estimatedBudget: Number.isFinite(estimatedBudget) ? estimatedBudget : 0,
      assigneeName: assigneeName.trim() || 'Belum ditugaskan',
      updatedAt: timestamp,
    });

    await setDoc(
      doc(db, 'ticket_lookups', lookupKey),
      {
        ticketNumber: aspiration.ticketNumber,
        category: aspiration.category,
        regionName: aspiration.regionName || '-',
        title: aspiration.title,
        status: newStatus,
        lastNote: note.trim() || `Status diperbarui menjadi ${newStatus}.`,
        updatedAt: timestamp,
      },
      { merge: true }
    );

    await setDoc(doc(db, 'aspiration_logs', makeSafeDocId('alog')), {
      aspirationId: aspiration.id,
      ticketNumber: aspiration.ticketNumber,
      oldStatus: aspiration.status,
      newStatus,
      note: note.trim() || `Perubahan status ke ${newStatus}`,
      actorUid: auth.currentUser?.uid || 'staff',
      actorName,
      createdAt: timestamp,
    });

    await writeAuditLog(
      actorName,
      'UPDATE_STATUS',
      'aspiration',
      aspiration.id,
      `${aspiration.ticketNumber}: ${aspiration.status} → ${newStatus}`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `aspirations/${aspiration.id}`);
  }
}

export async function createVisitRecord(input: Omit<Visit, 'id' | 'createdAt' | 'createdByUid'>, actorName: string) {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sesi tidak ditemukan.');
  const id = makeSafeDocId('vis');
  try {
    await setDoc(doc(db, 'visits', id), {
      ...input,
      attendeesCount: Number(input.attendeesCount) || 0,
      createdByUid: uid,
      createdAt: nowIso(),
    });
    await writeAuditLog(actorName, 'CREATE', 'visit', id, `Kunjungan ${input.kind} di ${input.location}`);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `visits/${id}`);
  }
}

export async function updateVolunteerStatus(
  volunteer: Volunteer,
  status: 'Menunggu' | 'Disetujui' | 'Nonaktif',
  actorName: string
) {
  try {
    await updateDoc(doc(db, 'volunteers', volunteer.id), {
      status,
      approvedAt: status === 'Disetujui' ? nowIso().slice(0, 10) : volunteer.approvedAt || '',
    });
    await writeAuditLog(actorName, 'UPDATE_STATUS', 'volunteer', volunteer.id, `${volunteer.name} → ${status}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `volunteers/${volunteer.id}`);
  }
}

export async function createRegionRecord(input: Omit<Region, 'id'>, actorName: string) {
  const id = makeSafeDocId('reg');
  try {
    await setDoc(doc(db, 'regions', id), input);
    await writeAuditLog(actorName, 'CREATE', 'region', id, `Menambah wilayah ${input.name}`);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `regions/${id}`);
  }
}

export async function createGroupRecord(input: Omit<BeneficiaryGroup, 'id' | 'createdAt'>, actorName: string) {
  const id = makeSafeDocId('grp');
  try {
    await setDoc(doc(db, 'groups', id), {
      ...input,
      memberCount: Number(input.memberCount) || 0,
      createdAt: nowIso(),
    });
    await writeAuditLog(actorName, 'CREATE', 'group', id, `Menambah kelompok ${input.name}`);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `groups/${id}`);
  }
}

export async function fetchGroupMembers(groupId: string): Promise<GroupMember[]> {
  try {
    const snap = await getDocs(query(collection(db, 'groups', groupId, 'members'), limit(50)));
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GroupMember, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `groups/${groupId}/members`);
  }
}

export async function addGroupMember(
  groupId: string,
  input: { name: string; rawNik: string; roleInGroup: string },
  actorName: string
) {
  const id = makeSafeDocId('mem');
  try {
    await setDoc(doc(db, 'groups', groupId, 'members', id), {
      name: input.name.trim(),
      nikMasked: maskNik(input.rawNik),
      nikCiphertext: encodeNikDemoCipher(input.rawNik),
      roleInGroup: input.roleInGroup.trim() || 'Anggota',
      createdAt: nowIso(),
    });
    await writeAuditLog(actorName, 'CREATE', 'group_member', id, `Menambah anggota terenkripsi pada ${groupId}`);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `groups/${groupId}/members/${id}`);
  }
}

export async function createProgramRecord(input: Omit<Program, 'id'>, actorName: string) {
  const id = makeSafeDocId('prog');
  try {
    await setDoc(doc(db, 'programs', id), {
      ...input,
      year: Number(input.year),
      allocatedBudget: Number(input.allocatedBudget) || 0,
    });
    await writeAuditLog(actorName, 'CREATE', 'program', id, `Menambah program ${input.name}`);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `programs/${id}`);
  }
}

export async function createAssistanceRecord(
  input: Omit<Assistance, 'id' | 'createdAt'>,
  actorName: string
) {
  const id = makeSafeDocId('ast');
  try {
    await setDoc(doc(db, 'assistances', id), {
      ...input,
      valueAmount: Number(input.valueAmount) || 0,
      createdAt: nowIso(),
    });
    await writeAuditLog(
      actorName,
      'CREATE',
      'assistance',
      id,
      `Bantuan ke ${input.groupName || input.groupId} (${input.status})`
    );
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `assistances/${id}`);
  }
}

export async function savePostRecord(post: Omit<Post, 'id'>, existingId: string | null, actorName: string) {
  const id = existingId || makeSafeDocId('post');
  try {
    await setDoc(doc(db, 'posts', id), post);
    await writeAuditLog(actorName, existingId ? 'UPDATE' : 'CREATE', 'post', id, `Konten: ${post.title}`);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `posts/${id}`);
  }
}

export async function deletePostRecord(id: string, title: string, actorName: string) {
  try {
    await deleteDoc(doc(db, 'posts', id));
    await writeAuditLog(actorName, 'DELETE', 'post', id, `Hapus konten: ${title}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `posts/${id}`);
  }
}

export async function saveSiteConfigRecord(config: SiteConfig, actorName: string) {
  try {
    await setDoc(doc(db, 'site_config', 'main'), {
      ...config,
      updatedAt: nowIso(),
    });
    await writeAuditLog(actorName, 'UPDATE', 'site_config', 'main', `Pembaruan profil (${config.councilLevel})`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'site_config/main');
  }
}

export async function saveStaffUserRecord(
  user: Omit<StaffUser, 'id' | 'createdAt' | 'updatedAt'>,
  actorName: string
) {
  try {
    await setDoc(
      doc(db, 'staff_users', user.uid),
      {
        ...user,
        updatedAt: nowIso(),
        createdAt: nowIso(),
      },
      { merge: true }
    );
    await writeAuditLog(actorName, 'UPSERT', 'staff_user', user.uid, `${user.email} (${user.role})`);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `staff_users/${user.uid}`);
  }
}

export async function seedInitialWorkspaceData(actorName: string): Promise<void> {
  const uid = auth.currentUser?.uid || 'bootstrap-admin';
  const ts = nowIso();

  try {
    // 1. Site config
    await setDoc(doc(db, 'site_config', 'main'), { ...DEFAULT_SITE_CONFIG, updatedAt: ts });

    // 2. Regions (parent + child hierarchy)
    await Promise.all(
      DEFAULT_REGIONS.map((r) => {
        const { id, ...rest } = r;
        return setDoc(doc(db, 'regions', id), rest);
      })
    );

    // 3. Promises, schedules, posts
    await Promise.all([
      ...DEFAULT_PROMISES.map((p) => {
        const { id, ...rest } = p;
        return setDoc(doc(db, 'promises', id), rest);
      }),
      ...DEFAULT_SCHEDULES.map((s) => {
        const { id, ...rest } = s;
        return setDoc(doc(db, 'public_schedules', id), rest);
      }),
      ...DEFAULT_POSTS.map((post) => {
        const { id, ...rest } = post;
        return setDoc(doc(db, 'posts', id), rest);
      }),
    ]);

    // 4. Aspirations + ticket lookups + logs
    const aspIds = ['asp-0101', 'asp-0102', 'asp-0103', 'asp-0104', 'asp-0105'];
    await Promise.all(
      SEED_ASPIRATIONS.map((asp, i) => {
        const id = aspIds[i];
        const key = buildTicketLookupKey(asp.ticketNumber, asp.verifyCode);
        return Promise.all([
          setDoc(doc(db, 'aspirations', id), asp),
          setDoc(doc(db, 'ticket_lookups', key), {
            ticketNumber: asp.ticketNumber,
            category: asp.category,
            regionName: asp.regionName || '-',
            title: asp.title,
            status: asp.status,
            lastNote: `Status terkini: ${asp.status}. Diperbarui oleh ${asp.assigneeName || 'sekretariat'}.`,
            updatedAt: asp.updatedAt || ts,
          }),
        ]);
      })
    );
    await Promise.all(
      SEED_ASPIRATION_LOGS.map((l, idx) =>
        setDoc(doc(db, 'aspiration_logs', `alog-seed-${idx + 1}`), l)
      )
    );

    // 5. Visits, Volunteers (separate), Programs, Groups, Assistances
    await Promise.all([
      ...SEED_VISITS.map((v, i) =>
        setDoc(doc(db, 'visits', `visit-seed-${i + 1}`), { ...v, createdByUid: uid })
      ),
      ...SEED_VOLUNTEERS.map((vol, i) =>
        setDoc(doc(db, 'volunteers', `vol-seed-${i + 1}`), vol)
      ),
      ...SEED_PROGRAMS.map((prg, i) =>
        setDoc(doc(db, 'programs', ['prog-p3tgai', 'prog-literasi', 'prog-umkm'][i]), prg)
      ),
      ...SEED_GROUPS.map((grp, i) =>
        setDoc(doc(db, 'groups', ['grp-tirtamakmur', 'grp-koperasimandiri'][i]), grp)
      ),
      ...SEED_ASSISTANCES.map((ast, i) =>
        setDoc(doc(db, 'assistances', `ast-seed-${i + 1}`), ast)
      ),
    ]);

    // 6. Seed sentinel
    await setDoc(doc(db, 'site_config', 'seed_status'), {
      seeded: true,
      seededBy: uid,
      updatedAt: ts,
    });

    await writeAuditLog(actorName, 'SEED_DATA', 'system', 'initial', 'Memuat data contoh awal portal dan dapil');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed');
  }
}
