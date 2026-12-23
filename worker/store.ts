import { getNote, listNotes, listTags, setNoteTags, type NoteWithTags } from './notes'
import { decryptApiToken, encryptApiToken, generateApiToken, hashApiToken, tokenPrefix } from './tokens'
import type { CategoryRow, LinkRow, ProjectPublic, ProjectRow } from './types'
import { StoreError } from './types'

const PROJECT_SELECT =
  'SELECT id, name, slug, token_hash, token_prefix, token_cipher, is_default, created_at FROM projects'

export type NavCategory = CategoryRow & { links: LinkRow[] }

function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63)
}

function assertSlug(slug: string) {
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) {
    throw new StoreError('slug 只能包含小写字母、数字和短横线')
  }
}

async function toPublicProject(row: ProjectRow, secret?: string): Promise<ProjectPublic> {
  const token = secret?.trim() ? await decryptApiToken(secret, row.token_cipher) : null
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    is_default: Boolean(row.is_default),
    token,
    token_prefix: row.token_prefix,
    created_at: row.created_at,
  }
}

async function saveToken(db: D1Database, projectId: number, secret?: string): Promise<string> {
  const token = generateApiToken()
  const hash = await hashApiToken(token)
  const cipher = secret?.trim() ? await encryptApiToken(secret, token) : ''
  await db
    .prepare('UPDATE projects SET token_hash = ?, token_prefix = ?, token_cipher = ? WHERE id = ?')
    .bind(hash, tokenPrefix(token), cipher, projectId)
    .run()
  return token
}

export async function getDefaultProject(db: D1Database): Promise<ProjectRow> {
  const row = await db
    .prepare(`${PROJECT_SELECT} WHERE is_default = 1 ORDER BY id ASC LIMIT 1`)
    .first<ProjectRow>()
  if (!row) throw new StoreError('默认项目不存在', 503)
  return row
}

export async function getProjectByToken(db: D1Database, token: string): Promise<ProjectRow | null> {
  const hash = await hashApiToken(token)
  return db.prepare(`${PROJECT_SELECT} WHERE token_hash = ?`).bind(hash).first<ProjectRow>()
}

export async function listProjects(db: D1Database, secret?: string): Promise<ProjectPublic[]> {
  const rows = await db
    .prepare(`${PROJECT_SELECT} ORDER BY is_default DESC, id ASC`)
    .all<ProjectRow>()
  const list: ProjectPublic[] = []
  for (const row of rows.results ?? []) {
    list.push(await toPublicProject(row, secret))
  }
  return list
}

export async function createProject(
  db: D1Database,
  input: { name?: string; slug?: string },
  secret?: string,
): Promise<ProjectPublic & { token: string }> {
  const name = input.name?.trim()
  if (!name) throw new StoreError('名称必填')
  const slug = slugify(input.slug?.trim() || name)
  assertSlug(slug)
  const exists = await db.prepare('SELECT id FROM projects WHERE slug = ?').bind(slug).first()
  if (exists) throw new StoreError('slug 已存在')

  const created = await db
    .prepare(
      `INSERT INTO projects (name, slug, is_default)
       VALUES (?, ?, 0)
       RETURNING id, name, slug, token_hash, token_prefix, token_cipher, is_default, created_at`,
    )
    .bind(name, slug)
    .first<ProjectRow>()
  if (!created) throw new StoreError('创建失败', 500)
  const token = await saveToken(db, created.id, secret)
  const row = await db.prepare(`${PROJECT_SELECT} WHERE id = ?`).bind(created.id).first<ProjectRow>()
  if (!row) throw new StoreError('创建失败', 500)
  return { ...(await toPublicProject(row, secret)), token }
}

export async function updateProject(
  db: D1Database,
  id: number,
  input: { name?: string; slug?: string },
  secret?: string,
): Promise<ProjectPublic> {
  const current = await db.prepare(`${PROJECT_SELECT} WHERE id = ?`).bind(id).first<ProjectRow>()
  if (!current) throw new StoreError('项目不存在', 404)
  const name = input.name?.trim() || current.name
  const slug = current.is_default ? current.slug : slugify(input.slug?.trim() || current.slug)
  if (!current.is_default) assertSlug(slug)
  const clash = await db
    .prepare('SELECT id FROM projects WHERE slug = ? AND id != ?')
    .bind(slug, id)
    .first()
  if (clash) throw new StoreError('slug 已存在')
  await db.prepare('UPDATE projects SET name = ?, slug = ? WHERE id = ?').bind(name, slug, id).run()
  const row = await db.prepare(`${PROJECT_SELECT} WHERE id = ?`).bind(id).first<ProjectRow>()
  if (!row) throw new StoreError('项目不存在', 404)
  return toPublicProject(row, secret)
}

export async function rotateProjectToken(
  db: D1Database,
  id: number,
  secret?: string,
): Promise<ProjectPublic & { token: string }> {
  const current = await db.prepare(`${PROJECT_SELECT} WHERE id = ?`).bind(id).first<ProjectRow>()
  if (!current) throw new StoreError('项目不存在', 404)
  const token = await saveToken(db, id, secret)
  const row = await db.prepare(`${PROJECT_SELECT} WHERE id = ?`).bind(id).first<ProjectRow>()
  if (!row) throw new StoreError('项目不存在', 404)
  return { ...(await toPublicProject(row, secret)), token }
}

export async function deleteProject(db: D1Database, id: number): Promise<void> {
  const current = await db.prepare(`${PROJECT_SELECT} WHERE id = ?`).bind(id).first<ProjectRow>()
  if (!current) throw new StoreError('项目不存在', 404)
  if (current.is_default) throw new StoreError('默认项目不能删除')

  const notes = await db.prepare('SELECT id FROM notes WHERE project_id = ?').bind(id).all<{ id: number }>()
  for (const note of notes.results ?? []) {
    await db.prepare('DELETE FROM note_tags WHERE note_id = ?').bind(note.id).run()
  }
  await db.prepare('DELETE FROM notes WHERE project_id = ?').bind(id).run()
  await db.prepare('DELETE FROM tags WHERE project_id = ?').bind(id).run()
  await db.prepare('DELETE FROM links WHERE project_id = ?').bind(id).run()
  await db.prepare('DELETE FROM categories WHERE project_id = ?').bind(id).run()
  await db.prepare('DELETE FROM records WHERE project_id = ?').bind(id).run()
  await db.prepare('DELETE FROM collections WHERE project_id = ?').bind(id).run()
  await db.prepare('DELETE FROM projects WHERE id = ?').bind(id).run()
}

export async function listNav(db: D1Database, projectId: number): Promise<NavCategory[]> {
  const categories = await db
    .prepare(
      'SELECT id, project_id, name, description, sort_order FROM categories WHERE project_id = ? ORDER BY sort_order ASC, id ASC',
    )
    .bind(projectId)
    .all<CategoryRow>()

  const links = await db
    .prepare(
      'SELECT id, project_id, category_id, name, description, url, icon, sort_order FROM links WHERE project_id = ? ORDER BY sort_order ASC, id ASC',
    )
    .bind(projectId)
    .all<LinkRow>()

  return (categories.results ?? []).map((cat) => ({
    ...cat,
    links: (links.results ?? []).filter((link) => link.category_id === cat.id),
  }))
}

export async function listCategories(db: D1Database, projectId: number): Promise<CategoryRow[]> {
  const rows = await db
    .prepare(
      'SELECT id, project_id, name, description, sort_order FROM categories WHERE project_id = ? ORDER BY sort_order ASC, id ASC',
    )
    .bind(projectId)
    .all<CategoryRow>()
  return rows.results ?? []
}

export async function createCategory(
  db: D1Database,
  projectId: number,
  input: { name?: string; description?: string; sort_order?: number },
): Promise<CategoryRow> {
  if (!input.name?.trim()) throw new StoreError('名称必填')
  const result = await db
    .prepare(
      `INSERT INTO categories (project_id, name, description, sort_order)
       VALUES (?, ?, ?, ?)
       RETURNING id, project_id, name, description, sort_order`,
    )
    .bind(projectId, input.name.trim(), input.description?.trim() ?? '', input.sort_order ?? 0)
    .first<CategoryRow>()
  if (!result) throw new StoreError('创建失败', 500)
  return result
}

export async function updateCategory(
  db: D1Database,
  projectId: number,
  id: number,
  input: { name?: string; description?: string; sort_order?: number },
): Promise<CategoryRow> {
  if (!input.name?.trim()) throw new StoreError('名称必填')
  const existing = await db
    .prepare('SELECT id FROM categories WHERE id = ? AND project_id = ?')
    .bind(id, projectId)
    .first()
  if (!existing) throw new StoreError('分类不存在', 404)
  await db
    .prepare('UPDATE categories SET name = ?, description = ?, sort_order = ? WHERE id = ? AND project_id = ?')
    .bind(input.name.trim(), input.description?.trim() ?? '', input.sort_order ?? 0, id, projectId)
    .run()
  const row = await db
    .prepare(
      'SELECT id, project_id, name, description, sort_order FROM categories WHERE id = ? AND project_id = ?',
    )
    .bind(id, projectId)
    .first<CategoryRow>()
  if (!row) throw new StoreError('分类不存在', 404)
  return row
}

export async function deleteCategory(db: D1Database, projectId: number, id: number): Promise<void> {
  const existing = await db
    .prepare('SELECT id FROM categories WHERE id = ? AND project_id = ?')
    .bind(id, projectId)
    .first()
  if (!existing) throw new StoreError('分类不存在', 404)
  await db.prepare('DELETE FROM links WHERE category_id = ? AND project_id = ?').bind(id, projectId).run()
  await db.prepare('DELETE FROM categories WHERE id = ? AND project_id = ?').bind(id, projectId).run()
}

export async function listLinks(db: D1Database, projectId: number): Promise<LinkRow[]> {
  const rows = await db
    .prepare(
      'SELECT id, project_id, category_id, name, description, url, icon, sort_order FROM links WHERE project_id = ? ORDER BY sort_order ASC, id ASC',
    )
    .bind(projectId)
    .all<LinkRow>()
  return rows.results ?? []
}

async function requireCategory(db: D1Database, projectId: number, categoryId: number) {
  const category = await db
    .prepare('SELECT id FROM categories WHERE id = ? AND project_id = ?')
    .bind(categoryId, projectId)
    .first()
  if (!category) throw new StoreError('分类不存在', 404)
}

export async function createLink(
  db: D1Database,
  projectId: number,
  input: {
    category_id?: number
    name?: string
    description?: string
    url?: string
    icon?: string
    sort_order?: number
  },
): Promise<LinkRow> {
  if (!input.category_id || !input.name?.trim() || !input.url?.trim()) {
    throw new StoreError('分类、名称、链接必填')
  }
  await requireCategory(db, projectId, input.category_id)
  const result = await db
    .prepare(
      `INSERT INTO links (project_id, category_id, name, description, url, icon, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       RETURNING id, project_id, category_id, name, description, url, icon, sort_order`,
    )
    .bind(
      projectId,
      input.category_id,
      input.name.trim(),
      input.description?.trim() ?? '',
      input.url.trim(),
      input.icon?.trim() || 'link',
      input.sort_order ?? 0,
    )
    .first<LinkRow>()
  if (!result) throw new StoreError('创建失败', 500)
  return result
}

export async function updateLink(
  db: D1Database,
  projectId: number,
  id: number,
  input: {
    category_id?: number
    name?: string
    description?: string
    url?: string
    icon?: string
    sort_order?: number
  },
): Promise<LinkRow> {
  if (!input.category_id || !input.name?.trim() || !input.url?.trim()) {
    throw new StoreError('分类、名称、链接必填')
  }
  const existing = await db
    .prepare('SELECT id FROM links WHERE id = ? AND project_id = ?')
    .bind(id, projectId)
    .first()
  if (!existing) throw new StoreError('链接不存在', 404)
  await requireCategory(db, projectId, input.category_id)
  await db
    .prepare(
      `UPDATE links
       SET category_id = ?, name = ?, description = ?, url = ?, icon = ?, sort_order = ?
       WHERE id = ? AND project_id = ?`,
    )
    .bind(
      input.category_id,
      input.name.trim(),
      input.description?.trim() ?? '',
      input.url.trim(),
      input.icon?.trim() || 'link',
      input.sort_order ?? 0,
      id,
      projectId,
    )
    .run()
  const row = await db
    .prepare(
      'SELECT id, project_id, category_id, name, description, url, icon, sort_order FROM links WHERE id = ? AND project_id = ?',
    )
    .bind(id, projectId)
    .first<LinkRow>()
  if (!row) throw new StoreError('链接不存在', 404)
  return row
}

export async function deleteLink(db: D1Database, projectId: number, id: number): Promise<void> {
  const existing = await db
    .prepare('SELECT id FROM links WHERE id = ? AND project_id = ?')
    .bind(id, projectId)
    .first()
  if (!existing) throw new StoreError('链接不存在', 404)
  await db.prepare('DELETE FROM links WHERE id = ? AND project_id = ?').bind(id, projectId).run()
}

export async function createNote(
  db: D1Database,
  projectId: number,
  input: { content?: string; tags?: unknown },
): Promise<NoteWithTags> {
  if (!input.content?.trim()) throw new StoreError('内容必填')
  const result = await db
    .prepare(
      `INSERT INTO notes (project_id, content, created_at, updated_at)
       VALUES (?, ?, datetime('now'), datetime('now'))
       RETURNING id`,
    )
    .bind(projectId, input.content.trim())
    .first<{ id: number }>()
  if (!result) throw new StoreError('创建失败', 500)
  await setNoteTags(db, projectId, result.id, input.tags)
  const note = await getNote(db, projectId, result.id)
  if (!note) throw new StoreError('创建失败', 500)
  return note
}

export async function updateNote(
  db: D1Database,
  projectId: number,
  id: number,
  input: { content?: string; tags?: unknown },
): Promise<NoteWithTags> {
  if (!input.content?.trim()) throw new StoreError('内容必填')
  const existing = await db
    .prepare('SELECT id FROM notes WHERE id = ? AND project_id = ?')
    .bind(id, projectId)
    .first()
  if (!existing) throw new StoreError('便签不存在', 404)
  await db
    .prepare(`UPDATE notes SET content = ?, updated_at = datetime('now') WHERE id = ? AND project_id = ?`)
    .bind(input.content.trim(), id, projectId)
    .run()
  await setNoteTags(db, projectId, id, input.tags)
  const note = await getNote(db, projectId, id)
  if (!note) throw new StoreError('便签不存在', 404)
  return note
}

export async function deleteNote(db: D1Database, projectId: number, id: number): Promise<void> {
  const existing = await db
    .prepare('SELECT id FROM notes WHERE id = ? AND project_id = ?')
    .bind(id, projectId)
    .first()
  if (!existing) throw new StoreError('便签不存在', 404)
  await db.prepare('DELETE FROM note_tags WHERE note_id = ?').bind(id).run()
  await db.prepare('DELETE FROM notes WHERE id = ? AND project_id = ?').bind(id, projectId).run()
  await db
    .prepare(
      `DELETE FROM tags
       WHERE project_id = ?
         AND id NOT IN (SELECT DISTINCT tag_id FROM note_tags)`,
    )
    .bind(projectId)
    .run()
}

export { getNote, listNotes, listTags }
export type { NoteWithTags }
