-- Skema Database MySQL 8+ — Portal Anggota Dewan
-- Import berkas ini ke database MySQL Anda, atau biarkan server.ts
-- membuat tabel otomatis saat terhubung melalui MYSQL_HOST / MYSQL_DATABASE.

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('anggota_dewan', 'admin', 'tenaga_ahli', 'koordinator_wilayah', 'relawan_lapangan') NOT NULL,
  region_ids TEXT NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  expires_at VARCHAR(40) NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_sessions_user (user_id),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS site_config (
  id VARCHAR(64) PRIMARY KEY,
  member_name VARCHAR(120) NOT NULL,
  brand_wordmark VARCHAR(60) NOT NULL,
  council_level VARCHAR(40) NOT NULL,
  faction_or_party VARCHAR(160) NOT NULL,
  commission VARCHAR(160) NOT NULL,
  constituency_name VARCHAR(120) NOT NULL,
  term_period VARCHAR(40) NOT NULL,
  short_bio TEXT NOT NULL,
  full_bio TEXT NOT NULL,
  office_address VARCHAR(255) NOT NULL,
  email VARCHAR(160) NOT NULL,
  phone VARCHAR(60) NOT NULL,
  whatsapp VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS regions (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(32) NOT NULL,
  name VARCHAR(120) NOT NULL,
  kind VARCHAR(32) NOT NULL,
  parent_id VARCHAR(64) NULL,
  lat DOUBLE NOT NULL,
  lng DOUBLE NOT NULL,
  aspiration_count INT NOT NULL DEFAULT 0,
  realized_count INT NOT NULL DEFAULT 0,
  program_count INT NOT NULL DEFAULT 0,
  visit_count INT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS promises (
  id VARCHAR(64) PRIMARY KEY,
  sector VARCHAR(80) NOT NULL,
  title VARCHAR(160) NOT NULL,
  target VARCHAR(200) NOT NULL,
  realization VARCHAR(255) NOT NULL,
  progress_percent INT NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS public_schedules (
  id VARCHAR(64) PRIMARY KEY,
  title VARCHAR(160) NOT NULL,
  date VARCHAR(32) NOT NULL,
  time_range VARCHAR(60) NOT NULL,
  region_id VARCHAR(64) NULL,
  region_name VARCHAR(120) NOT NULL,
  venue VARCHAR(200) NOT NULL,
  status VARCHAR(32) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS posts (
  id VARCHAR(64) PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  slug VARCHAR(180) NOT NULL,
  excerpt VARCHAR(400) NOT NULL,
  body TEXT NOT NULL,
  kind VARCHAR(32) NOT NULL,
  image_url VARCHAR(500) NULL,
  published TINYINT(1) NOT NULL DEFAULT 1,
  published_at VARCHAR(32) NOT NULL,
  region_name VARCHAR(120) NULL,
  category_scope VARCHAR(24) NOT NULL DEFAULT 'Caleg',
  source_url VARCHAR(500) NULL,
  source_name VARCHAR(120) NULL,
  is_scraped TINYINT(1) NOT NULL DEFAULT 0,
  last_scraped_at VARCHAR(40) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS visits (
  id VARCHAR(64) PRIMARY KEY,
  region_id VARCHAR(64) NOT NULL,
  region_name VARCHAR(120) NOT NULL,
  date VARCHAR(32) NOT NULL,
  kind VARCHAR(60) NOT NULL,
  location VARCHAR(200) NOT NULL,
  report TEXT NOT NULL,
  attendees_count INT NOT NULL DEFAULT 0,
  created_by_uid VARCHAR(64) NOT NULL,
  created_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS aspirations (
  id VARCHAR(64) PRIMARY KEY,
  ticket_number VARCHAR(32) NOT NULL UNIQUE,
  verify_code VARCHAR(16) NOT NULL,
  reporter_name VARCHAR(120) NOT NULL,
  reporter_contact VARCHAR(120) NOT NULL,
  region_id VARCHAR(64) NOT NULL,
  region_name VARCHAR(120) NOT NULL,
  category VARCHAR(80) NOT NULL,
  title VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  status VARCHAR(32) NOT NULL,
  priority VARCHAR(32) NOT NULL,
  estimated_budget BIGINT NOT NULL DEFAULT 0,
  assignee_name VARCHAR(120) NOT NULL,
  source VARCHAR(32) NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS aspiration_logs (
  id VARCHAR(64) PRIMARY KEY,
  aspiration_id VARCHAR(64) NOT NULL,
  ticket_number VARCHAR(32) NOT NULL,
  old_status VARCHAR(40) NOT NULL,
  new_status VARCHAR(40) NOT NULL,
  note VARCHAR(600) NOT NULL,
  actor_uid VARCHAR(64) NULL,
  actor_name VARCHAR(120) NOT NULL,
  created_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ticket_lookups (
  lookup_key VARCHAR(64) PRIMARY KEY,
  ticket_number VARCHAR(32) NOT NULL,
  category VARCHAR(80) NOT NULL,
  region_name VARCHAR(120) NOT NULL,
  title VARCHAR(160) NOT NULL,
  status VARCHAR(32) NOT NULL,
  last_note VARCHAR(500) NOT NULL,
  updated_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tabel relawan sengaja dipisahkan dan TIDAK memiliki relasi ke groups/assistances.
CREATE TABLE IF NOT EXISTS volunteers (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  contact VARCHAR(120) NOT NULL,
  region_id VARCHAR(64) NOT NULL,
  region_name VARCHAR(120) NOT NULL,
  role_title VARCHAR(80) NOT NULL,
  skills VARCHAR(200) NOT NULL,
  status VARCHAR(32) NOT NULL,
  approved_at VARCHAR(40) NULL,
  consent_contact TINYINT(1) NOT NULL DEFAULT 1,
  created_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `groups` (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  kind VARCHAR(60) NOT NULL,
  leader_name VARCHAR(120) NOT NULL,
  region_id VARCHAR(64) NOT NULL,
  region_name VARCHAR(120) NOT NULL,
  legality_number VARCHAR(100) NOT NULL,
  contact_phone VARCHAR(60) NOT NULL DEFAULT '',
  contact_address VARCHAR(255) NOT NULL DEFAULT '',
  consent_contact TINYINT(1) NOT NULL DEFAULT 1,
  member_count INT NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_members (
  id VARCHAR(64) PRIMARY KEY,
  group_id VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  nik_masked VARCHAR(32) NOT NULL,
  nik_ciphertext VARCHAR(255) NOT NULL,
  role_in_group VARCHAR(80) NOT NULL,
  contact_phone VARCHAR(60) NOT NULL DEFAULT '',
  consent_contact TINYINT(1) NOT NULL DEFAULT 1,
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_group_members_group (group_id),
  CONSTRAINT fk_group_members_group FOREIGN KEY (group_id) REFERENCES `groups`(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS programs (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  budget_source VARCHAR(60) NOT NULL,
  year INT NOT NULL,
  agency VARCHAR(160) NOT NULL,
  allocated_budget BIGINT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS assistances (
  id VARCHAR(64) PRIMARY KEY,
  group_id VARCHAR(64) NOT NULL,
  group_name VARCHAR(160) NOT NULL,
  program_id VARCHAR(64) NOT NULL,
  program_name VARCHAR(160) NOT NULL,
  aspiration_id VARCHAR(64) NULL,
  region_id VARCHAR(64) NOT NULL,
  value_amount BIGINT NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL,
  handover_date VARCHAR(32) NOT NULL,
  evidence_key VARCHAR(255) NOT NULL,
  created_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id VARCHAR(64) PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  user_name VARCHAR(120) NOT NULL,
  action VARCHAR(80) NOT NULL,
  object_type VARCHAR(80) NOT NULL,
  object_id VARCHAR(64) NULL,
  summary VARCHAR(300) NOT NULL,
  created_at VARCHAR(40) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS api_keys (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  key_prefix VARCHAR(24) NOT NULL,
  key_hash CHAR(64) NOT NULL UNIQUE,
  role_binding ENUM('anggota_dewan', 'admin', 'tenaga_ahli', 'koordinator_wilayah', 'relawan_lapangan') NOT NULL DEFAULT 'koordinator_wilayah',
  scopes TEXT NOT NULL,
  created_by_user_id VARCHAR(64) NOT NULL,
  last_used_at VARCHAR(40) NULL,
  expires_at VARCHAR(40) NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at VARCHAR(40) NOT NULL,
  INDEX idx_api_keys_hash (key_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

