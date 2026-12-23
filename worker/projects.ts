import { nowIso, randomId } from './crypto'
import { AppError } from './errors'
import { assertSlug } from './validate'
import type { ProjectRow } from './types'

const PROJECT_SELECT =
  'SELECT id, name, slug, description, status, created_at, updated_at, deleted_at FROM projects'

export function publicProject(row: ProjectRow) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export async function listProjects(db: D1Database) {
  const rows = await db
    .prepare(`${PROJECT_SELECT} WHERE deleted_at IS NULL ORDER BY created_at DESC`)
    .all<ProjectRow>()
  return (rows.results ?? []).map(publicProject)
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

export async function createProject(
  db: D1Database,
  input: { name?: string; slug?: string; description?: string },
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
  await db
    .prepare(
      `INSERT INTO projects (id, name, slug, description, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'active', ?, ?)`,
    )
    .bind(id, name, slug, input.description?.trim() ?? '', now, now)
    .run()
  return publicProject(await getProject(db, id))
}

export async function updateProject(
  db: D1Database,
  id: string,
  input: { name?: string; description?: string; status?: string },
) {
  const current = await getProject(db, id)
  const name = input.name?.trim() || current.name
  const description = input.description == null ? current.description : input.description.trim()
  const status = input.status?.trim() || current.status
  if (status !== 'active' && status !== 'disabled') {
    throw new AppError('VALIDATION_ERROR', 'status must be active or disabled')
  }
  await db
    .prepare(`UPDATE projects SET name = ?, description = ?, status = ?, updated_at = ? WHERE id = ?`)
    .bind(name, description, status, nowIso(), id)
    .run()
  return publicProject(await getProject(db, id))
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
