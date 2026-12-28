import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import type { ApiKeyScope, NewsScope, StaffRole } from '../src/types.ts';
import {
  buildSlug,
  buildTicketLookupKey,
  canEditAssistance,
  generateTicketPair,
  getAllowedNextStatuses,
  isValidIndonesianNik,
  maskNik,
  normalizeIndonesianPhone,
} from '../src/utils/domain.ts';
import {
  createId,
  createSessionToken,
  encryptNik,
  extractBearerToken,
  hashSessionToken,
  verifyPassword,
} from './auth.ts';
import { dbAll, dbGet, dbRun, getDbEngine } from './db.ts';
import { scrapeArticleMetadata } from './scraper.ts';

export interface AuthPrincipal {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  regionIds: string[];
  active: boolean;
  authType: 'session' | 'api_key';
  scopes?: ApiKeyScope[];
  apiKeyId?: string;
}

interface V1Request extends Request {
  principal?: AuthPrincipal;
}

export const ALL_API_KEY_SCOPES: ApiKeyScope[] = [
  'read:public',
  'read:dashboard',
  'write:aspirations',
  'write:visits',
  'write:volunteers',
  'write:news',
  'read:contacts',
  'write:bantuan',
];

export const VALID_V1_ROLES: StaffRole[] = [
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

const VALID_STATUSES = [
  'Masuk',
  'Verifikasi',
  'Survei',
  'Diusulkan',
  'Disetujui',
  'Ditolak',
  'Direalisasikan',
  'Selesai',
];

const VALID_PRIORITIES = ['Rendah', 'Sedang', 'Tinggi', 'Mendesak'];

export function generateApiKeyPair(): { rawKey: string; keyPrefix: string; keyHash: string } {
  const randomPart = crypto.randomBytes(24).toString('hex');
  const rawKey = `pad_live_${randomPart}`;
  const keyPrefix = rawKey.slice(0, 17);
  const keyHash = hashApiKey(rawKey);
  return { rawKey, keyPrefix, keyHash };
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

export function parseScopes(raw: unknown): ApiKeyScope[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = raw.split(',').map((s) => s.trim());
    }
  }
  const allowed = new Set<string>(ALL_API_KEY_SCOPES);
  return Array.from(new Set(list.filter((s): s is ApiKeyScope => typeof s === 'string' && allowed.has(s))));
}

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

export function hasScope(principal: AuthPrincipal, required: ApiKeyScope): boolean {
  if (principal.authType === 'session') return true;
  if (!principal.scopes) return false;
  return principal.scopes.includes(required);
}

function canAccessRegion(principal: AuthPrincipal, regionId: string): boolean {
  if (principal.role === 'admin' || principal.role === 'anggota_dewan' || principal.role === 'tenaga_ahli') {
    return true;
  }
  return principal.regionIds.includes(regionId);
}

async function resolvePrincipal(req: Request): Promise<AuthPrincipal | null> {
  const headerKey = typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'].trim() : '';
  const bearer = extractBearerToken(req.headers.authorization) || '';
  const candidateApiKey = headerKey || (bearer.startsWith('pad_live_') ? bearer : '');

  if (candidateApiKey) {
    const keyHash = hashApiKey(candidateApiKey);
    const row = await dbGet<{
      id: string;
      name: string;
      role_binding: StaffRole;
      scopes: string;
      expires_at: string | null;
      active: number;
    }>(
      `SELECT id, name, role_binding, scopes, expires_at, active FROM api_keys WHERE key_hash = ?`,
      [keyHash]
    );
    if (!row || !row.active) return null;
    if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) return null;

    void dbRun('UPDATE api_keys SET last_used_at = ? WHERE id = ?', [new Date().toISOString(), row.id]);
    return {
      id: `apikey:${row.id}`,
      name: `Android Key: ${row.name}`,
      email: 'api-key@internal',
      role: row.role_binding,
      regionIds: [],
      active: true,
      authType: 'api_key',
      scopes: parseScopes(row.scopes),
      apiKeyId: row.id,
    };
  }

  if (bearer) {
    const tokenHash = hashSessionToken(bearer);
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
    if (!row || !row.active || new Date(row.expires_at).getTime() < Date.now()) return null;
    return {
      id: row.user_id,
      name: row.name,
      email: row.email,
      role: row.role,
      regionIds: parseRegionIds(row.region_ids),
      active: true,
      authType: 'session',
    };
  }

  return null;
}

export function buildOpenApiSpec(baseUrl: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Portal Anggota Dewan — Mobile & Admin REST API',
      version: '1.0.0',
      description:
        'REST API resmi untuk menghubungkan aplikasi Android (Kotlin/Retrofit, Flutter, atau PWA) dengan Portal Publik dan Dashboard Admin.',
    },
    servers: [{ url: `${baseUrl}/api/v1`, description: 'Server Portal Aktif' }],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description: 'Token sesi dari POST /auth/login (rekomendasi untuk login staf di aplikasi Android).',
        },
        ApiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
          description: 'Kunci API (pad_live_...) yang dibuat Admin di menu API Android.',
        },
      },
    },
    paths: {
      '/health': {
        get: { summary: 'Cek kesehatan server & engine database', responses: { '200': { description: 'OK' } } },
      },
      '/public/portfolio': {
        get: {
          summary: 'Data portofolio publik, wilayah, janji, jadwal reses, dan berita',
          parameters: [
            { name: 'scope', in: 'query', schema: { type: 'string', enum: ['Caleg', 'Nasional', 'Lokal'] } },
          ],
          responses: { '200': { description: 'Portfolio JSON' } },
        },
      },
      '/public/aspirations': {
        post: { summary: 'Kirim aspirasi warga baru dari aplikasi Android', responses: { '201': { description: 'Tiket dibuat' } } },
      },
      '/public/tickets/check': {
        post: { summary: 'Cek status tiket aspirasi', responses: { '200': { description: 'Status tiket' } } },
      },
      '/public/volunteers': {
        post: { summary: 'Pendaftaran relawan baru', responses: { '201': { description: 'Relawan tersimpan' } } },
      },
      '/auth/login': {
        post: {
          summary: 'Login staf internal Android (mengembalikan Bearer token)',
          responses: { '200': { description: 'Token & profil staf' } },
        },
      },
      '/auth/me': {
        get: {
          summary: 'Profil staf aktif',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          responses: { '200': { description: 'Profil staf' } },
        },
      },
      '/admin/summary': {
        get: {
          summary: 'Ringkasan KPI dashboard untuk beranda aplikasi Android',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          responses: { '200': { description: 'Statistik operasional' } },
        },
      },
      '/admin/aspirations': {
        get: {
          summary: 'Daftar aspirasi dengan filter status, wilayah, dan pencarian',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          responses: { '200': { description: 'Daftar aspirasi' } },
        },
      },
      '/admin/aspirations/{id}': {
        patch: {
          summary: 'Tindak lanjuti / ubah status aspirasi',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Diperbarui' } },
        },
      },
      '/admin/visits': {
        get: { summary: 'Daftar kunjungan & reses', security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }], responses: { '200': { description: 'OK' } } },
        post: { summary: 'Catat kunjungan lapangan / reses baru', security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }], responses: { '201': { description: 'Dibuat' } } },
      },
      '/admin/volunteers': {
        get: { summary: 'Daftar relawan', security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }], responses: { '200': { description: 'OK' } } },
      },
      '/admin/volunteers/{id}': {
        patch: {
          summary: 'Setujui / nonaktifkan relawan',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Diperbarui' } },
        },
      },
      '/admin/groups': {
        get: { summary: 'Daftar kelompok penerima bantuan', security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }], responses: { '200': { description: 'OK' } } },
        post: { summary: 'Tambah kelompok penerima (kontak WA wajib)', security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }], responses: { '201': { description: 'Dibuat' } } },
      },
      '/admin/groups/{id}/members': {
        get: { summary: 'Daftar anggota kelompok (NIK tersamar)', security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }], responses: { '200': { description: 'OK' } } },
        post: { summary: 'Tambah anggota kelompok (NIK 16 digit & HP/WA wajib)', security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }], responses: { '201': { description: 'Dibuat' } } },
      },
      '/admin/programs': {
        get: { summary: 'Daftar program bantuan', security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }], responses: { '200': { description: 'OK' } } },
      },
      '/admin/assistances': {
        get: { summary: 'Daftar penyaluran bantuan', security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }], responses: { '200': { description: 'OK' } } },
      },
      '/admin/contacts': {
        get: { summary: 'Bank Kontak terpadu (tanpa NIK, khusus Admin & Anggota Dewan)', security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }], responses: { '200': { description: 'OK' } } },
      },
      '/admin/posts': {
        get: { summary: 'Daftar berita & konten website', security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }], responses: { '200': { description: 'OK' } } },
        post: { summary: 'Terbitkan berita Caleg / Anggota Dewan', security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }], responses: { '201': { description: 'Dibuat' } } },
      },
      '/admin/news/scrape': {
        post: { summary: 'Scrape berita Nasional/Lokal dari tautan URL', security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }], responses: { '201': { description: 'Berita tersimpan' } } },
      },
      '/admin/regions': {
        get: { summary: 'Daftar wilayah dapil', security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }], responses: { '200': { description: 'OK' } } },
      },
      '/admin/audit-logs': {
        get: { summary: 'Riwayat aktivitas admin', security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }], responses: { '200': { description: 'OK' } } },
      },
    },
  };
}

interface RegisterAndroidApiOptions {
  requireSessionAdmin: (req: Request, res: Response, next: NextFunction) => void;
  rateLimit: (prefix: string, maxRequests: number, windowMs: number) => (req: Request, res: Response, next: NextFunction) => void;
  writeAudit: (
    user: { id: string; name: string },
    action: string,
    objectType: string,
    objectId: string,
    summary: string
  ) => Promise<void>;
}

export function registerAndroidApiRoutes(app: Express, opts: RegisterAndroidApiOptions) {
  const { requireSessionAdmin, rateLimit, writeAudit } = opts;

  // Explicit CORS allowlist for /api/v1 (never wildcard '*' on authenticated endpoints)
  const configuredOrigins = (process.env.ANDROID_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use('/api/v1', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && configuredOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-API-Key');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  const requireV1Auth = (requiredScope?: ApiKeyScope) => async (req: V1Request, res: Response, next: NextFunction) => {
    try {
      const principal = await resolvePrincipal(req);
      if (!principal) {
        res.status(401).json({ error: 'Token sesi atau X-API-Key tidak valid.' });
        return;
      }
      if (requiredScope && !hasScope(principal, requiredScope)) {
        res.status(403).json({ error: `API key tidak memiliki izin scope: ${requiredScope}.` });
        return;
      }
      req.principal = principal;
      next();
    } catch (err) {
      next(err);
    }
  };

  // =========================================================================
  // ADMIN PANEL: API KEY MANAGEMENT (Session Admin Only)
  // =========================================================================
  app.get('/api/admin/api-keys', requireSessionAdmin, async (_req, res) => {
    const rows = await dbAll<Record<string, unknown>>(
      `SELECT id, name, key_prefix, role_binding, scopes, last_used_at, expires_at, active, created_at
       FROM api_keys ORDER BY created_at DESC LIMIT 100`
    );
    res.json({
      keys: rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        keyPrefix: String(r.key_prefix),
        roleBinding: String(r.role_binding) as StaffRole,
        scopes: parseScopes(r.scopes),
        lastUsedAt: r.last_used_at ? String(r.last_used_at) : null,
        expiresAt: r.expires_at ? String(r.expires_at) : null,
        active: Boolean(r.active),
        createdAt: String(r.created_at),
      })),
    });
  });

  app.post('/api/admin/api-keys', requireSessionAdmin, async (req: Request & { user?: { id: string; name: string } }, res) => {
    const name = String(req.body?.name ?? '').trim();
    const roleBinding = String(req.body?.roleBinding ?? 'koordinator_wilayah') as StaffRole;
    const scopes = parseScopes(req.body?.scopes);
    const expiresDays = Number(req.body?.expiresDays ?? 90);

    if (name.length < 3 || name.length > 100) {
      res.status(400).json({ error: 'Nama API key minimal 3 karakter.' });
      return;
    }
    if (!VALID_V1_ROLES.includes(roleBinding)) {
      res.status(400).json({ error: 'Peran akses API key tidak valid.' });
      return;
    }
    if (scopes.length === 0) {
      res.status(400).json({ error: 'Pilih minimal satu izin (scope).' });
      return;
    }

    const { rawKey, keyPrefix, keyHash } = generateApiKeyPair();
    const id = createId('akey');
    const nowIso = new Date().toISOString();
    const expiresAt =
      Number.isFinite(expiresDays) && expiresDays > 0
        ? new Date(Date.now() + expiresDays * 86_400_000).toISOString()
        : null;

    await dbRun(
      `INSERT INTO api_keys (id, name, key_prefix, key_hash, role_binding, scopes, created_by_user_id, last_used_at, expires_at, active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, 1, ?)`,
      [id, name, keyPrefix, keyHash, roleBinding, JSON.stringify(scopes), req.user!.id, expiresAt, nowIso]
    );

    await writeAudit(req.user!, 'CREATE_API_KEY', 'api_key', id, `API key Android: ${name} (${roleBinding})`);
    res.status(201).json({
      apiKey: rawKey,
      record: {
        id,
        name,
        keyPrefix,
        roleBinding,
        scopes,
        lastUsedAt: null,
        expiresAt,
        active: true,
        createdAt: nowIso,
      },
    });
  });

  app.patch('/api/admin/api-keys/:id', requireSessionAdmin, async (req: Request & { user?: { id: string; name: string } }, res) => {
    const active = req.body?.active ? 1 : 0;
    await dbRun('UPDATE api_keys SET active = ? WHERE id = ?', [active, String(req.params.id)]);
    await writeAudit(req.user!, active ? 'ACTIVATE_API_KEY' : 'REVOKE_API_KEY', 'api_key', String(req.params.id), `Status aktif=${active}`);
    res.json({ ok: true });
  });

  app.delete('/api/admin/api-keys/:id', requireSessionAdmin, async (req: Request & { user?: { id: string; name: string } }, res) => {
    await dbRun('DELETE FROM api_keys WHERE id = ?', [String(req.params.id)]);
    await writeAudit(req.user!, 'DELETE_API_KEY', 'api_key', String(req.params.id), `Hapus API key ${req.params.id}`);
    res.json({ ok: true });
  });

  // =========================================================================
  // PUBLIC & DISCOVERY v1 ENDPOINTS
  // =========================================================================
  app.get('/api/v1/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'portal-anggota-dewan-api',
      version: '1.0.0',
      dbEngine: getDbEngine(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/v1/openapi.json', (req, res) => {
    const host = req.get('x-forwarded-host') || req.get('host') || 'localhost:3000';
    const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
    res.json(buildOpenApiSpec(`${proto}://${host}`));
  });

  app.get('/api/v1/public/portfolio', async (req, res) => {
    const scopeFilter = typeof req.query.scope === 'string' ? req.query.scope.trim() : '';
    const cfg = await dbGet<Record<string, unknown>>('SELECT * FROM site_config WHERE id = ?', ['main']);
    const [regionsRaw, promisesRaw, postsRaw, schedulesRaw] = await Promise.all([
      dbAll<Record<string, unknown>>('SELECT * FROM regions ORDER BY code ASC'),
      dbAll<Record<string, unknown>>('SELECT * FROM promises'),
      scopeFilter && ['Caleg', 'Nasional', 'Lokal'].includes(scopeFilter)
        ? dbAll<Record<string, unknown>>('SELECT * FROM posts WHERE published = 1 AND category_scope = ? ORDER BY published_at DESC LIMIT 30', [scopeFilter])
        : dbAll<Record<string, unknown>>('SELECT * FROM posts WHERE published = 1 ORDER BY published_at DESC LIMIT 30'),
      dbAll<Record<string, unknown>>('SELECT * FROM public_schedules ORDER BY date ASC LIMIT 20'),
    ]);

    res.json({
      version: '1.0.0',
      siteConfig: cfg
        ? {
            memberName: String(cfg.member_name),
            brandWordmark: String(cfg.brand_wordmark),
            councilLevel: String(cfg.council_level),
            commission: String(cfg.commission),
            constituencyName: String(cfg.constituency_name),
            termPeriod: String(cfg.term_period),
            shortBio: String(cfg.short_bio),
            officeAddress: String(cfg.office_address),
            email: String(cfg.email),
            phone: String(cfg.phone),
            whatsapp: String(cfg.whatsapp),
          }
        : null,
      regions: regionsRaw.map((r) => ({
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
      })),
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
        publishedAt: String(p.published_at),
        regionName: p.region_name ? String(p.region_name) : undefined,
        categoryScope: (String(p.category_scope || 'Caleg') as NewsScope),
        sourceUrl: p.source_url ? String(p.source_url) : undefined,
        sourceName: p.source_name ? String(p.source_name) : undefined,
        isScraped: Boolean(p.is_scraped),
      })),
      schedules: schedulesRaw.map((s) => ({
        id: String(s.id),
        title: String(s.title),
        date: String(s.date),
        timeRange: String(s.time_range),
        regionName: String(s.region_name),
        venue: String(s.venue),
        status: String(s.status),
      })),
    });
  });

  app.post('/api/v1/public/aspirations', rateLimit('v1-pub-asp', 15, 60_000), async (req, res) => {
    const reporterName = String(req.body?.reporterName ?? '').trim();
    const reporterContact = String(req.body?.reporterContact ?? '').trim();
    const regionId = String(req.body?.regionId ?? '').trim();
    const regionName = String(req.body?.regionName ?? regionId).trim();
    const category = String(req.body?.category ?? '').trim();
    const title = String(req.body?.title ?? '').trim();
    const description = String(req.body?.description ?? '').trim();

    if (reporterName.length < 2 || reporterContact.length < 5 || !VALID_CATEGORIES.includes(category) || title.length < 4 || description.length < 10) {
      res.status(400).json({ error: 'Lengkapi seluruh kolom aspirasi dengan benar.' });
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
      [lookupKey, ticketNumber, category, regionName, title, 'Aspirasi masuk melalui aplikasi Android / API v1.', now]
    );
    await dbRun(
      `INSERT INTO aspiration_logs (id, aspiration_id, ticket_number, old_status, new_status, note, actor_uid, actor_name, created_at)
       VALUES (?, ?, ?, 'Baru', 'Masuk', 'Usulan warga masuk melalui API v1.', NULL, 'Warga (Mobile)', ?)`,
      [createId('alog'), id, ticketNumber, now]
    );
    res.status(201).json({ id, ticketNumber, verifyCode });
  });

  app.post('/api/v1/public/tickets/check', rateLimit('v1-pub-ticket', 30, 60_000), async (req, res) => {
    const ticketNumber = String(req.body?.ticketNumber ?? '');
    const verifyCode = String(req.body?.verifyCode ?? '');
    if (!ticketNumber.trim() || !verifyCode.trim()) {
      res.status(400).json({ error: 'Nomor tiket dan kode verifikasi wajib diisi.' });
      return;
    }
    const row = await dbGet<Record<string, unknown>>(
      `SELECT ticket_number, category, region_name, title, status, last_note, updated_at FROM ticket_lookups WHERE lookup_key = ?`,
      [buildTicketLookupKey(ticketNumber, verifyCode)]
    );
    res.json({
      result: row
        ? {
            ticketNumber: String(row.ticket_number),
            category: String(row.category),
            regionName: String(row.region_name),
            title: String(row.title),
            status: String(row.status),
            lastNote: String(row.last_note),
            updatedAt: String(row.updated_at),
          }
        : null,
    });
  });

  app.post('/api/v1/public/volunteers', rateLimit('v1-pub-vol', 15, 60_000), async (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    const contact = String(req.body?.contact ?? '').trim();
    const regionId = String(req.body?.regionId ?? '').trim();
    const regionName = String(req.body?.regionName ?? regionId).trim();
    const roleTitle = String(req.body?.roleTitle ?? '').trim();
    const skills = String(req.body?.skills ?? '').trim();
    if (name.length < 2 || contact.length < 5 || !regionId || roleTitle.length < 2 || skills.length < 2) {
      res.status(400).json({ error: 'Lengkapi seluruh data pendaftaran relawan.' });
      return;
    }
    const id = createId('vol');
    await dbRun(
      `INSERT INTO volunteers (id, name, contact, region_id, region_name, role_title, skills, status, approved_at, consent_contact, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Menunggu', '', 1, ?)`,
      [id, name, contact, regionId, regionName, roleTitle, skills, new Date().toISOString()]
    );
    res.status(201).json({ id });
  });

  // =========================================================================
  // AUTH v1 FOR ANDROID STAFF LOGIN
  // =========================================================================
  app.post('/api/v1/auth/login', rateLimit('v1-login', 20, 60_000), async (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    if (!email || !password) {
      res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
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
    }>('SELECT id, name, email, password_hash, role, region_ids, active FROM users WHERE email = ?', [email]);

    if (!row || !row.active || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Email atau kata sandi tidak sesuai.' });
      return;
    }
    const now = new Date().toISOString();
    const { rawToken, tokenHash, expiresAt } = createSessionToken();
    await dbRun(
      'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
      [tokenHash, row.id, expiresAt, now]
    );
    res.json({
      token: rawToken,
      tokenType: 'Bearer',
      expiresAt,
      user: {
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        regionIds: parseRegionIds(row.region_ids),
      },
    });
  });

  app.get('/api/v1/auth/me', requireV1Auth(), (req: V1Request, res) => {
    res.json({ user: req.principal });
  });

  app.post('/api/v1/auth/logout', async (req, res) => {
    const rawToken = extractBearerToken(req.headers.authorization);
    if (rawToken && !rawToken.startsWith('pad_live_')) {
      await dbRun('DELETE FROM sessions WHERE token_hash = ?', [hashSessionToken(rawToken)]);
    }
    res.json({ ok: true });
  });

  // =========================================================================
  // ADMIN v1 OPERATIONAL ENDPOINTS (Bearer Session OR X-API-Key)
  // =========================================================================
  app.get('/api/v1/admin/summary', requireV1Auth('read:dashboard'), async (_req, res) => {
    const [asp, vis, vol, grp, mem, posts] = await Promise.all([
      dbGet<{ cnt: number }>('SELECT COUNT(*) as cnt FROM aspirations'),
      dbGet<{ cnt: number }>('SELECT COUNT(*) as cnt FROM visits'),
      dbGet<{ cnt: number }>('SELECT COUNT(*) as cnt FROM volunteers'),
      dbGet<{ cnt: number }>('SELECT COUNT(*) as cnt FROM `groups`'),
      dbGet<{ cnt: number }>('SELECT COUNT(*) as cnt FROM group_members'),
      dbGet<{ cnt: number }>('SELECT COUNT(*) as cnt FROM posts WHERE published = 1'),
    ]);
    res.json({
      totalAspirations: Number(asp?.cnt ?? 0),
      totalVisits: Number(vis?.cnt ?? 0),
      totalVolunteers: Number(vol?.cnt ?? 0),
      totalGroups: Number(grp?.cnt ?? 0),
      totalGroupMembers: Number(mem?.cnt ?? 0),
      totalPublishedPosts: Number(posts?.cnt ?? 0),
      generatedAt: new Date().toISOString(),
    });
  });

  app.get('/api/v1/admin/regions', requireV1Auth('read:dashboard'), async (_req, res) => {
    const rows = await dbAll<Record<string, unknown>>('SELECT * FROM regions ORDER BY code ASC');
    res.json({ regions: rows });
  });

  app.get('/api/v1/admin/aspirations', requireV1Auth('read:dashboard'), async (req: V1Request, res) => {
    const p = req.principal!;
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const regionFilter = typeof req.query.regionId === 'string' ? req.query.regionId.trim() : '';
    const rows = await dbAll<Record<string, unknown>>('SELECT * FROM aspirations ORDER BY created_at DESC LIMIT 200');
    const filtered = rows
      .filter((a) => canAccessRegion(p, String(a.region_id)))
      .filter((a) => !statusFilter || String(a.status) === statusFilter)
      .filter((a) => !regionFilter || String(a.region_id) === regionFilter)
      .map((a) => ({
        id: String(a.id),
        ticketNumber: String(a.ticket_number),
        reporterName: String(a.reporter_name),
        reporterContact: String(a.reporter_contact),
        regionId: String(a.region_id),
        regionName: String(a.region_name),
        category: String(a.category),
        title: String(a.title),
        description: String(a.description),
        status: String(a.status),
        priority: String(a.priority),
        estimatedBudget: Number(a.estimated_budget ?? 0),
        assigneeName: String(a.assignee_name ?? ''),
        updatedAt: String(a.updated_at ?? ''),
      }));
    res.json({ aspirations: filtered });
  });

  app.patch('/api/v1/admin/aspirations/:id', requireV1Auth('write:aspirations'), async (req: V1Request, res) => {
    const p = req.principal!;
    if (!['admin', 'tenaga_ahli', 'koordinator_wilayah'].includes(p.role)) {
      res.status(403).json({ error: 'Tidak memiliki izin memperbarui aspirasi.' });
      return;
    }
    const row = await dbGet<Record<string, unknown>>('SELECT * FROM aspirations WHERE id = ?', [String(req.params.id)]);
    if (!row) {
      res.status(404).json({ error: 'Aspirasi tidak ditemukan.' });
      return;
    }
    if (!canAccessRegion(p, String(row.region_id))) {
      res.status(403).json({ error: 'Aspirasi di luar wilayah tugas.' });
      return;
    }
    const newStatus = String(req.body?.newStatus ?? row.status);
    const priority = String(req.body?.priority ?? row.priority);
    const note = String(req.body?.note ?? `Status diperbarui menjadi ${newStatus}.`).trim();
    if (!VALID_STATUSES.includes(newStatus) || !VALID_PRIORITIES.includes(priority)) {
      res.status(400).json({ error: 'Status atau prioritas tidak valid.' });
      return;
    }
    if (p.role !== 'admin' && newStatus !== String(row.status) && !getAllowedNextStatuses(row.status as never).includes(newStatus as never)) {
      res.status(400).json({ error: `Transisi status ke ${newStatus} tidak diizinkan.` });
      return;
    }
    const now = new Date().toISOString();
    await dbRun('UPDATE aspirations SET status = ?, priority = ?, updated_at = ? WHERE id = ?', [newStatus, priority, now, String(row.id)]);
    await dbRun(
      'UPDATE ticket_lookups SET status = ?, last_note = ?, updated_at = ? WHERE lookup_key = ?',
      [newStatus, note.slice(0, 500), now, buildTicketLookupKey(String(row.ticket_number), String(row.verify_code))]
    );
    await dbRun(
      `INSERT INTO aspiration_logs (id, aspiration_id, ticket_number, old_status, new_status, note, actor_uid, actor_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [createId('alog'), String(row.id), String(row.ticket_number), String(row.status), newStatus, note.slice(0, 600), p.id, p.name, now]
    );
    await writeAudit(p, 'V1_UPDATE_STATUS', 'aspiration', String(row.id), `${String(row.ticket_number)} → ${newStatus}`);
    res.json({ ok: true });
  });

  app.get('/api/v1/admin/visits', requireV1Auth('read:dashboard'), async (_req, res) => {
    const rows = await dbAll<Record<string, unknown>>('SELECT * FROM visits ORDER BY date DESC LIMIT 200');
    res.json({ visits: rows });
  });

  app.post('/api/v1/admin/visits', requireV1Auth('write:visits'), async (req: V1Request, res) => {
    const p = req.principal!;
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
    const id = createId('vis');
    await dbRun(
      `INSERT INTO visits (id, region_id, region_name, date, kind, location, report, attendees_count, created_by_uid, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, regionId, regionName, date, kind, location, report, attendeesCount, p.id, new Date().toISOString()]
    );
    await writeAudit(p, 'V1_CREATE_VISIT', 'visit', id, `Kunjungan ${kind} di ${location}`);
    res.status(201).json({ id });
  });

  app.get('/api/v1/admin/volunteers', requireV1Auth('read:dashboard'), async (req: V1Request, res) => {
    if (req.principal!.role === 'relawan_lapangan') {
      res.status(403).json({ error: 'Akses daftar relawan dibatasi.' });
      return;
    }
    const rows = await dbAll<Record<string, unknown>>('SELECT * FROM volunteers ORDER BY created_at DESC LIMIT 200');
    res.json({ volunteers: rows });
  });

  app.patch('/api/v1/admin/volunteers/:id', requireV1Auth('write:volunteers'), async (req: V1Request, res) => {
    const p = req.principal!;
    if (p.role !== 'admin' && p.role !== 'koordinator_wilayah') {
      res.status(403).json({ error: 'Tidak memiliki izin memperbarui relawan.' });
      return;
    }
    const status = String(req.body?.status ?? '');
    if (!['Menunggu', 'Disetujui', 'Nonaktif'].includes(status)) {
      res.status(400).json({ error: 'Status relawan tidak valid.' });
      return;
    }
    const approvedAt = status === 'Disetujui' ? new Date().toISOString().slice(0, 10) : '';
    await dbRun('UPDATE volunteers SET status = ?, approved_at = ? WHERE id = ?', [status, approvedAt, String(req.params.id)]);
    await writeAudit(p, 'V1_UPDATE_VOLUNTEER', 'volunteer', String(req.params.id), `Status → ${status}`);
    res.json({ ok: true });
  });

  app.get('/api/v1/admin/groups', requireV1Auth('read:dashboard'), async (req: V1Request, res) => {
    if (!['admin', 'anggota_dewan', 'tenaga_ahli'].includes(req.principal!.role)) {
      res.status(403).json({ error: 'Akses kelompok dibatasi.' });
      return;
    }
    const rows = await dbAll<Record<string, unknown>>('SELECT * FROM `groups` ORDER BY created_at DESC LIMIT 200');
    res.json({ groups: rows });
  });

  app.post('/api/v1/admin/groups', requireV1Auth('write:bantuan'), async (req: V1Request, res) => {
    const p = req.principal!;
    if (!canEditAssistance(p.role)) {
      res.status(403).json({ error: 'Hanya Admin atau Tenaga Ahli.' });
      return;
    }
    const name = String(req.body?.name ?? '').trim();
    const kind = String(req.body?.kind ?? 'Kelompok Tani').trim();
    const leaderName = String(req.body?.leaderName ?? '').trim();
    const regionId = String(req.body?.regionId ?? '').trim();
    const regionName = String(req.body?.regionName ?? regionId).trim();
    const legalityNumber = String(req.body?.legalityNumber ?? '').trim();
    const contactPhone = String(req.body?.contactPhone ?? '').trim();
    const contactAddress = String(req.body?.contactAddress ?? '').trim();
    if (!name || !leaderName || !legalityNumber || !regionId || !normalizeIndonesianPhone(contactPhone)) {
      res.status(400).json({ error: 'Data kelompok dan No. HP/WA ketua wajib valid.' });
      return;
    }
    const id = createId('grp');
    await dbRun(
      `INSERT INTO \`groups\` (id, name, kind, leader_name, region_id, region_name, legality_number, contact_phone, contact_address, consent_contact, member_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?)`,
      [id, name, kind, leaderName, regionId, regionName, legalityNumber, contactPhone, contactAddress, new Date().toISOString()]
    );
    await writeAudit(p, 'V1_CREATE_GROUP', 'group', id, `Kelompok: ${name}`);
    res.status(201).json({ id });
  });

  app.get('/api/v1/admin/groups/:id/members', requireV1Auth('read:dashboard'), async (req: V1Request, res) => {
    if (!['admin', 'anggota_dewan', 'tenaga_ahli'].includes(req.principal!.role)) {
      res.status(403).json({ error: 'Akses anggota dibatasi.' });
      return;
    }
    const rows = await dbAll<Record<string, unknown>>(
      'SELECT id, name, nik_masked, role_in_group, contact_phone, consent_contact, created_at FROM group_members WHERE group_id = ? ORDER BY created_at DESC',
      [String(req.params.id)]
    );
    res.json({ members: rows });
  });

  app.post('/api/v1/admin/groups/:id/members', requireV1Auth('write:bantuan'), async (req: V1Request, res) => {
    const p = req.principal!;
    if (!canEditAssistance(p.role)) {
      res.status(403).json({ error: 'Hanya Admin atau Tenaga Ahli.' });
      return;
    }
    const name = String(req.body?.name ?? '').trim();
    const rawNik = String(req.body?.rawNik ?? '').trim();
    const contactPhone = String(req.body?.contactPhone ?? '').trim();
    const roleInGroup = String(req.body?.roleInGroup ?? 'Anggota').trim();
    if (name.length < 2 || !isValidIndonesianNik(rawNik) || !normalizeIndonesianPhone(contactPhone)) {
      res.status(400).json({ error: 'Nama, NIK 16 digit, dan No. HP/WA valid wajib diisi.' });
      return;
    }
    const id = createId('mem');
    await dbRun(
      `INSERT INTO group_members (id, group_id, name, nik_masked, nik_ciphertext, role_in_group, contact_phone, consent_contact, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
      [id, String(req.params.id), name, maskNik(rawNik), encryptNik(rawNik), roleInGroup, contactPhone, new Date().toISOString()]
    );
    await writeAudit(p, 'V1_CREATE_MEMBER', 'group_member', id, `Anggota grup ${req.params.id}`);
    res.status(201).json({ id });
  });

  app.get('/api/v1/admin/programs', requireV1Auth('read:dashboard'), async (_req, res) => {
    const rows = await dbAll<Record<string, unknown>>('SELECT * FROM programs ORDER BY year DESC LIMIT 100');
    res.json({ programs: rows });
  });

  app.get('/api/v1/admin/assistances', requireV1Auth('read:dashboard'), async (req: V1Request, res) => {
    if (!['admin', 'anggota_dewan', 'tenaga_ahli'].includes(req.principal!.role)) {
      res.status(403).json({ error: 'Akses bantuan dibatasi.' });
      return;
    }
    const rows = await dbAll<Record<string, unknown>>('SELECT * FROM assistances ORDER BY created_at DESC LIMIT 200');
    res.json({ assistances: rows });
  });

  app.get('/api/v1/admin/contacts', requireV1Auth('read:contacts'), async (req: V1Request, res) => {
    if (!['admin', 'anggota_dewan'].includes(req.principal!.role)) {
      res.status(403).json({ error: 'Bank Kontak hanya untuk Admin dan Anggota Dewan.' });
      return;
    }
    const [vols, groups, members, asps] = await Promise.all([
      dbAll<Record<string, unknown>>('SELECT id, name, contact, region_id, region_name, role_title, status, consent_contact, created_at FROM volunteers ORDER BY created_at DESC LIMIT 300'),
      dbAll<Record<string, unknown>>('SELECT id, name, kind, leader_name, region_id, region_name, contact_phone, contact_address, consent_contact, created_at FROM `groups` ORDER BY created_at DESC LIMIT 300'),
      dbAll<Record<string, unknown>>(
        `SELECT m.id, m.name, m.role_in_group, m.contact_phone, m.consent_contact, m.created_at,
                g.name as group_name, g.region_id, g.region_name
         FROM group_members m INNER JOIN \`groups\` g ON g.id = m.group_id ORDER BY m.created_at DESC LIMIT 500`
      ),
      dbAll<Record<string, unknown>>('SELECT id, reporter_name, reporter_contact, region_id, region_name, category, ticket_number, created_at FROM aspirations ORDER BY created_at DESC LIMIT 300'),
    ]);
    const contacts = [
      ...vols.map((v) => ({ id: `vol:${v.id}`, name: v.name, phone: v.contact, source: 'Relawan', regionName: v.region_name, roleOrGroup: v.role_title, consentContact: Boolean(v.consent_contact) })),
      ...groups.map((g) => ({ id: `grp:${g.id}`, name: `${g.leader_name} (${g.name})`, phone: g.contact_phone, source: 'Kelompok Bantuan', regionName: g.region_name, roleOrGroup: g.kind, address: g.contact_address, consentContact: Boolean(g.consent_contact) })),
      ...members.map((m) => ({ id: `mem:${m.id}`, name: m.name, phone: m.contact_phone, source: 'Masyarakat/Anggota', regionName: m.region_name, roleOrGroup: `${m.role_in_group} · ${m.group_name}`, consentContact: Boolean(m.consent_contact) })),
      ...asps.map((a) => ({ id: `asp:${a.id}`, name: a.reporter_name, phone: a.reporter_contact, source: 'Aspirasi', regionName: a.region_name, roleOrGroup: `${a.ticket_number} · ${a.category}`, consentContact: true })),
    ];
    res.json({ contacts });
  });

  app.get('/api/v1/admin/posts', requireV1Auth('read:dashboard'), async (_req, res) => {
    const rows = await dbAll<Record<string, unknown>>('SELECT * FROM posts ORDER BY published_at DESC LIMIT 100');
    res.json({ posts: rows });
  });

  app.post('/api/v1/admin/posts', requireV1Auth('write:news'), async (req: V1Request, res) => {
    if (req.principal!.role !== 'admin') {
      res.status(403).json({ error: 'Hanya Admin yang dapat menerbitkan konten.' });
      return;
    }
    const title = String(req.body?.title ?? '').trim();
    const excerpt = String(req.body?.excerpt ?? '').trim();
    const body = String(req.body?.body ?? '').trim();
    const regionName = String(req.body?.regionName ?? '').trim();
    const scope: NewsScope = req.body?.categoryScope === 'Nasional' || req.body?.categoryScope === 'Lokal' ? req.body.categoryScope : 'Caleg';
    if (title.length < 4 || excerpt.length < 10 || body.length < 10) {
      res.status(400).json({ error: 'Judul, ringkasan, dan isi minimal 10 karakter.' });
      return;
    }
    const id = createId('post');
    await dbRun(
      `INSERT INTO posts (id, title, slug, excerpt, body, kind, published, published_at, region_name, category_scope, is_scraped)
       VALUES (?, ?, ?, ?, ?, 'Berita', 1, ?, ?, ?, 0)`,
      [id, title, buildSlug(title), excerpt, body, new Date().toISOString().slice(0, 10), regionName, scope]
    );
    await writeAudit(req.principal!, 'V1_CREATE_POST', 'post', id, `Berita (${scope}): ${title}`);
    res.status(201).json({ id });
  });

  app.post('/api/v1/admin/news/scrape', requireV1Auth('write:news'), rateLimit('v1-scrape', 15, 60_000), async (req: V1Request, res) => {
    if (req.principal!.role !== 'admin') {
      res.status(403).json({ error: 'Hanya Admin yang dapat menjalankan scraper berita.' });
      return;
    }
    const rawUrl = String(req.body?.url ?? '').trim();
    const scope: NewsScope = req.body?.scope === 'Lokal' ? 'Lokal' : 'Nasional';
    const regionName = String(req.body?.regionName ?? '').trim() || scope;
    try {
      const meta = await scrapeArticleMetadata(rawUrl);
      const id = createId('news');
      const nowIso = new Date().toISOString();
      await dbRun(
        `INSERT INTO posts (id, title, slug, excerpt, body, kind, image_url, published, published_at, region_name, category_scope, source_url, source_name, is_scraped, last_scraped_at)
         VALUES (?, ?, ?, ?, ?, 'Berita', ?, 1, ?, ?, ?, ?, ?, 1, ?)`,
        [id, meta.title, buildSlug(meta.title), meta.excerpt, meta.body, meta.imageUrl, meta.publishedAt, regionName, scope, meta.sourceUrl, meta.sourceName, nowIso]
      );
      await writeAudit(req.principal!, 'V1_SCRAPE_NEWS', 'post', id, `${scope}: ${meta.sourceName}`);
      res.status(201).json({ id, post: meta });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal mengambil tautan berita.' });
    }
  });

  app.get('/api/v1/admin/audit-logs', requireV1Auth('read:dashboard'), async (req: V1Request, res) => {
    if (!['admin', 'anggota_dewan'].includes(req.principal!.role)) {
      res.status(403).json({ error: 'Akses log aktivitas dibatasi.' });
      return;
    }
    const rows = await dbAll<Record<string, unknown>>('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100');
    res.json({ auditLogs: rows });
  });
}
