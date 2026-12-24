import { nowIso, randomId } from './crypto'
import { AppError } from './errors'
import { listTables } from './tables'
import { assertSlug } from './validate'
import type { ProjectRow } from './types'

const PROJECT_SELECT =
  'SELECT id, name, slug, description, user_note, status, created_at, updated_at, deleted_at FROM projects'

type TableSummary = {
  name: string
  slug: string
  description: string
}

export function summarizeProjectPurpose(project: { name: string }, tables: TableSummary[]) {
  if (!tables.length) return `${project.name}，尚未创建数据表`
  const parts = tables.map((table) => {
    const label = table.description.trim() || table.name.trim() || table.slug
    return label === table.slug ? table.slug : `${label}（${table.slug}）`
  })
  const text = `${project.name}：${parts.join('、')}`
  return text.length > 160 ? `${text.slice(0, 157)}...` : text
}

export function combineProjectPurpose(description: string, userNote: string) {
  const auto = description.trim()
  const note = userNote.trim()
  if (!note) return auto
  if (!auto) return note
  return `${auto}。补充：${note}`
}

export function publicProject(row: ProjectRow) {
  const userNote = row.user_note ?? ''
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    user_note: userNote,
    purpose: combineProjectPurpose(row.description, userNote),
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export async function refreshProjectDescription(db: D1Database, id: string) {
  const project = await getProject(db, id)
  const tables = await listTables(db, id)
  const description = summarizeProjectPurpose(project, tables)
  if (description !== project.description) {
    await db
      .prepare(`UPDATE projects SET description = ?, updated_at = ? WHERE id = ?`)
      .bind(description, nowIso(), id)
      .run()
  }
  return publicProject(await getProject(db, id))
}

export async function listProjects(db: D1Database) {
  const rows = await db
    .prepare(`${PROJECT_SELECT} WHERE deleted_at IS NULL ORDER BY created_at DESC`)
    .all<ProjectRow>()
  const projects = []
  for (const row of rows.results ?? []) {
    projects.push(await refreshProjectDescription(db, row.id))
  }
  return projects
}

export async function getProject(db: D1Database, id: string) {
  const row = await db
    .prepare(`${PROJECT_SELECT} WHERE id = ? AND deleted_at IS NULL`)
    .bind(id)
    .first<ProjectRow>()
  if (!row) throw new AppError('PROJECT_NOT_FOUND', 'Project not found', 404)
  return row
}

export async function getProjectByKey(db: D1Database, key: string) {
  const value = key.trim()
  if (!value) throw new AppError('VALIDATION_ERROR', 'project is required')
  const row = await db
    .prepare(`${PROJECT_SELECT} WHERE deleted_at IS NULL AND (id = ? OR slug = ?)`)
    .bind(value, value)
    .first<ProjectRow>()
  if (!row) throw new AppError('PROJECT_NOT_FOUND', 'Project not found', 404)
  return row
}

function normalizeUserNote(input: { user_note?: string; description?: string }) {
  if (input.user_note != null) return input.user_note.trim()
  if (input.description != null) return input.description.trim()
  return ''
}

export async function createProject(
  db: D1Database,
  input: { name?: string; slug?: string; description?: string; user_note?: string },
) {
  const name = input.name?.trim()
  const slug = input.slug?.trim()
  if (!name) throw new AppError('VALIDATION_ERROR', 'name is required')
  if (!slug) throw new AppError('VALIDATION_ERROR', 'slug is required')
  assertSlug(slug)
  const exists = await db.prepare('SELECT id FROM projects WHERE slug = ?').bind(slug).first()
  if (exists) throw new AppError('VALIDATION_ERROR', 'slug already exists')
  const now = nowIso()
  const id = randomId('prj_')
  const userNote = normalizeUserNote(input)
  const description = summarizeProjectPurpose({ name }, [])
  await db
    .prepare(
      `INSERT INTO projects (id, name, slug, description, user_note, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
    )
    .bind(id, name, slug, description, userNote, now, now)
    .run()
  return publicProject(await getProject(db, id))
}

export async function updateProject(
  db: D1Database,
  id: string,
  input: { name?: string; description?: string; user_note?: string; status?: string },
) {
  const current = await getProject(db, id)
  const name = input.name?.trim() || current.name
  const userNote =
    input.user_note != null
      ? input.user_note.trim()
      : input.description != null
        ? input.description.trim()
        : (current.user_note ?? '')
  const status = input.status?.trim() || current.status
  if (status !== 'active' && status !== 'disabled') {
    throw new AppError('VALIDATION_ERROR', 'status must be active or disabled')
  }
  await db
    .prepare(`UPDATE projects SET name = ?, user_note = ?, status = ?, updated_at = ? WHERE id = ?`)
    .bind(name, userNote, status, nowIso(), id)
    .run()
  return refreshProjectDescription(db, id)
}

export async function deleteProject(db: D1Database, id: string) {
  await getProject(db, id)
  const now = nowIso()
  await db
    .prepare(`UPDATE projects SET status = 'disabled', deleted_at = ?, updated_at = ? WHERE id = ?`)
    .bind(now, now, id)
    .run()
  await db
    .prepare(
      `UPDATE project_tokens SET status = 'revoked', revoked_at = ? WHERE project_id = ? AND status = 'active'`,
    )
    .bind(now, id)
    .run()
}
