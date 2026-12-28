import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  createId,
  createSessionToken,
  encryptNik,
  extractBearerToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from './server/auth.ts';
import {
  dbAll,
  dbGet,
  dbRun,
  getDbEngine,
  initDatabase,
  seedDemoOperationalData,
} from './server/db.ts';
import { registerAndroidApiRoutes } from './server/androidApi.ts';
import { scrapeArticleMetadata } from './server/scraper.ts';
import type {
  Aspiration,
  AspirationPriority,
  AspirationStatus,
  BankContactItem,
  NewsScope,
  StaffRole,
} from './src/types.ts';
import {
  buildSlug,
  buildTicketLookupKey,
  canEditAssistance,
  generateTicketPair,
  getAllowedNextStatuses,
  isValidIndonesianNik,
  maskNik,
  normalizeIndonesianPhone,
} from './src/utils/domain.ts';

interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  regionIds: string[];
  active: boolean;
}

interface AuthedRequest extends Request {
  user?: AuthUser;
}

const VALID_ROLES: StaffRole[] = [
  'anggota_dewan',
  'admin',
  'tenaga_ahli',
  'koordinator_wilayah',
  'relawan_lapangan',
];
const VALID_CATEGORIES = [
  'Infrastruktur & Irigasi',
  'Pendidikan',
  'Kesehatan',
  'UMKM & Koperasi',
  'Pertanian',
  'Sosial & Lingkungan',
];
const VALID_PRIORITIES: AspirationPriority[] = ['Rendah', 'Sedang', 'Tinggi', 'Mendesak'];
const VALID_STATUSES: AspirationStatus[] = [
  'Masuk',
  'Verifikasi',
  'Survei',
  'Diusulkan',
  'Disetujui',
  'Ditolak',
  'Direalisasikan',
  'Selesai',
];

function parseRegionIds(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
}

// Simple in-memory rate limiter for auth & public endpoints
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({ error: 'Terlalu banyak permintaan. Mohon tunggu sebentar.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}

async function writeAudit(
  user: AuthUser,
  action: string,
  objectType: string,
  objectId: string,
  summary: string
) {
  await dbRun(
    `INSERT INTO audit_logs (id, user_id, user_name, action, object_type, object_id, summary, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [createId('aud'), user.id, user.name, action, objectType, objectId, summary.slice(0, 300), new Date().toISOString()]
  );
}

async function getAdminCount(): Promise<number> {
  const row = await dbGet<{ cnt: number }>(
    `SELECT COUNT(*) as cnt FROM users WHERE role = 'admin' AND active = 1`
  );
  return Number(row?.cnt ?? 0);
}

async function resolveSessionUser(req: Request): Promise<AuthUser | null> {
  const rawToken = extractBearerToken(req.headers.authorization);
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);
  const row = await dbGet<{
    user_id: string;
    expires_at: string;
    name: string;
    email: string;
    role: StaffRole;
    region_ids: string;
    active: number;
  }>(
    `SELECT s.user_id, s.expires_at, u.name, u.email, u.role, u.region_ids, u.active
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    [tokenHash]
  );
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now() || !row.active) {
    await dbRun('DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
    return null;
  }
  return {
    id: row.user_id,
    name: row.name,
    email: row.email,
    role: row.role,
    regionIds: parseRegionIds(row.region_ids),
    active: Boolean(row.active),
  };
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const user = await resolveSessionUser(req);
    if (!user) {
      res.status(401).json({ error: 'Sesi masuk tidak valid atau telah berakhir.' });
      return;
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

async function requireSessionAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const user = await resolveSessionUser(req);
    if (!user) {
      res.status(401).json({ error: 'Sesi Admin tidak valid atau telah berakhir.' });
      return;
    }
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Hanya Admin yang dapat mengelola kunci API Android.' });
      return;
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

function canAccessRegion(user: AuthUser, regionId: string): boolean {
  if (user.role === 'admin' || user.role === 'anggota_dewan' || user.role === 'tenaga_ahli') {
    return true;
  }
  return user.regionIds.includes(regionId);
}

function mapRegionRow(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    code: String(r.code),
    name: String(r.name),
    kind: String(r.kind),
    parentId: r.parent_id ? String(r.parent_id) : null,
    lat: Number(r.lat),
    lng: Number(r.lng),
    aspirationCount: Number(r.aspiration_count ?? 0),
    realizedCount: Number(r.realized_count ?? 0),
    programCount: Number(r.program_count ?? 0),
    visitCount: Number(r.visit_count ?? 0),
  };
}

function mapAspirationRow(a: Record<string, unknown>): Aspiration {
  return {
    id: String(a.id),
    ticketNumber: String(a.ticket_number),
    verifyCode: String(a.verify_code),
    reporterName: String(a.reporter_name),
    reporterContact: String(a.reporter_contact),
    regionId: String(a.region_id),
    regionName: String(a.region_name ?? a.region_id),
    category: a.category as Aspiration['category'],
    title: String(a.title),
    description: String(a.description),
    status: a.status as AspirationStatus,
    priority: a.priority as AspirationPriority,
    estimatedBudget: Number(a.estimated_budget ?? 0),
    assigneeName: String(a.assignee_name ?? ''),
    source: (a.source as Aspiration['source']) ?? 'Publik',
    createdAt: String(a.created_at ?? ''),
    updatedAt: String(a.updated_at ?? ''),
  };
}

async function createServer() {
  await initDatabase();

  // If ADMIN_PASSWORD env is set, ensure env admin email/password overrides fallback hash
  const envAdminPass = process.env.ADMIN_PASSWORD?.trim();
  const envAdminEmail = (process.env.ADMIN_EMAIL?.trim() || 'mirza.613@guru.sma.belajar.id').toLowerCase();
  if (envAdminPass) {
    const existing = await dbGet<{ id: string }>('SELECT id FROM users WHERE email = ?', [envAdminEmail]);
    const now = new Date().toISOString();
    const hashed = hashPassword(envAdminPass);
    if (existing) {
      await dbRun(
        `UPDATE users SET password_hash = ?, role = 'admin', active = 1, updated_at = ? WHERE id = ?`,
        [hashed, now, existing.id]
      );
    } else {
      await dbRun(
        `INSERT INTO users (id, name, email, password_hash, role, region_ids, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'admin', '[]', 1, ?, ?)`,
        ['usr-env-admin', 'Administrator', envAdminEmail, hashed, now, now]
      );
    }
  }

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Basic security headers (no X-Frame-Options because AI Studio renders in an iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // =========================================================================
  // AUTH ROUTES
  // =========================================================================
  app.get('/api/auth/status', async (_req, res) => {
    const adminCount = await getAdminCount();
    const envConfigured = Boolean(process.env.ADMIN_PASSWORD?.trim());
    res.json({
      needsSetup: !envConfigured && adminCount === 0,
      dbEngine: getDbEngine(),
      adminEnvConfigured: envConfigured,
    });
  });

  app.post('/api/auth/setup', rateLimit('auth-setup', 10, 60_000), async (req, res) => {
    if (process.env.ADMIN_PASSWORD?.trim()) {
      res.status(403).json({ error: 'Pengaturan akun awal dinonaktifkan karena kata sandi dikelola melalui pengaturan server.' });
      return;
    }
    const adminCount = await getAdminCount();
    if (adminCount > 0) {
      res.status(403).json({ error: 'Akun Admin utama sudah terdaftar. Silakan masuk dengan email dan kata sandi.' });
      return;
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2 || name.length > 120) {
      res.status(400).json({ error: 'Nama lengkap minimal 2 karakter.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Masukkan alamat email yang valid.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Kata sandi Admin minimal 8 karakter.' });
      return;
    }

    // Re-check atomically right before insert
    const recheck = await getAdminCount();
    if (recheck > 0) {
      res.status(409).json({ error: 'Akun Admin sudah dibuat.' });
      return;
    }

    const userId = createId('usr');
    const now = new Date().toISOString();
    const passwordHash = hashPassword(password);
    await dbRun(
      `INSERT INTO users (id, name, email, password_hash, role, region_ids, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'admin', '[]', 1, ?, ?)`,
      [userId, name, email, passwordHash, now, now]
    );

    const { rawToken, tokenHash, expiresAt } = createSessionToken();
    await dbRun(
      `INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`,
      [tokenHash, userId, expiresAt, now]
    );

    const user: AuthUser = { id: userId, name, email, role: 'admin', regionIds: [], active: true };
    await writeAudit(user, 'BOOTSTRAP_ADMIN', 'user', userId, `Membuat akun Admin pertama (${email})`);
    res.status(201).json({ token: rawToken, user, dbEngine: getDbEngine() });
  });

  app.post('/api/auth/login', rateLimit('auth-login', 20, 60_000), async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) {
      res.status(400).json({ error: 'Masukkan email dan kata sandi.' });
      return;
    }

    const row = await dbGet<{
      id: string;
      name: string;
      email: string;
      password_hash: string;
      role: StaffRole;
      region_ids: string;
      active: number;
    }>(
      `SELECT id, name, email, password_hash, role, region_ids, active FROM users WHERE email = ?`,
      [email]
    );

    if (!row || !row.active || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Email atau kata sandi tidak sesuai.' });
      return;
    }

    const now = new Date().toISOString();
    const { rawToken, tokenHash, expiresAt } = createSessionToken();
    await dbRun(
      `INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`,
      [tokenHash, row.id, expiresAt, now]
    );

    const user: AuthUser = {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      regionIds: parseRegionIds(row.region_ids),
      active: Boolean(row.active),
    };
    res.json({ token: rawToken, user, dbEngine: getDbEngine() });
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthedRequest, res) => {
    res.json({ user: req.user, dbEngine: getDbEngine() });
  });

  app.post('/api/auth/logout', async (req, res) => {
    const rawToken = extractBearerToken(req.headers.authorization);
    if (rawToken) {
      await dbRun('DELETE FROM sessions WHERE token_hash = ?', [hashSessionToken(rawToken)]);
    }
    res.json({ ok: true });
  });

  // =========================================================================
  // PUBLIC PORTFOLIO & CITIZEN ROUTES
  // =========================================================================
  app.get('/api/public/portfolio', async (_req, res) => {
    const cfg = await dbGet<Record<string, unknown>>('SELECT * FROM site_config WHERE id = ?', ['main']);
    const [regionsRaw, promisesRaw, postsRaw, schedulesRaw] = await Promise.all([
      dbAll<Record<string, unknown>>('SELECT * FROM regions ORDER BY code ASC'),
      dbAll<Record<string, unknown>>('SELECT * FROM promises'),
      dbAll<Record<string, unknown>>('SELECT * FROM posts WHERE published = 1 ORDER BY published_at DESC LIMIT 24'),
      dbAll<Record<string, unknown>>('SELECT * FROM public_schedules ORDER BY date ASC LIMIT 20'),
    ]);

    res.json({
      siteConfig: cfg
        ? {
            memberName: String(cfg.member_name),
            brandWordmark: String(cfg.brand_wordmark),
            councilLevel: String(cfg.council_level),
            factionOrParty: String(cfg.faction_or_party),
            commission: String(cfg.commission),
            constituencyName: String(cfg.constituency_name),
            termPeriod: String(cfg.term_period),
            shortBio: String(cfg.short_bio),
            fullBio: String(cfg.full_bio),
            officeAddress: String(cfg.office_address),
            email: String(cfg.email),
            phone: String(cfg.phone),
            whatsapp: String(cfg.whatsapp),
            updatedAt: String(cfg.updated_at),
          }
        : null,
      regions: regionsRaw.map(mapRegionRow),
      promises: promisesRaw.map((p) => ({
        id: String(p.id),
        sector: String(p.sector),
        title: String(p.title),
        target: String(p.target),
        realization: String(p.realization),
        progressPercent: Number(p.progress_percent),
        status: String(p.status),
      })),
      posts: postsRaw.map((p) => ({
        id: String(p.id),
        title: String(p.title),
        slug: String(p.slug),
        excerpt: String(p.excerpt),
        body: String(p.body),
        kind: String(p.kind),
        imageUrl: p.image_url ? String(p.image_url) : undefined,
        published: Boolean(p.published),
        publishedAt: String(p.published_at),
        regionName: p.region_name ? String(p.region_name) : undefined,
        categoryScope: (String(p.category_scope || 'Caleg') as NewsScope),
        sourceUrl: p.source_url ? String(p.source_url) : undefined,
        sourceName: p.source_name ? String(p.source_name) : undefined,
        isScraped: Boolean(p.is_scraped),
        lastScrapedAt: p.last_scraped_at ? String(p.last_scraped_at) : undefined,
      })),
      schedules: schedulesRaw.map((s) => ({
        id: String(s.id),
        title: String(s.title),
        date: String(s.date),
        timeRange: String(s.time_range),
        regionId: s.region_id ? String(s.region_id) : undefined,
        regionName: String(s.region_name),
        venue: String(s.venue),
        status: String(s.status),
      })),
    });
  });

  app.post('/api/public/aspirations', rateLimit('pub-asp', 15, 60_000), async (req, res) => {
    const reporterName = typeof req.body?.reporterName === 'string' ? req.body.reporterName.trim() : '';
    const reporterContact = typeof req.body?.reporterContact === 'string' ? req.body.reporterContact.trim() : '';
    const regionId = typeof req.body?.regionId === 'string' ? req.body.regionId.trim() : '';
    const regionName = typeof req.body?.regionName === 'string' ? req.body.regionName.trim() : regionId;
    const category = typeof req.body?.category === 'string' ? req.body.category.trim() : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';

    if (reporterName.length < 2 || reporterName.length > 120) {
      res.status(400).json({ error: 'Nama pelapor minimal 2 karakter.' });
      return;
    }
    if (reporterContact.length < 5 || reporterContact.length > 120) {
      res.status(400).json({ error: 'Nomor kontak minimal 5 karakter.' });
      return;
    }
    if (!VALID_CATEGORIES.includes(category)) {
      res.status(400).json({ error: 'Kategori aspirasi tidak valid.' });
      return;
    }
    if (title.length < 4 || title.length > 160) {
      res.status(400).json({ error: 'Judul usulan minimal 4 karakter.' });
      return;
    }
    if (description.length < 10 || description.length > 3000) {
      res.status(400).json({ error: 'Uraian aspirasi minimal 10 karakter.' });
      return;
    }

    const seq = Math.floor(100 + Math.random() * 8900);
    const { ticketNumber, verifyCode, lookupKey } = generateTicketPair(new Date().getFullYear(), seq);
    const id = createId('asp');
    const now = new Date().toISOString();

    await dbRun(
      `INSERT INTO aspirations (id, ticket_number, verify_code, reporter_name, reporter_contact, region_id, region_name, category, title, description, status, priority, estimated_budget, assignee_name, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Masuk', 'Sedang', 0, 'Belum ditugaskan', 'Publik', ?, ?)`,
      [id, ticketNumber, verifyCode, reporterName, reporterContact, regionId, regionName, category, title, description, now, now]
    );
    await dbRun(
      `INSERT INTO ticket_lookups (lookup_key, ticket_number, category, region_name, title, status, last_note, updated_at)
       VALUES (?, ?, ?, ?, ?, 'Masuk', ?, ?)`,
      [lookupKey, ticketNumber, category, regionName, title, 'Aspirasi telah diterima dan menunggu verifikasi awal tim sekretariat.', now]
    );
    await dbRun(
      `INSERT INTO aspiration_logs (id, aspiration_id, ticket_number, old_status, new_status, note, actor_uid, actor_name, created_at)
       VALUES (?, ?, ?, 'Baru', 'Masuk', 'Usulan warga masuk melalui portal publik.', NULL, 'Warga Pengusul', ?)`,
      [createId('alog'), id, ticketNumber, now]
    );

    res.status(201).json({ id, ticketNumber, verifyCode });
  });

  app.post('/api/public/tickets/check', rateLimit('pub-ticket', 30, 60_000), async (req, res) => {
    const ticketNumber = typeof req.body?.ticketNumber === 'string' ? req.body.ticketNumber : '';
    const verifyCode = typeof req.body?.verifyCode === 'string' ? req.body.verifyCode : '';
    if (!ticketNumber.trim() || !verifyCode.trim()) {
      res.status(400).json({ error: 'Nomor tiket dan kode verifikasi wajib diisi.' });
      return;
    }
    const key = buildTicketLookupKey(ticketNumber, verifyCode);
    const row = await dbGet<Record<string, unknown>>(
      `SELECT ticket_number, category, region_name, title, status, last_note, updated_at
       FROM ticket_lookups WHERE lookup_key = ?`,
      [key]
    );
    if (!row) {
      res.json({ result: null });
      return;
    }
    res.json({
      result: {
        ticketNumber: String(row.ticket_number),
        category: String(row.category),
        regionName: String(row.region_name),
        title: String(row.title),
        status: String(row.status),
        lastNote: String(row.last_note),
        updatedAt: String(row.updated_at),
      },
    });
  });

  app.post('/api/public/volunteers', rateLimit('pub-vol', 15, 60_000), async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const contact = typeof req.body?.contact === 'string' ? req.body.contact.trim() : '';
    const regionId = typeof req.body?.regionId === 'string' ? req.body.regionId.trim() : '';
    const regionName = typeof req.body?.regionName === 'string' ? req.body.regionName.trim() : regionId;
    const roleTitle = typeof req.body?.roleTitle === 'string' ? req.body.roleTitle.trim() : '';
    const skills = typeof req.body?.skills === 'string' ? req.body.skills.trim() : '';

    if (name.length < 2 || contact.length < 5 || !regionId || roleTitle.length < 2 || skills.length < 2) {
      res.status(400).json({ error: 'Lengkapi seluruh data pendaftaran relawan.' });
      return;
    }

    const id = createId('vol');
    await dbRun(
      `INSERT INTO volunteers (id, name, contact, region_id, region_name, role_title, skills, status, approved_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Menunggu', '', ?)`,
      [id, name, contact, regionId, regionName, roleTitle, skills, new Date().toISOString()]
    );
    res.status(201).json({ id });
  });

  // =========================================================================
  // PROTECTED DASHBOARD ROUTES
  // =========================================================================
  app.get('/api/dashboard/bundle', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const isGlobal = user.role === 'admin' || user.role === 'anggota_dewan' || user.role === 'tenaga_ahli';

    const regionsRaw = await dbAll<Record<string, unknown>>('SELECT * FROM regions ORDER BY code ASC');
    const schedulesRaw = await dbAll<Record<string, unknown>>('SELECT * FROM public_schedules ORDER BY date ASC');

    let aspRaw: Record<string, unknown>[] = [];
    let visitRaw: Record<string, unknown>[] = [];
    let volRaw: Record<string, unknown>[] = [];

    if (isGlobal) {
      aspRaw = await dbAll('SELECT * FROM aspirations ORDER BY created_at DESC LIMIT 200');
      visitRaw = await dbAll('SELECT * FROM visits ORDER BY date DESC LIMIT 200');
      volRaw = await dbAll('SELECT * FROM volunteers ORDER BY created_at DESC LIMIT 200');
    } else if (user.regionIds.length > 0) {
      const placeholders = user.regionIds.map(() => '?').join(',');
      aspRaw = await dbAll(`SELECT * FROM aspirations WHERE region_id IN (${placeholders}) ORDER BY created_at DESC LIMIT 200`, user.regionIds);
      visitRaw = await dbAll(`SELECT * FROM visits WHERE region_id IN (${placeholders}) ORDER BY date DESC LIMIT 200`, user.regionIds);
      if (user.role !== 'relawan_lapangan') {
        volRaw = await dbAll(`SELECT * FROM volunteers WHERE region_id IN (${placeholders}) ORDER BY created_at DESC LIMIT 200`, user.regionIds);
      }
    }

    const aspLogRaw = await dbAll<Record<string, unknown>>('SELECT * FROM aspiration_logs ORDER BY created_at DESC LIMIT 200');
    const postRaw =
      user.role === 'admin'
        ? await dbAll<Record<string, unknown>>('SELECT * FROM posts ORDER BY published_at DESC LIMIT 100')
        : await dbAll<Record<string, unknown>>('SELECT * FROM posts WHERE published = 1 ORDER BY published_at DESC LIMIT 100');

    let groupsRaw: Record<string, unknown>[] = [];
    let programsRaw: Record<string, unknown>[] = [];
    let assistancesRaw: Record<string, unknown>[] = [];
    if (isGlobal) {
      [groupsRaw, programsRaw, assistancesRaw] = await Promise.all([
        dbAll('SELECT * FROM `groups` ORDER BY created_at DESC LIMIT 100'),
        dbAll('SELECT * FROM programs ORDER BY year DESC LIMIT 100'),
        dbAll('SELECT * FROM assistances ORDER BY created_at DESC LIMIT 100'),
      ]);
    }

    let usersRaw: Record<string, unknown>[] = [];
    let auditRaw: Record<string, unknown>[] = [];
    if (user.role === 'admin' || user.role === 'anggota_dewan') {
      [usersRaw, auditRaw] = await Promise.all([
        dbAll('SELECT id, name, email, role, region_ids, active, created_at, updated_at FROM users ORDER BY created_at DESC LIMIT 100'),
        dbAll('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100'),
      ]);
    }

    res.json({
      regions: regionsRaw.map(mapRegionRow),
      schedules: schedulesRaw.map((s) => ({
        id: String(s.id),
        title: String(s.title),
        date: String(s.date),
        timeRange: String(s.time_range),
        regionId: s.region_id ? String(s.region_id) : undefined,
        regionName: String(s.region_name),
        venue: String(s.venue),
        status: String(s.status),
      })),
      aspirations: aspRaw.map(mapAspirationRow),
      aspirationLogs: aspLogRaw.map((l) => ({
        id: String(l.id),
        aspirationId: String(l.aspiration_id),
        ticketNumber: String(l.ticket_number ?? ''),
        oldStatus: String(l.old_status),
        newStatus: String(l.new_status),
        note: String(l.note),
        actorUid: l.actor_uid ? String(l.actor_uid) : undefined,
        actorName: String(l.actor_name),
        createdAt: String(l.created_at),
      })),
      visits: visitRaw.map((v) => ({
        id: String(v.id),
        regionId: String(v.region_id),
        regionName: String(v.region_name),
        date: String(v.date),
        kind: String(v.kind),
        location: String(v.location),
        report: String(v.report),
        attendeesCount: Number(v.attendees_count ?? 0),
        createdByUid: String(v.created_by_uid),
        createdAt: String(v.created_at),
      })),
      volunteers: volRaw.map((v) => ({
        id: String(v.id),
        name: String(v.name),
        contact: String(v.contact),
        regionId: String(v.region_id),
        regionName: String(v.region_name),
        roleTitle: String(v.role_title),
        skills: String(v.skills),
        status: String(v.status),
        consentContact: v.consent_contact === undefined ? true : Boolean(v.consent_contact),
        approvedAt: v.approved_at ? String(v.approved_at) : '',
        createdAt: String(v.created_at),
      })),
      groups: groupsRaw.map((g) => ({
        id: String(g.id),
        name: String(g.name),
        kind: String(g.kind),
        leaderName: String(g.leader_name),
        regionId: String(g.region_id),
        regionName: String(g.region_name),
        legalityNumber: String(g.legality_number),
        contactPhone: g.contact_phone ? String(g.contact_phone) : '',
        contactAddress: g.contact_address ? String(g.contact_address) : '',
        consentContact: g.consent_contact === undefined ? true : Boolean(g.consent_contact),
        memberCount: Number(g.member_count ?? 0),
        createdAt: String(g.created_at),
      })),
      programs: programsRaw.map((p) => ({
        id: String(p.id),
        name: String(p.name),
        budgetSource: String(p.budget_source),
        year: Number(p.year),
        agency: String(p.agency),
        allocatedBudget: Number(p.allocated_budget ?? 0),
      })),
      assistances: assistancesRaw.map((a) => ({
        id: String(a.id),
        groupId: String(a.group_id),
        groupName: String(a.group_name),
        programId: String(a.program_id),
        programName: String(a.program_name),
        aspirationId: a.aspiration_id ? String(a.aspiration_id) : undefined,
        regionId: String(a.region_id),
        valueAmount: Number(a.value_amount ?? 0),
        status: String(a.status),
        handoverDate: String(a.handover_date),
        evidenceKey: String(a.evidence_key),
        createdAt: String(a.created_at),
      })),
      posts: postRaw.map((p) => ({
        id: String(p.id),
        title: String(p.title),
        slug: String(p.slug),
        excerpt: String(p.excerpt),
        body: String(p.body),
        kind: String(p.kind),
        imageUrl: p.image_url ? String(p.image_url) : undefined,
        published: Boolean(p.published),
        publishedAt: String(p.published_at),
        regionName: p.region_name ? String(p.region_name) : undefined,
        categoryScope: (String(p.category_scope || 'Caleg') as NewsScope),
        sourceUrl: p.source_url ? String(p.source_url) : undefined,
        sourceName: p.source_name ? String(p.source_name) : undefined,
        isScraped: Boolean(p.is_scraped),
        lastScrapedAt: p.last_scraped_at ? String(p.last_scraped_at) : undefined,
      })),
      staffUsers: usersRaw.map((u) => ({
        id: String(u.id),
        uid: String(u.id),
        name: String(u.name),
        email: String(u.email),
        role: u.role as StaffRole,
        regionIds: parseRegionIds(u.region_ids),
        active: Boolean(u.active),
        createdAt: String(u.created_at),
        updatedAt: String(u.updated_at),
      })),
      auditLogs: auditRaw.map((a) => ({
        id: String(a.id),
        userId: String(a.user_id),
        userName: String(a.user_name),
        action: String(a.action),
        objectType: String(a.object_type),
        objectId: a.object_id ? String(a.object_id) : undefined,
        summary: String(a.summary),
        createdAt: String(a.created_at),
      })),
    });
  });

  app.patch('/api/aspirations/:id', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (!['admin', 'tenaga_ahli', 'koordinator_wilayah'].includes(user.role)) {
      res.status(403).json({ error: 'Anda tidak memiliki izin mengubah status aspirasi.' });
      return;
    }
    const row = await dbGet<Record<string, unknown>>('SELECT * FROM aspirations WHERE id = ?', [req.params.id]);
    if (!row) {
      res.status(404).json({ error: 'Aspirasi tidak ditemukan.' });
      return;
    }
    const asp = mapAspirationRow(row);
    if (!canAccessRegion(user, asp.regionId)) {
      res.status(403).json({ error: 'Aspirasi berada di luar wilayah tugas Anda.' });
      return;
    }

    const newStatus = String(req.body?.newStatus ?? '') as AspirationStatus;
    const priority = String(req.body?.priority ?? asp.priority) as AspirationPriority;
    const estimatedBudget = Number(req.body?.estimatedBudget ?? asp.estimatedBudget ?? 0);
    const assigneeName = String(req.body?.assigneeName ?? asp.assigneeName ?? 'Belum ditugaskan').trim();
    const note = String(req.body?.note ?? `Status diperbarui menjadi ${newStatus}.`).trim();

    if (!VALID_STATUSES.includes(newStatus) || !VALID_PRIORITIES.includes(priority)) {
      res.status(400).json({ error: 'Status atau prioritas tidak valid.' });
      return;
    }
    if (user.role !== 'admin' && newStatus !== asp.status && !getAllowedNextStatuses(asp.status).includes(newStatus)) {
      res.status(400).json({ error: `Transisi status dari ${asp.status} ke ${newStatus} tidak diizinkan.` });
      return;
    }

    const now = new Date().toISOString();
    await dbRun(
      `UPDATE aspirations SET status = ?, priority = ?, estimated_budget = ?, assignee_name = ?, updated_at = ? WHERE id = ?`,
      [newStatus, priority, Number.isFinite(estimatedBudget) && estimatedBudget >= 0 ? estimatedBudget : 0, assigneeName || 'Belum ditugaskan', now, asp.id]
    );

    const lookupKey = buildTicketLookupKey(asp.ticketNumber, asp.verifyCode);
    await dbRun(
      `UPDATE ticket_lookups SET status = ?, last_note = ?, updated_at = ? WHERE lookup_key = ?`,
      [newStatus, note.slice(0, 500), now, lookupKey]
    );
    await dbRun(
      `INSERT INTO aspiration_logs (id, aspiration_id, ticket_number, old_status, new_status, note, actor_uid, actor_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [createId('alog'), asp.id, asp.ticketNumber, asp.status, newStatus, note.slice(0, 600), user.id, user.name, now]
    );
    await writeAudit(user, 'UPDATE_STATUS', 'aspiration', asp.id, `${asp.ticketNumber}: ${asp.status} → ${newStatus}`);
    res.json({ ok: true });
  });

  app.post('/api/visits', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const regionId = String(req.body?.regionId ?? '').trim();
    const regionName = String(req.body?.regionName ?? regionId).trim();
    const date = String(req.body?.date ?? '').trim();
    const kind = String(req.body?.kind ?? 'Reses').trim();
    const location = String(req.body?.location ?? '').trim();
    const report = String(req.body?.report ?? '').trim();
    const attendeesCount = Math.max(0, Number(req.body?.attendeesCount ?? 0));

    if (!regionId || !date || !location) {
      res.status(400).json({ error: 'Wilayah, tanggal, dan lokasi wajib diisi.' });
      return;
    }
    if (!canAccessRegion(user, regionId)) {
      res.status(403).json({ error: 'Anda tidak memiliki akses ke wilayah ini.' });
      return;
    }
    const id = createId('vis');
    await dbRun(
      `INSERT INTO visits (id, region_id, region_name, date, kind, location, report, attendees_count, created_by_uid, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, regionId, regionName, date, kind, location, report, attendeesCount, user.id, new Date().toISOString()]
    );
    await writeAudit(user, 'CREATE', 'visit', id, `Kunjungan ${kind} di ${location}`);
    res.status(201).json({ id });
  });

  app.post('/api/regions', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Hanya Admin yang dapat menambah wilayah dapil.' });
      return;
    }
    const code = String(req.body?.code ?? '').trim();
    const name = String(req.body?.name ?? '').trim();
    const kind = String(req.body?.kind ?? 'kecamatan').trim();
    const parentId = req.body?.parentId ? String(req.body.parentId).trim() : null;
    const lat = Number(req.body?.lat ?? -6.32);
    const lng = Number(req.body?.lng ?? 107.33);
    if (!code || !name) {
      res.status(400).json({ error: 'Kode dan nama wilayah wajib diisi.' });
      return;
    }
    const id = createId('reg');
    await dbRun(
      `INSERT INTO regions (id, code, name, kind, parent_id, lat, lng, aspiration_count, realized_count, program_count, visit_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0)`,
      [id, code, name, kind, parentId, lat, lng]
    );
    await writeAudit(user, 'CREATE', 'region', id, `Menambah wilayah ${name}`);
    res.status(201).json({ id });
  });

  app.patch('/api/volunteers/:id', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'admin' && user.role !== 'koordinator_wilayah') {
      res.status(403).json({ error: 'Tidak memiliki izin memperbarui status relawan.' });
      return;
    }
    const vol = await dbGet<Record<string, unknown>>('SELECT * FROM volunteers WHERE id = ?', [req.params.id]);
    if (!vol) {
      res.status(404).json({ error: 'Relawan tidak ditemukan.' });
      return;
    }
    if (!canAccessRegion(user, String(vol.region_id))) {
      res.status(403).json({ error: 'Relawan berada di luar wilayah tugas Anda.' });
      return;
    }
    const status = String(req.body?.status ?? '');
    if (!['Menunggu', 'Disetujui', 'Nonaktif'].includes(status)) {
      res.status(400).json({ error: 'Status relawan tidak valid.' });
      return;
    }
    const approvedAt = status === 'Disetujui' ? new Date().toISOString().slice(0, 10) : String(vol.approved_at ?? '');
    await dbRun('UPDATE volunteers SET status = ?, approved_at = ? WHERE id = ?', [status, approvedAt, req.params.id]);
    await writeAudit(user, 'UPDATE_STATUS', 'volunteer', String(req.params.id), `${String(vol.name)} → ${status}`);
    res.json({ ok: true });
  });

  app.post('/api/groups', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (!canEditAssistance(user.role)) {
      res.status(403).json({ error: 'Hanya Admin atau Tenaga Ahli yang dapat menambah kelompok.' });
      return;
    }
    const id = createId('grp');
    const name = String(req.body?.name ?? '').trim();
    const kind = String(req.body?.kind ?? 'Kelompok Tani').trim();
    const leaderName = String(req.body?.leaderName ?? '').trim();
    const regionId = String(req.body?.regionId ?? '').trim();
    const regionName = String(req.body?.regionName ?? regionId).trim();
    const legalityNumber = String(req.body?.legalityNumber ?? '').trim();
    const contactPhone = String(req.body?.contactPhone ?? '').trim();
    const contactAddress = String(req.body?.contactAddress ?? '').trim();
    const consentContact = req.body?.consentContact === false ? 0 : 1;
    const memberCount = Math.max(0, Number(req.body?.memberCount ?? 0));
    if (!name || !leaderName || !legalityNumber || !regionId) {
      res.status(400).json({ error: 'Lengkapi data kelompok penerima.' });
      return;
    }
    if (!normalizeIndonesianPhone(contactPhone)) {
      res.status(400).json({ error: 'Nomor HP/WA ketua kelompok wajib diisi dan harus valid (contoh: 0812xxxxxxxx).' });
      return;
    }
    await dbRun(
      `INSERT INTO \`groups\` (id, name, kind, leader_name, region_id, region_name, legality_number, contact_phone, contact_address, consent_contact, member_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, name, kind, leaderName, regionId, regionName, legalityNumber, contactPhone, contactAddress, consentContact, memberCount, new Date().toISOString()]
    );
    await writeAudit(user, 'CREATE', 'group', id, `Menambah kelompok ${name} (${contactPhone})`);
    res.status(201).json({ id });
  });

  app.get('/api/groups/:id/members', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (!['admin', 'anggota_dewan', 'tenaga_ahli'].includes(user.role)) {
      res.status(403).json({ error: 'Tidak memiliki akses ke daftar anggota penerima.' });
      return;
    }
    const rows = await dbAll<Record<string, unknown>>(
      `SELECT id, name, nik_masked, role_in_group, contact_phone, consent_contact, created_at FROM group_members WHERE group_id = ? ORDER BY created_at DESC`,
      [req.params.id]
    );
    res.json({
      members: rows.map((m) => ({
        id: String(m.id),
        name: String(m.name),
        nikMasked: String(m.nik_masked),
        nikCiphertext: 'terenkripsi',
        roleInGroup: String(m.role_in_group),
        contactPhone: m.contact_phone ? String(m.contact_phone) : '',
        consentContact: m.consent_contact === undefined ? true : Boolean(m.consent_contact),
        createdAt: String(m.created_at),
      })),
    });
  });

  app.post('/api/groups/:id/members', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (!canEditAssistance(user.role)) {
      res.status(403).json({ error: 'Hanya Admin atau Tenaga Ahli yang dapat menambah anggota.' });
      return;
    }
    const name = String(req.body?.name ?? '').trim();
    const rawNik = String(req.body?.rawNik ?? '').trim();
    const contactPhone = String(req.body?.contactPhone ?? '').trim();
    const consentContact = req.body?.consentContact === false ? 0 : 1;
    const roleInGroup = String(req.body?.roleInGroup ?? 'Anggota').trim() || 'Anggota';
    if (name.length < 2) {
      res.status(400).json({ error: 'Nama anggota minimal 2 karakter.' });
      return;
    }
    if (!isValidIndonesianNik(rawNik)) {
      res.status(400).json({ error: 'NIK harus terdiri dari tepat 16 digit angka.' });
      return;
    }
    if (!normalizeIndonesianPhone(contactPhone)) {
      res.status(400).json({ error: 'Nomor HP/WA anggota wajib diisi dan harus valid (contoh: 0812xxxxxxxx).' });
      return;
    }
    const id = createId('mem');
    await dbRun(
      `INSERT INTO group_members (id, group_id, name, nik_masked, nik_ciphertext, role_in_group, contact_phone, consent_contact, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, req.params.id, name, maskNik(rawNik), encryptNik(rawNik), roleInGroup, contactPhone, consentContact, new Date().toISOString()]
    );
    await writeAudit(user, 'CREATE', 'group_member', id, `Menambah anggota & kontak pada ${req.params.id}`);
    res.status(201).json({ id });
  });

  app.post('/api/programs', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (!canEditAssistance(user.role)) {
      res.status(403).json({ error: 'Hanya Admin atau Tenaga Ahli yang dapat menambah program.' });
      return;
    }
    const name = String(req.body?.name ?? '').trim();
    const budgetSource = String(req.body?.budgetSource ?? 'APBN').trim();
    const year = Number(req.body?.year ?? new Date().getFullYear());
    const agency = String(req.body?.agency ?? '').trim();
    const allocatedBudget = Math.max(0, Number(req.body?.allocatedBudget ?? 0));
    if (!name || !agency) {
      res.status(400).json({ error: 'Nama program dan instansi wajib diisi.' });
      return;
    }
    const id = createId('prog');
    await dbRun(
      `INSERT INTO programs (id, name, budget_source, year, agency, allocated_budget) VALUES (?, ?, ?, ?, ?, ?)`,
      [id, name, budgetSource, year, agency, allocatedBudget]
    );
    await writeAudit(user, 'CREATE', 'program', id, `Menambah program ${name}`);
    res.status(201).json({ id });
  });

  app.post('/api/assistances', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (!canEditAssistance(user.role)) {
      res.status(403).json({ error: 'Hanya Admin atau Tenaga Ahli yang dapat mencatat bantuan.' });
      return;
    }
    const groupId = String(req.body?.groupId ?? '').trim();
    const groupName = String(req.body?.groupName ?? '').trim();
    const programId = String(req.body?.programId ?? '').trim();
    const programName = String(req.body?.programName ?? '').trim();
    const regionId = String(req.body?.regionId ?? '').trim();
    const valueAmount = Math.max(0, Number(req.body?.valueAmount ?? 0));
    const status = String(req.body?.status ?? 'Direncanakan').trim();
    const handoverDate = String(req.body?.handoverDate ?? '').trim();
    const evidenceKey = String(req.body?.evidenceKey ?? 'belum-diunggah').trim();
    if (!groupId || !programId) {
      res.status(400).json({ error: 'Pilih kelompok dan program terlebih dahulu.' });
      return;
    }
    const id = createId('ast');
    await dbRun(
      `INSERT INTO assistances (id, group_id, group_name, program_id, program_name, aspiration_id, region_id, value_amount, status, handover_date, evidence_key, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
      [id, groupId, groupName, programId, programName, regionId, valueAmount, status, handoverDate, evidenceKey, new Date().toISOString()]
    );
    await writeAudit(user, 'CREATE', 'assistance', id, `Bantuan ke ${groupName || groupId} (${status})`);
    res.status(201).json({ id });
  });

  app.put('/api/site-config', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Hanya Admin yang dapat mengubah konfigurasi website.' });
      return;
    }
    const c = req.body ?? {};
    const now = new Date().toISOString();
    await dbRun(
      `UPDATE site_config
       SET member_name = ?, brand_wordmark = ?, council_level = ?, faction_or_party = ?, commission = ?,
           constituency_name = ?, term_period = ?, short_bio = ?, full_bio = ?, office_address = ?,
           email = ?, phone = ?, whatsapp = ?, updated_at = ?
       WHERE id = 'main'`,
      [
        String(c.memberName ?? ''),
        String(c.brandWordmark ?? ''),
        String(c.councilLevel ?? 'DPR RI'),
        String(c.factionOrParty ?? ''),
        String(c.commission ?? ''),
        String(c.constituencyName ?? ''),
        String(c.termPeriod ?? ''),
        String(c.shortBio ?? ''),
        String(c.fullBio ?? ''),
        String(c.officeAddress ?? ''),
        String(c.email ?? ''),
        String(c.phone ?? ''),
        String(c.whatsapp ?? ''),
        now,
      ]
    );
    await writeAudit(user, 'UPDATE', 'site_config', 'main', `Pembaruan profil (${String(c.councilLevel ?? '')})`);
    res.json({ ok: true });
  });

  app.post('/api/posts', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Hanya Admin yang dapat menerbitkan konten.' });
      return;
    }
    const title = String(req.body?.title ?? '').trim();
    const excerpt = String(req.body?.excerpt ?? '').trim();
    const body = String(req.body?.body ?? '').trim();
    const kind = String(req.body?.kind ?? 'Berita').trim();
    const regionName = String(req.body?.regionName ?? '').trim();
    const rawScope = String(req.body?.categoryScope ?? 'Caleg').trim();
    const categoryScope: NewsScope =
      rawScope === 'Nasional' || rawScope === 'Lokal' ? rawScope : 'Caleg';
    const sourceUrl = String(req.body?.sourceUrl ?? '').trim() || null;
    const sourceName = String(req.body?.sourceName ?? '').trim() || null;
    const imageUrl = String(req.body?.imageUrl ?? '').trim() || null;
    const isScraped = req.body?.isScraped ? 1 : 0;

    if (title.length < 4 || excerpt.length < 10 || body.length < 10) {
      res.status(400).json({ error: 'Lengkapi judul, ringkasan, dan isi konten (minimal 10 karakter).' });
      return;
    }
    const id = createId('post');
    await dbRun(
      `INSERT INTO posts (id, title, slug, excerpt, body, kind, image_url, published, published_at, region_name, category_scope, source_url, source_name, is_scraped, last_scraped_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        title,
        buildSlug(title),
        excerpt,
        body,
        kind,
        imageUrl,
        new Date().toISOString().slice(0, 10),
        regionName,
        categoryScope,
        sourceUrl,
        sourceName,
        isScraped,
        isScraped ? new Date().toISOString() : null,
      ]
    );
    await writeAudit(user, 'CREATE', 'post', id, `Konten (${categoryScope}): ${title}`);
    res.status(201).json({ id });
  });

  // Automated News Scraper (Nasional & Lokal) from manually inputted URL
  app.post('/api/news/scrape', requireAuth, rateLimit('news-scrape', 15, 60_000), async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Hanya Admin yang dapat mengambil berita dari tautan eksternal.' });
      return;
    }
    const rawUrl = String(req.body?.url ?? '').trim();
    const scope: NewsScope = req.body?.scope === 'Lokal' ? 'Lokal' : 'Nasional';
    const regionName = String(req.body?.regionName ?? '').trim() || (scope === 'Nasional' ? 'Nasional' : 'Lokal Dapil');

    try {
      const meta = await scrapeArticleMetadata(rawUrl);
      const nowIso = new Date().toISOString();
      const existing = await dbGet<{ id: string }>('SELECT id FROM posts WHERE source_url = ?', [meta.sourceUrl]);
      const id = existing?.id || createId('news');

      if (existing) {
        await dbRun(
          `UPDATE posts
           SET title = ?, slug = ?, excerpt = ?, body = ?, image_url = ?, published_at = ?, region_name = ?,
               category_scope = ?, source_name = ?, is_scraped = 1, last_scraped_at = ?
           WHERE id = ?`,
          [
            meta.title,
            buildSlug(meta.title),
            meta.excerpt,
            meta.body,
            meta.imageUrl,
            meta.publishedAt,
            regionName,
            scope,
            meta.sourceName,
            nowIso,
            id,
          ]
        );
      } else {
        await dbRun(
          `INSERT INTO posts (id, title, slug, excerpt, body, kind, image_url, published, published_at, region_name, category_scope, source_url, source_name, is_scraped, last_scraped_at)
           VALUES (?, ?, ?, ?, ?, 'Berita', ?, 1, ?, ?, ?, ?, ?, 1, ?)`,
          [
            id,
            meta.title,
            buildSlug(meta.title),
            meta.excerpt,
            meta.body,
            meta.imageUrl,
            meta.publishedAt,
            regionName,
            scope,
            meta.sourceUrl,
            meta.sourceName,
            nowIso,
          ]
        );
      }

      await writeAudit(user, 'SCRAPE', 'post', id, `Scraper ${scope}: ${meta.sourceName}`);
      res.status(existing ? 200 : 201).json({
        id,
        updated: Boolean(existing),
        post: {
          id,
          title: meta.title,
          slug: buildSlug(meta.title),
          excerpt: meta.excerpt,
          body: meta.body,
          kind: 'Berita',
          imageUrl: meta.imageUrl ?? undefined,
          published: true,
          publishedAt: meta.publishedAt,
          regionName,
          categoryScope: scope,
          sourceUrl: meta.sourceUrl,
          sourceName: meta.sourceName,
          isScraped: true,
          lastScrapedAt: nowIso,
        },
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Gagal mengambil metadata berita dari tautan tersebut.',
      });
    }
  });

  app.post('/api/news/scrape-all', requireAuth, rateLimit('news-scrape-all', 5, 60_000), async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Hanya Admin yang dapat menyegarkan tautan berita.' });
      return;
    }
    const scrapedRows = await dbAll<Record<string, unknown>>(
      'SELECT id, source_url, category_scope, region_name FROM posts WHERE is_scraped = 1 AND source_url IS NOT NULL LIMIT 20'
    );
    let updated = 0;
    let failed = 0;
    const nowIso = new Date().toISOString();

    for (const row of scrapedRows) {
      try {
        const meta = await scrapeArticleMetadata(String(row.source_url));
        await dbRun(
          `UPDATE posts SET title = ?, slug = ?, excerpt = ?, body = ?, image_url = ?, published_at = ?, source_name = ?, last_scraped_at = ? WHERE id = ?`,
          [
            meta.title,
            buildSlug(meta.title),
            meta.excerpt,
            meta.body,
            meta.imageUrl,
            meta.publishedAt,
            meta.sourceName,
            nowIso,
            String(row.id),
          ]
        );
        updated += 1;
      } catch {
        failed += 1;
      }
    }

    await writeAudit(user, 'SCRAPE_REFRESH', 'post', 'batch', `Segarkan scraper: ${updated} berhasil, ${failed} gagal`);
    res.json({ updated, failed, total: scrapedRows.length });
  });

  app.delete('/api/posts/:id', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Hanya Admin yang dapat menghapus konten.' });
      return;
    }
    await dbRun('DELETE FROM posts WHERE id = ?', [req.params.id]);
    await writeAudit(user, 'DELETE', 'post', String(req.params.id), `Hapus konten ${req.params.id}`);
    res.json({ ok: true });
  });

  // Unified Bank Kontak (Relawan, Kelompok Bantuan, Masyarakat/Anggota, Aspirasi)
  // Strictly read-only aggregation without returning raw/encrypted NIKs or linking volunteer rows to beneficiary FKs.
  app.get('/api/contacts', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'admin' && user.role !== 'anggota_dewan') {
      res.status(403).json({ error: 'Bank Kontak hanya dapat diakses oleh Admin dan Anggota Dewan.' });
      return;
    }

    const [vols, groups, members, asps] = await Promise.all([
      dbAll<Record<string, unknown>>('SELECT id, name, contact, region_id, region_name, role_title, status, consent_contact, created_at FROM volunteers ORDER BY created_at DESC LIMIT 300'),
      dbAll<Record<string, unknown>>('SELECT id, name, kind, leader_name, region_id, region_name, contact_phone, contact_address, consent_contact, created_at FROM `groups` ORDER BY created_at DESC LIMIT 300'),
      dbAll<Record<string, unknown>>(
        `SELECT m.id, m.name, m.role_in_group, m.contact_phone, m.consent_contact, m.created_at,
                g.name as group_name, g.region_id, g.region_name
         FROM group_members m
         INNER JOIN \`groups\` g ON g.id = m.group_id
         ORDER BY m.created_at DESC LIMIT 500`
      ),
      dbAll<Record<string, unknown>>('SELECT id, reporter_name, reporter_contact, region_id, region_name, category, ticket_number, created_at FROM aspirations ORDER BY created_at DESC LIMIT 300'),
    ]);

    const items: BankContactItem[] = [];

    for (const v of vols) {
      const phone = String(v.contact ?? '').trim();
      items.push({
        id: `vol:${String(v.id)}`,
        name: String(v.name),
        phone,
        normalizedPhone: normalizeIndonesianPhone(phone),
        source: 'Relawan',
        regionId: String(v.region_id),
        regionName: String(v.region_name || v.region_id),
        roleOrGroup: `${String(v.role_title)} (${String(v.status)})`,
        consentContact: v.consent_contact === undefined ? true : Boolean(v.consent_contact),
        createdAt: String(v.created_at ?? ''),
      });
    }

    for (const g of groups) {
      const phone = String(g.contact_phone ?? '').trim();
      items.push({
        id: `grp:${String(g.id)}`,
        name: `${String(g.leader_name)} (${String(g.name)})`,
        phone,
        normalizedPhone: normalizeIndonesianPhone(phone),
        source: 'Kelompok Bantuan',
        regionId: String(g.region_id),
        regionName: String(g.region_name || g.region_id),
        roleOrGroup: String(g.kind),
        address: g.contact_address ? String(g.contact_address) : undefined,
        consentContact: g.consent_contact === undefined ? true : Boolean(g.consent_contact),
        createdAt: String(g.created_at ?? ''),
      });
    }

    for (const m of members) {
      const phone = String(m.contact_phone ?? '').trim();
      items.push({
        id: `mem:${String(m.id)}`,
        name: String(m.name),
        phone,
        normalizedPhone: normalizeIndonesianPhone(phone),
        source: 'Masyarakat/Anggota',
        regionId: String(m.region_id),
        regionName: String(m.region_name || m.region_id),
        roleOrGroup: `${String(m.role_in_group || 'Anggota')} · ${String(m.group_name)}`,
        consentContact: m.consent_contact === undefined ? true : Boolean(m.consent_contact),
        createdAt: String(m.created_at ?? ''),
      });
    }

    for (const a of asps) {
      const phone = String(a.reporter_contact ?? '').trim();
      items.push({
        id: `asp:${String(a.id)}`,
        name: String(a.reporter_name),
        phone,
        normalizedPhone: normalizeIndonesianPhone(phone),
        source: 'Aspirasi',
        regionId: String(a.region_id),
        regionName: String(a.region_name || a.region_id),
        roleOrGroup: `${String(a.ticket_number)} · ${String(a.category)}`,
        consentContact: true,
        createdAt: String(a.created_at ?? ''),
      });
    }

    res.json({ contacts: items });
  });

  app.post('/api/users', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Hanya Admin yang dapat mengelola pengguna.' });
      return;
    }
    const name = String(req.body?.name ?? '').trim();
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const role = String(req.body?.role ?? 'koordinator_wilayah') as StaffRole;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const regionIds = Array.isArray(req.body?.regionIds)
      ? req.body.regionIds.filter((x: unknown) => typeof x === 'string')
      : [];

    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !VALID_ROLES.includes(role)) {
      res.status(400).json({ error: 'Data pengguna tidak lengkap atau tidak valid.' });
      return;
    }

    const existing = await dbGet<{ id: string }>('SELECT id FROM users WHERE email = ?', [email]);
    const now = new Date().toISOString();

    if (existing) {
      if (password && password.length < 8) {
        res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter.' });
        return;
      }
      if (password) {
        await dbRun(
          `UPDATE users SET name = ?, role = ?, region_ids = ?, password_hash = ?, active = 1, updated_at = ? WHERE id = ?`,
          [name, role, JSON.stringify(regionIds), hashPassword(password), now, existing.id]
        );
      } else {
        await dbRun(
          `UPDATE users SET name = ?, role = ?, region_ids = ?, active = 1, updated_at = ? WHERE id = ?`,
          [name, role, JSON.stringify(regionIds), now, existing.id]
        );
      }
      await writeAudit(user, 'UPDATE', 'user', existing.id, `${email} (${role})`);
      res.json({ id: existing.id });
      return;
    }

    if (password.length < 8) {
      res.status(400).json({ error: 'Kata sandi pengguna baru minimal 8 karakter.' });
      return;
    }
    const id = createId('usr');
    await dbRun(
      `INSERT INTO users (id, name, email, password_hash, role, region_ids, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [id, name, email, hashPassword(password), role, JSON.stringify(regionIds), now, now]
    );
    await writeAudit(user, 'CREATE', 'user', id, `${email} (${role})`);
    res.status(201).json({ id });
  });

  app.post('/api/seed', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Hanya Admin yang dapat memuat data contoh awal.' });
      return;
    }
    await seedDemoOperationalData(user.id);
    await writeAudit(user, 'SEED_DATA', 'system', 'initial', 'Memuat data contoh awal portal dan dapil');
    res.json({ ok: true });
  });

  // Versioned Android REST API (/api/v1/*) & session-admin API key management (/api/admin/api-keys)
  registerAndroidApiRoutes(app, {
    requireSessionAdmin,
    rateLimit,
    writeAudit: async (actor, action, objectType, objectId, summary) => {
      await dbRun(
        `INSERT INTO audit_logs (id, user_id, user_name, action, object_type, object_id, summary, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [createId('aud'), actor.id, actor.name, action, objectType, objectId, summary.slice(0, 300), new Date().toISOString()]
      );
    },
  });

  // Error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Server error:', err);
    res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
  });

  // Vite dev middleware or production static files
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build belum tersedia.');
      }
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Portal Anggota Dewan berjalan di port ${port} (database: ${getDbEngine()})`);
  });
}

void createServer();
