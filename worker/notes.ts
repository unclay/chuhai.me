import type { NoteRow, TagRow } from './types'

export type NoteWithTags = NoteRow & { tags: string[] }

function parseTagNames(input: unknown): string[] {
  if (Array.isArray(input)) {
    return [
      ...new Set(
        input
          .map((item) => String(item).trim())
          .filter(Boolean),
      ),
    ]
  }
  if (typeof input === 'string') {
    return [
      ...new Set(
        input
          .split(/[,，\s]+/)
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    ]
  }
  return []
}

export async function listTags(
  db: D1Database,
  projectId: number,
): Promise<(TagRow & { count: number })[]> {
  const rows = await db
    .prepare(
      `SELECT t.id, t.project_id, t.name, COUNT(nt.note_id) AS count
       FROM tags t
       LEFT JOIN note_tags nt ON nt.tag_id = t.id
       WHERE t.project_id = ?
       GROUP BY t.id
       ORDER BY count DESC, t.name ASC`,
    )
    .bind(projectId)
    .all<TagRow & { count: number }>()
  return rows.results ?? []
}

export async function listNotes(
  db: D1Database,
  projectId: number,
  tag?: string,
): Promise<NoteWithTags[]> {
  const notes = tag
    ? await db
        .prepare(
          `SELECT n.id, n.project_id, n.content, n.created_at, n.updated_at
           FROM notes n
           INNER JOIN note_tags nt ON nt.note_id = n.id
           INNER JOIN tags t ON t.id = nt.tag_id
           WHERE n.project_id = ? AND t.project_id = ? AND t.name = ?
           ORDER BY n.updated_at DESC, n.id DESC`,
        )
        .bind(projectId, projectId, tag)
        .all<NoteRow>()
    : await db
        .prepare(
          `SELECT id, project_id, content, created_at, updated_at
           FROM notes
           WHERE project_id = ?
           ORDER BY updated_at DESC, id DESC`,
        )
        .bind(projectId)
        .all<NoteRow>()

  const noteRows = notes.results ?? []
  if (noteRows.length === 0) return []

  const placeholders = noteRows.map(() => '?').join(',')
  const tagLinks = await db
    .prepare(
      `SELECT nt.note_id, t.name
       FROM note_tags nt
       INNER JOIN tags t ON t.id = nt.tag_id
       WHERE nt.note_id IN (${placeholders})
       ORDER BY t.name ASC`,
    )
    .bind(...noteRows.map((n) => n.id))
    .all<{ note_id: number; name: string }>()

  const tagMap = new Map<number, string[]>()
  for (const row of tagLinks.results ?? []) {
    const list = tagMap.get(row.note_id) ?? []
    list.push(row.name)
    tagMap.set(row.note_id, list)
  }

  return noteRows.map((note) => ({
    ...note,
    tags: tagMap.get(note.id) ?? [],
  }))
}

export async function getNote(
  db: D1Database,
  projectId: number,
  id: number,
): Promise<NoteWithTags | null> {
  const note = await db
    .prepare(
      'SELECT id, project_id, content, created_at, updated_at FROM notes WHERE id = ? AND project_id = ?',
    )
    .bind(id, projectId)
    .first<NoteRow>()
  if (!note) return null
  const tags = await db
    .prepare(
      `SELECT t.name
       FROM note_tags nt
       INNER JOIN tags t ON t.id = nt.tag_id
       WHERE nt.note_id = ?
       ORDER BY t.name ASC`,
    )
    .bind(id)
    .all<{ name: string }>()
  return { ...note, tags: (tags.results ?? []).map((t) => t.name) }
}

export async function setNoteTags(
  db: D1Database,
  projectId: number,
  noteId: number,
  rawTags: unknown,
) {
  const names = parseTagNames(rawTags)
  await db.prepare('DELETE FROM note_tags WHERE note_id = ?').bind(noteId).run()

  for (const name of names) {
    await db
      .prepare('INSERT OR IGNORE INTO tags (project_id, name) VALUES (?, ?)')
      .bind(projectId, name)
      .run()
    const tag = await db
      .prepare('SELECT id FROM tags WHERE project_id = ? AND name = ?')
      .bind(projectId, name)
      .first<{ id: number }>()
    if (tag) {
      await db
        .prepare('INSERT OR IGNORE INTO note_tags (note_id, tag_id) VALUES (?, ?)')
        .bind(noteId, tag.id)
        .run()
    }
  }

  await db
    .prepare(
      `DELETE FROM tags
       WHERE project_id = ?
         AND id NOT IN (SELECT DISTINCT tag_id FROM note_tags)`,
    )
    .bind(projectId)
    .run()
}

export { parseTagNames }
