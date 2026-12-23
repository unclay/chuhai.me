import { encryptApiToken, generateApiToken, hashApiToken, tokenPrefix } from './tokens'
import type { Env, ProjectRow } from './types'

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL DEFAULT '',
  token_prefix TEXT NOT NULL DEFAULT '',
  token_cipher TEXT NOT NULL DEFAULT '',
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL DEFAULT 1,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL DEFAULT 1,
  category_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'link',
  sort_order INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL DEFAULT 1,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL DEFAULT 1,
  name TEXT NOT NULL,
  UNIQUE (project_id, name)
);

CREATE TABLE IF NOT EXISTS note_tags (
  note_id INTEGER NOT NULL,
  tag_id INTEGER NOT NULL,
  PRIMARY KEY (note_id, tag_id),
  FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS collections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  schema_json TEXT NOT NULL DEFAULT '{"fields":[]}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (project_id, name)
);

CREATE TABLE IF NOT EXISTS records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  collection_id INTEGER NOT NULL,
  data_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_projects_token ON projects(token_hash);
CREATE INDEX IF NOT EXISTS idx_projects_default ON projects(is_default);
CREATE INDEX IF NOT EXISTS idx_links_category ON links(category_id);
CREATE INDEX IF NOT EXISTS idx_categories_sort ON categories(project_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_links_sort ON links(project_id, category_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes(project_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_note_tags_tag ON note_tags(tag_id);
CREATE INDEX IF NOT EXISTS idx_tags_name ON tags(project_id, name);
CREATE INDEX IF NOT EXISTS idx_collections_project ON collections(project_id, name);
CREATE INDEX IF NOT EXISTS idx_records_collection ON records(project_id, collection_id, id DESC);
`

let ready: WeakMap<D1Database, Promise<void>> | null = null

async function tableColumns(db: D1Database, table: string): Promise<Set<string>> {
  const rows = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>()
  return new Set((rows.results ?? []).map((row) => row.name))
}

async function addColumnIfMissing(
  db: D1Database,
  table: string,
  column: string,
  definition: string,
) {
  const columns = await tableColumns(db, table)
  if (columns.size === 0 || columns.has(column)) return
  await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`).run()
}

async function tableSql(db: D1Database, table: string): Promise<string> {
  const row = await db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?`)
    .bind(table)
    .first<{ sql: string }>()
  return row?.sql ?? ''
}

async function rebuildTagsIfNeeded(db: D1Database, defaultProjectId: number) {
  const sql = await tableSql(db, 'tags')
  if (!sql) return
  const hasProject = /project_id/i.test(sql)
  const perProjectUnique = /UNIQUE\s*\(\s*project_id\s*,\s*name\s*\)/i.test(sql)
  const globalUnique = /name\s+TEXT\s+NOT\s+NULL\s+UNIQUE/i.test(sql)
  if (hasProject && perProjectUnique && !globalUnique) return

  await db.prepare('DROP TABLE IF EXISTS tags_migrated').run()
  await db
    .prepare(
      `CREATE TABLE tags_migrated (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        project_id INTEGER NOT NULL DEFAULT ${defaultProjectId},
        name TEXT NOT NULL,
        UNIQUE (project_id, name)
      )`,
    )
    .run()

  const columns = await tableColumns(db, 'tags')
  if (columns.has('project_id')) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO tags_migrated (id, project_id, name)
         SELECT id, COALESCE(project_id, ?), name FROM tags`,
      )
      .bind(defaultProjectId)
      .run()
  } else {
    await db
      .prepare(
        `INSERT OR IGNORE INTO tags_migrated (id, project_id, name)
         SELECT id, ?, name FROM tags`,
      )
      .bind(defaultProjectId)
      .run()
  }

  await db.prepare('DROP TABLE IF EXISTS note_tags_migrated').run()
  await db
    .prepare(
      `CREATE TABLE note_tags_migrated (
        note_id INTEGER NOT NULL,
        tag_id INTEGER NOT NULL,
        PRIMARY KEY (note_id, tag_id)
      )`,
    )
    .run()
  await db
    .prepare(
      `INSERT OR IGNORE INTO note_tags_migrated (note_id, tag_id)
       SELECT note_id, tag_id FROM note_tags
       WHERE tag_id IN (SELECT id FROM tags_migrated)`,
    )
    .run()
  await db.prepare('DROP TABLE IF EXISTS note_tags').run()
  await db.prepare('DROP TABLE IF EXISTS tags').run()
  await db.prepare('ALTER TABLE tags_migrated RENAME TO tags').run()
  await db.prepare('ALTER TABLE note_tags_migrated RENAME TO note_tags').run()
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_note_tags_tag ON note_tags(tag_id)').run()
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_tags_name ON tags(project_id, name)').run()
}

async function issueToken(db: D1Database, projectId: number, secret?: string) {
  const token = generateApiToken()
  const hash = await hashApiToken(token)
  const cipher = secret?.trim() ? await encryptApiToken(secret, token) : ''
  await db
    .prepare(
      'UPDATE projects SET token_hash = ?, token_prefix = ?, token_cipher = ? WHERE id = ?',
    )
    .bind(hash, tokenPrefix(token), cipher, projectId)
    .run()
}

async function ensureDefaultProject(db: D1Database, secret?: string): Promise<ProjectRow> {
  let project = await db
    .prepare(
      `SELECT id, name, slug, token_hash, token_prefix, token_cipher, is_default, created_at
       FROM projects WHERE is_default = 1 ORDER BY id ASC LIMIT 1`,
    )
    .first<ProjectRow>()

  if (!project) {
    project = await db
      .prepare(
        `INSERT INTO projects (name, slug, is_default)
         VALUES ('出海漂流', 'default', 1)
         RETURNING id, name, slug, token_hash, token_prefix, token_cipher, is_default, created_at`,
      )
      .first<ProjectRow>()
  }

  if (!project) throw new Error('无法创建默认项目')

  if (!project.token_hash) {
    await issueToken(db, project.id, secret)
    const refreshed = await db
      .prepare(
        `SELECT id, name, slug, token_hash, token_prefix, token_cipher, is_default, created_at
         FROM projects WHERE id = ?`,
      )
      .bind(project.id)
      .first<ProjectRow>()
    if (refreshed) project = refreshed
  } else if (secret?.trim() && !project.token_cipher) {
    // 旧 token 无法回填明文，留给后台轮换
  }

  return project
}

async function migrateExisting(db: D1Database, secret?: string) {
  const project = await ensureDefaultProject(db, secret)
  const defaultId = Number(project.id)
  if (!Number.isInteger(defaultId) || defaultId <= 0) {
    throw new Error('默认项目 ID 无效')
  }

  await addColumnIfMissing(db, 'categories', 'project_id', `INTEGER NOT NULL DEFAULT ${defaultId}`)
  await addColumnIfMissing(db, 'links', 'project_id', `INTEGER NOT NULL DEFAULT ${defaultId}`)
  await addColumnIfMissing(db, 'notes', 'project_id', `INTEGER NOT NULL DEFAULT ${defaultId}`)
  await addColumnIfMissing(db, 'tags', 'project_id', `INTEGER NOT NULL DEFAULT ${defaultId}`)

  await db.prepare('UPDATE categories SET project_id = ? WHERE project_id IS NULL OR project_id = 0').bind(defaultId).run()
  await db.prepare('UPDATE links SET project_id = ? WHERE project_id IS NULL OR project_id = 0').bind(defaultId).run()
  await db.prepare('UPDATE notes SET project_id = ? WHERE project_id IS NULL OR project_id = 0').bind(defaultId).run()
  await db.prepare('UPDATE tags SET project_id = ? WHERE project_id IS NULL OR project_id = 0').bind(defaultId).run()

  await rebuildTagsIfNeeded(db, defaultId)

  await db.prepare('CREATE INDEX IF NOT EXISTS idx_categories_sort ON categories(project_id, sort_order)').run()
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_links_sort ON links(project_id, category_id, sort_order)').run()
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes(project_id, updated_at DESC)').run()
}

export async function ensureSchema(db: D1Database, env?: Pick<Env, 'ADMIN_SECRET'>): Promise<void> {
  if (!ready) ready = new WeakMap()
  const collectionsTable = await db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'collections'`)
    .first()
  if (!collectionsTable) ready.delete(db)
  const existing = ready.get(db)
  if (existing) return existing

  const task = (async () => {
    const statements = SCHEMA_SQL.split(';')
      .map((sql) => sql.trim())
      .filter(Boolean)
      .map((sql) => db.prepare(sql))
    await db.batch(statements)
    await migrateExisting(db, env?.ADMIN_SECRET)
  })()

  ready.set(db, task)
  try {
    await task
  } catch (err) {
    ready.delete(db)
    throw err
  }
}
