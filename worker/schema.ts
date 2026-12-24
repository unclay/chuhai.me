const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  user_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS global_tokens (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  token_prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  token_cipher TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  expires_at TEXT,
  last_used_at TEXT,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS project_tokens (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  token_prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  token_cipher TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  scopes TEXT NOT NULL DEFAULT '["data:read","data:write","tables:read","tables:write"]',
  expires_at TEXT,
  last_used_at TEXT,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS data_tables (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  schema_json TEXT NOT NULL DEFAULT '{}',
  settings_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  UNIQUE(project_id, slug)
);

CREATE TABLE IF NOT EXISTS data_records (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  table_id TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_token TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE TABLE IF NOT EXISTS login_attempts (
  ip TEXT PRIMARY KEY,
  failed_count INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT
);

CREATE TABLE IF NOT EXISTS operation_logs (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  source TEXT NOT NULL,
  project_id TEXT,
  token_id TEXT,
  action TEXT NOT NULL,
  table_id TEXT,
  record_id TEXT,
  request_id TEXT NOT NULL,
  success INTEGER NOT NULL,
  error_code TEXT
);

CREATE INDEX IF NOT EXISTS idx_global_tokens_hash ON global_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_tokens_project ON project_tokens(project_id, status);
CREATE INDEX IF NOT EXISTS idx_tokens_hash ON project_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_tables_project ON data_tables(project_id, slug);
CREATE INDEX IF NOT EXISTS idx_records_project_table ON data_records(project_id, table_id);
CREATE INDEX IF NOT EXISTS idx_records_table_created ON data_records(table_id, created_at);
CREATE INDEX IF NOT EXISTS idx_logs_project ON operation_logs(project_id, created_at);
CREATE INDEX IF NOT EXISTS idx_sessions_hash ON admin_sessions(token_hash);
`

let ready: WeakMap<D1Database, Promise<void>> | null = null

async function tableColumns(db: D1Database, table: string): Promise<Set<string>> {
  const rows = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>()
  return new Set((rows.results ?? []).map((row) => row.name))
}

async function migrateProjectUserNote(db: D1Database): Promise<void> {
  const table = await db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'projects'`)
    .first<{ name: string }>()
  if (!table) return
  const cols = await tableColumns(db, 'projects')
  if (!cols.has('user_note')) {
    await db.prepare(`ALTER TABLE projects ADD COLUMN user_note TEXT NOT NULL DEFAULT ''`).run()
    await db.prepare(`UPDATE projects SET user_note = description WHERE description != '' AND user_note = ''`).run()
  }
}

async function migrateTokenCipher(db: D1Database): Promise<void> {
  const table = await db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'project_tokens'`)
    .first<{ name: string }>()
  if (!table) return
  const cols = await tableColumns(db, 'project_tokens')
  if (!cols.has('token_cipher')) {
    await db.prepare('ALTER TABLE project_tokens ADD COLUMN token_cipher TEXT').run()
  }
}

async function migrateLegacyProjects(db: D1Database): Promise<void> {
  const table = await db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'projects'`)
    .first<{ name: string }>()
  if (!table) return

  const cols = await tableColumns(db, 'projects')
  if (cols.has('deleted_at') && cols.has('status') && cols.has('description')) return

  const legacy = await db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'legacy_nav_projects'`)
    .first<{ name: string }>()
  if (legacy) {
    await db.prepare('DROP TABLE projects').run()
  } else {
    await db.prepare('ALTER TABLE projects RENAME TO legacy_nav_projects').run()
  }
}

export async function ensureSchema(db: D1Database): Promise<void> {
  if (!ready) ready = new WeakMap()
  const existing = ready.get(db)
  if (existing) return existing

  const task = (async () => {
    await migrateLegacyProjects(db)
    const statements = SCHEMA_SQL.split(';')
      .map((sql) => sql.trim())
      .filter(Boolean)
      .map((sql) => db.prepare(sql))
    await db.batch(statements)
    await migrateProjectUserNote(db)
    await migrateTokenCipher(db)
  })()

  ready.set(db, task)
  try {
    await task
  } catch (err) {
    ready.delete(db)
    throw err
  }
}
