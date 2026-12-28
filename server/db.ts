import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import mysql, { type Pool, type RowDataPacket } from 'mysql2/promise';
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
} from '../src/data/seedData.ts';
import { buildTicketLookupKey } from '../src/utils/domain.ts';

export type DbEngine = 'mysql' | 'sqlite';
export type SqlParam = string | number | null;

let engine: DbEngine = 'sqlite';
let mysqlPool: Pool | null = null;
let sqliteDb: DatabaseSync | null = null;

export function getDbEngine(): DbEngine {
  return engine;
}

const SQLITE_SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  region_ids TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS site_config (
  id TEXT PRIMARY KEY,
  member_name TEXT NOT NULL,
  brand_wordmark TEXT NOT NULL,
  council_level TEXT NOT NULL,
  faction_or_party TEXT NOT NULL,
  commission TEXT NOT NULL,
  constituency_name TEXT NOT NULL,
  term_period TEXT NOT NULL,
  short_bio TEXT NOT NULL,
  full_bio TEXT NOT NULL,
  office_address TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  whatsapp TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS regions (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  parent_id TEXT,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  aspiration_count INTEGER NOT NULL DEFAULT 0,
  realized_count INTEGER NOT NULL DEFAULT 0,
  program_count INTEGER NOT NULL DEFAULT 0,
  visit_count INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS promises (
  id TEXT PRIMARY KEY,
  sector TEXT NOT NULL,
  title TEXT NOT NULL,
  target TEXT NOT NULL,
  realization TEXT NOT NULL,
  progress_percent INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS public_schedules (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  time_range TEXT NOT NULL,
  region_id TEXT,
  region_name TEXT NOT NULL,
  venue TEXT NOT NULL,
  status TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  slug TEXT NOT NULL,
  excerpt TEXT NOT NULL,
  body TEXT NOT NULL,
  kind TEXT NOT NULL,
  image_url TEXT,
  published INTEGER NOT NULL DEFAULT 1,
  published_at TEXT NOT NULL,
  region_name TEXT,
  category_scope TEXT NOT NULL DEFAULT 'Caleg',
  source_url TEXT,
  source_name TEXT,
  is_scraped INTEGER NOT NULL DEFAULT 0,
  last_scraped_at TEXT
);
CREATE TABLE IF NOT EXISTS visits (
  id TEXT PRIMARY KEY,
  region_id TEXT NOT NULL,
  region_name TEXT NOT NULL,
  date TEXT NOT NULL,
  kind TEXT NOT NULL,
  location TEXT NOT NULL,
  report TEXT NOT NULL,
  attendees_count INTEGER NOT NULL DEFAULT 0,
  created_by_uid TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS aspirations (
  id TEXT PRIMARY KEY,
  ticket_number TEXT NOT NULL UNIQUE,
  verify_code TEXT NOT NULL,
  reporter_name TEXT NOT NULL,
  reporter_contact TEXT NOT NULL,
  region_id TEXT NOT NULL,
  region_name TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL,
  priority TEXT NOT NULL,
  estimated_budget INTEGER NOT NULL DEFAULT 0,
  assignee_name TEXT NOT NULL,
  source TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS aspiration_logs (
  id TEXT PRIMARY KEY,
  aspiration_id TEXT NOT NULL,
  ticket_number TEXT NOT NULL,
  old_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  note TEXT NOT NULL,
  actor_uid TEXT,
  actor_name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ticket_lookups (
  lookup_key TEXT PRIMARY KEY,
  ticket_number TEXT NOT NULL,
  category TEXT NOT NULL,
  region_name TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  last_note TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS volunteers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  contact TEXT NOT NULL,
  region_id TEXT NOT NULL,
  region_name TEXT NOT NULL,
  role_title TEXT NOT NULL,
  skills TEXT NOT NULL,
  status TEXT NOT NULL,
  approved_at TEXT,
  consent_contact INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS \`groups\` (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  leader_name TEXT NOT NULL,
  region_id TEXT NOT NULL,
  region_name TEXT NOT NULL,
  legality_number TEXT NOT NULL,
  contact_phone TEXT NOT NULL DEFAULT '',
  contact_address TEXT NOT NULL DEFAULT '',
  consent_contact INTEGER NOT NULL DEFAULT 1,
  member_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS group_members (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  name TEXT NOT NULL,
  nik_masked TEXT NOT NULL,
  nik_ciphertext TEXT NOT NULL,
  role_in_group TEXT NOT NULL,
  contact_phone TEXT NOT NULL DEFAULT '',
  consent_contact INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS programs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  budget_source TEXT NOT NULL,
  year INTEGER NOT NULL,
  agency TEXT NOT NULL,
  allocated_budget INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS assistances (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  group_name TEXT NOT NULL,
  program_id TEXT NOT NULL,
  program_name TEXT NOT NULL,
  aspiration_id TEXT,
  region_id TEXT NOT NULL,
  value_amount INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  handover_date TEXT NOT NULL,
  evidence_key TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  action TEXT NOT NULL,
  object_type TEXT NOT NULL,
  object_id TEXT,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  role_binding TEXT NOT NULL DEFAULT 'koordinator_wilayah',
  scopes TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL,
  last_used_at TEXT,
  expires_at TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
`;

export async function initDatabase(): Promise<DbEngine> {
  const host = process.env.MYSQL_HOST?.trim();
  const user = process.env.MYSQL_USER?.trim();
  const database = process.env.MYSQL_DATABASE?.trim();

  if (host && user && database) {
    mysqlPool = mysql.createPool({
      host,
      port: Number(process.env.MYSQL_PORT || 3306),
      user,
      password: process.env.MYSQL_PASSWORD || '',
      database,
      waitForConnections: true,
      connectionLimit: 10,
      namedPlaceholders: false,
    });
    const schemaPath = path.resolve(process.cwd(), 'database', 'mysql_schema.sql');
    const rawSql = fs.readFileSync(schemaPath, 'utf8');
    const statements = rawSql
      .split(';')
      .map((s) => s.replace(/--.*$/gm, '').trim())
      .filter(Boolean);
    for (const stmt of statements) {
      await mysqlPool.query(stmt);
    }
    engine = 'mysql';
  } else {
    const dataDir = path.resolve(process.cwd(), 'data');
    fs.mkdirSync(dataDir, { recursive: true });
    const dbPath = path.join(dataDir, 'app.sqlite');
    sqliteDb = new DatabaseSync(dbPath);
    sqliteDb.exec('PRAGMA journal_mode = WAL;');
    sqliteDb.exec(SQLITE_SCHEMA);
    engine = 'sqlite';
  }

  await ensureSchemaColumns();
  await ensurePublicPortfolioSeeded();
  return engine;
}

async function safeAddColumn(table: string, columnDef: string): Promise<void> {
  try {
    await dbRun(`ALTER TABLE ${table} ADD COLUMN ${columnDef}`);
  } catch {
    // Column already exists — safe to ignore
  }
}

async function ensureSchemaColumns(): Promise<void> {
  await safeAddColumn('posts', "category_scope VARCHAR(24) NOT NULL DEFAULT 'Caleg'");
  await safeAddColumn('posts', 'source_url VARCHAR(500) NULL');
  await safeAddColumn('posts', 'source_name VARCHAR(120) NULL');
  await safeAddColumn('posts', 'is_scraped INTEGER NOT NULL DEFAULT 0');
  await safeAddColumn('posts', 'last_scraped_at VARCHAR(40) NULL');

  await safeAddColumn('volunteers', 'consent_contact INTEGER NOT NULL DEFAULT 1');

  await safeAddColumn('`groups`', "contact_phone VARCHAR(60) NOT NULL DEFAULT ''");
  await safeAddColumn('`groups`', "contact_address VARCHAR(255) NOT NULL DEFAULT ''");
  await safeAddColumn('`groups`', 'consent_contact INTEGER NOT NULL DEFAULT 1');

  await safeAddColumn('group_members', "contact_phone VARCHAR(60) NOT NULL DEFAULT ''");
  await safeAddColumn('group_members', 'consent_contact INTEGER NOT NULL DEFAULT 1');

  // Backfill contact phones on existing seeded groups if empty
  await dbRun(
    `UPDATE \`groups\` SET contact_phone = ?, contact_address = ? WHERE id = ? AND (contact_phone IS NULL OR contact_phone = '')`,
    ['0812-8800-4102', 'Desa Sukatani RT 02/03, Kec. Cilamaya Wetan', 'grp-tirtamakmur']
  );
  await dbRun(
    `UPDATE \`groups\` SET contact_phone = ?, contact_address = ? WHERE id = ? AND (contact_phone IS NULL OR contact_phone = '')`,
    ['0813-7750-2291', 'Desa Nagrog RT 01/04, Kec. Wanayasa', 'grp-koperasimandiri']
  );
}

export async function dbAll<T = Record<string, unknown>>(
  sql: string,
  params: SqlParam[] = []
): Promise<T[]> {
  if (engine === 'mysql' && mysqlPool) {
    const [rows] = await mysqlPool.execute<RowDataPacket[]>(sql, params);
    return rows as unknown as T[];
  }
  if (!sqliteDb) throw new Error('Database belum diinisialisasi.');
  return sqliteDb.prepare(sql).all(...params) as unknown as T[];
}

export async function dbGet<T = Record<string, unknown>>(
  sql: string,
  params: SqlParam[] = []
): Promise<T | null> {
  const rows = await dbAll<T>(sql, params);
  return rows[0] ?? null;
}

export async function dbRun(sql: string, params: SqlParam[] = []): Promise<void> {
  if (engine === 'mysql' && mysqlPool) {
    await mysqlPool.execute(sql, params);
    return;
  }
  if (!sqliteDb) throw new Error('Database belum diinisialisasi.');
  sqliteDb.prepare(sql).run(...params);
}

async function upsertIgnore(sqlMysql: string, sqlSqlite: string, params: SqlParam[]) {
  if (engine === 'mysql') {
    await dbRun(sqlMysql, params);
  } else {
    await dbRun(sqlSqlite, params);
  }
}

export async function ensurePublicPortfolioSeeded(): Promise<void> {
  const ts = new Date().toISOString();

  const cfg = await dbGet('SELECT id FROM site_config WHERE id = ?', ['main']);
  if (!cfg) {
    await dbRun(
      `INSERT INTO site_config (id, member_name, brand_wordmark, council_level, faction_or_party, commission, constituency_name, term_period, short_bio, full_bio, office_address, email, phone, whatsapp, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'main',
        DEFAULT_SITE_CONFIG.memberName,
        DEFAULT_SITE_CONFIG.brandWordmark,
        DEFAULT_SITE_CONFIG.councilLevel,
        DEFAULT_SITE_CONFIG.factionOrParty,
        DEFAULT_SITE_CONFIG.commission,
        DEFAULT_SITE_CONFIG.constituencyName,
        DEFAULT_SITE_CONFIG.termPeriod,
        DEFAULT_SITE_CONFIG.shortBio,
        DEFAULT_SITE_CONFIG.fullBio,
        DEFAULT_SITE_CONFIG.officeAddress,
        DEFAULT_SITE_CONFIG.email,
        DEFAULT_SITE_CONFIG.phone,
        DEFAULT_SITE_CONFIG.whatsapp,
        ts,
      ]
    );
  }

  const regCount = await dbGet<{ cnt: number }>('SELECT COUNT(*) as cnt FROM regions');
  if (!regCount || Number(regCount.cnt) === 0) {
    for (const r of DEFAULT_REGIONS) {
      await upsertIgnore(
        `INSERT IGNORE INTO regions (id, code, name, kind, parent_id, lat, lng, aspiration_count, realized_count, program_count, visit_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        `INSERT OR IGNORE INTO regions (id, code, name, kind, parent_id, lat, lng, aspiration_count, realized_count, program_count, visit_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          r.id,
          r.code,
          r.name,
          r.kind,
          r.parentId ?? null,
          r.lat,
          r.lng,
          r.aspirationCount,
          r.realizedCount,
          r.programCount,
          r.visitCount,
        ]
      );
    }
  }

  const prmCount = await dbGet<{ cnt: number }>('SELECT COUNT(*) as cnt FROM promises');
  if (!prmCount || Number(prmCount.cnt) === 0) {
    for (const p of DEFAULT_PROMISES) {
      await upsertIgnore(
        `INSERT IGNORE INTO promises (id, sector, title, target, realization, progress_percent, status) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        `INSERT OR IGNORE INTO promises (id, sector, title, target, realization, progress_percent, status) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [p.id, p.sector, p.title, p.target, p.realization ?? '', p.progressPercent, p.status]
      );
    }
  }

  const schCount = await dbGet<{ cnt: number }>('SELECT COUNT(*) as cnt FROM public_schedules');
  if (!schCount || Number(schCount.cnt) === 0) {
    for (const s of DEFAULT_SCHEDULES) {
      await upsertIgnore(
        `INSERT IGNORE INTO public_schedules (id, title, date, time_range, region_id, region_name, venue, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        `INSERT OR IGNORE INTO public_schedules (id, title, date, time_range, region_id, region_name, venue, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [s.id, s.title, s.date, s.timeRange, s.regionId ?? null, s.regionName, s.venue, s.status]
      );
    }
  }

  const postCount = await dbGet<{ cnt: number }>('SELECT COUNT(*) as cnt FROM posts');
  if (!postCount || Number(postCount.cnt) === 0) {
    for (const post of DEFAULT_POSTS) {
      await upsertIgnore(
        `INSERT IGNORE INTO posts (id, title, slug, excerpt, body, kind, image_url, published, published_at, region_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        `INSERT OR IGNORE INTO posts (id, title, slug, excerpt, body, kind, image_url, published, published_at, region_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          post.id,
          post.title,
          post.slug,
          post.excerpt,
          post.body,
          post.kind,
          post.imageUrl ?? null,
          post.published ? 1 : 0,
          post.publishedAt ?? ts,
          post.regionName ?? null,
        ]
      );
    }
  }
}

export async function seedDemoOperationalData(actorUid: string): Promise<void> {
  const ts = new Date().toISOString();
  await ensurePublicPortfolioSeeded();

  const aspIds = ['asp-0101', 'asp-0102', 'asp-0103', 'asp-0104', 'asp-0105'];
  for (let i = 0; i < SEED_ASPIRATIONS.length; i++) {
    const asp = SEED_ASPIRATIONS[i];
    const id = aspIds[i];
    await upsertIgnore(
      `INSERT IGNORE INTO aspirations (id, ticket_number, verify_code, reporter_name, reporter_contact, region_id, region_name, category, title, description, status, priority, estimated_budget, assignee_name, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      `INSERT OR IGNORE INTO aspirations (id, ticket_number, verify_code, reporter_name, reporter_contact, region_id, region_name, category, title, description, status, priority, estimated_budget, assignee_name, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        asp.ticketNumber,
        asp.verifyCode,
        asp.reporterName,
        asp.reporterContact,
        asp.regionId,
        asp.regionName ?? asp.regionId,
        asp.category,
        asp.title,
        asp.description,
        asp.status,
        asp.priority,
        asp.estimatedBudget ?? 0,
        asp.assigneeName ?? 'Belum ditugaskan',
        asp.source ?? 'Publik',
        asp.createdAt ?? ts,
        asp.updatedAt ?? ts,
      ]
    );
    const lookupKey = buildTicketLookupKey(asp.ticketNumber, asp.verifyCode);
    await upsertIgnore(
      `INSERT IGNORE INTO ticket_lookups (lookup_key, ticket_number, category, region_name, title, status, last_note, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      `INSERT OR IGNORE INTO ticket_lookups (lookup_key, ticket_number, category, region_name, title, status, last_note, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        lookupKey,
        asp.ticketNumber,
        asp.category,
        asp.regionName ?? '-',
        asp.title,
        asp.status,
        `Status terkini: ${asp.status}. Diperbarui oleh ${asp.assigneeName || 'sekretariat'}.`,
        asp.updatedAt ?? ts,
      ]
    );
  }

  for (let i = 0; i < SEED_ASPIRATION_LOGS.length; i++) {
    const l = SEED_ASPIRATION_LOGS[i];
    await upsertIgnore(
      `INSERT IGNORE INTO aspiration_logs (id, aspiration_id, ticket_number, old_status, new_status, note, actor_uid, actor_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      `INSERT OR IGNORE INTO aspiration_logs (id, aspiration_id, ticket_number, old_status, new_status, note, actor_uid, actor_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [`alog-seed-${i + 1}`, l.aspirationId, l.ticketNumber ?? '', l.oldStatus, l.newStatus, l.note, actorUid, l.actorName, l.createdAt ?? ts]
    );
  }

  for (let i = 0; i < SEED_VISITS.length; i++) {
    const v = SEED_VISITS[i];
    await upsertIgnore(
      `INSERT IGNORE INTO visits (id, region_id, region_name, date, kind, location, report, attendees_count, created_by_uid, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      `INSERT OR IGNORE INTO visits (id, region_id, region_name, date, kind, location, report, attendees_count, created_by_uid, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [`visit-seed-${i + 1}`, v.regionId, v.regionName ?? v.regionId, v.date, v.kind, v.location, v.report ?? '', v.attendeesCount, actorUid, v.createdAt ?? ts]
    );
  }

  for (let i = 0; i < SEED_VOLUNTEERS.length; i++) {
    const vol = SEED_VOLUNTEERS[i];
    await upsertIgnore(
      `INSERT IGNORE INTO volunteers (id, name, contact, region_id, region_name, role_title, skills, status, approved_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      `INSERT OR IGNORE INTO volunteers (id, name, contact, region_id, region_name, role_title, skills, status, approved_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [`vol-seed-${i + 1}`, vol.name, vol.contact, vol.regionId, vol.regionName ?? vol.regionId, vol.roleTitle, vol.skills, vol.status, vol.approvedAt ?? '', vol.createdAt ?? ts]
    );
  }

  const progIds = ['prog-p3tgai', 'prog-literasi', 'prog-umkm'];
  for (let i = 0; i < SEED_PROGRAMS.length; i++) {
    const prg = SEED_PROGRAMS[i];
    await upsertIgnore(
      `INSERT IGNORE INTO programs (id, name, budget_source, year, agency, allocated_budget) VALUES (?, ?, ?, ?, ?, ?)`,
      `INSERT OR IGNORE INTO programs (id, name, budget_source, year, agency, allocated_budget) VALUES (?, ?, ?, ?, ?, ?)`,
      [progIds[i], prg.name, prg.budgetSource, prg.year, prg.agency, prg.allocatedBudget ?? 0]
    );
  }

  const grpIds = ['grp-tirtamakmur', 'grp-koperasimandiri'];
  for (let i = 0; i < SEED_GROUPS.length; i++) {
    const grp = SEED_GROUPS[i];
    await upsertIgnore(
      `INSERT IGNORE INTO \`groups\` (id, name, kind, leader_name, region_id, region_name, legality_number, contact_phone, contact_address, consent_contact, member_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      `INSERT OR IGNORE INTO \`groups\` (id, name, kind, leader_name, region_id, region_name, legality_number, contact_phone, contact_address, consent_contact, member_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        grpIds[i],
        grp.name,
        grp.kind,
        grp.leaderName,
        grp.regionId,
        grp.regionName ?? grp.regionId,
        grp.legalityNumber,
        grp.contactPhone ?? '',
        grp.contactAddress ?? '',
        grp.consentContact === false ? 0 : 1,
        grp.memberCount ?? 0,
        grp.createdAt ?? ts,
      ]
    );
  }

  for (let i = 0; i < SEED_ASSISTANCES.length; i++) {
    const ast = SEED_ASSISTANCES[i];
    await upsertIgnore(
      `INSERT IGNORE INTO assistances (id, group_id, group_name, program_id, program_name, aspiration_id, region_id, value_amount, status, handover_date, evidence_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      `INSERT OR IGNORE INTO assistances (id, group_id, group_name, program_id, program_name, aspiration_id, region_id, value_amount, status, handover_date, evidence_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [`ast-seed-${i + 1}`, ast.groupId, ast.groupName ?? '', ast.programId, ast.programName ?? '', ast.aspirationId ?? null, ast.regionId ?? '', ast.valueAmount, ast.status, ast.handoverDate ?? '', ast.evidenceKey ?? '', ast.createdAt ?? ts]
    );
  }
}
