import { useEffect, useState } from 'react'
import { SetupBanner } from '../components/SetupBanner'
import { SiteHeader } from '../components/SiteHeader'
import { api } from '../lib/api'
import type { NoteItem, TagCount } from '../types'

function formatTime(value: string) {
  return value.replace('T', ' ').slice(0, 16)
}

export function Notes() {
  const [notes, setNotes] = useState<NoteItem[]>([])
  const [tags, setTags] = useState<TagCount[]>([])
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [adminConfigured, setAdminConfigured] = useState(true)
  const [dbConfigured, setDbConfigured] = useState(true)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const status = await api.getStatus()
        if (!cancelled) {
          setAdminConfigured(status.adminConfigured)
          setDbConfigured(status.dbConfigured)
        }
      } catch {
        if (!cancelled) setAdminConfigured(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setError('')
      try {
        const data = await api.getNotes(activeTag ?? undefined)
        if (!cancelled) {
          setNotes(data.notes)
          setTags(data.tags)
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '加载失败')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [activeTag])

  return (
    <div className="page notes">
      <SiteHeader />
      <SetupBanner adminConfigured={adminConfigured} dbConfigured={dbConfigured} />

      <section className="notes-hero">
        <h2 className="notes-hero__title">便签</h2>
        <p className="notes-hero__desc">碎碎念与临时备忘，用标签快速翻找，不做复杂分类。</p>
      </section>

      <div className="tag-cloud">
        <button
          type="button"
          className={`tag-pill${activeTag === null ? ' is-active' : ''}`}
          onClick={() => setActiveTag(null)}
        >
          全部
        </button>
        {tags.map((tag) => (
          <button
            key={tag.id}
            type="button"
            className={`tag-pill${activeTag === tag.name ? ' is-active' : ''}`}
            onClick={() => setActiveTag(tag.name)}
          >
            {tag.name}
            <span>{tag.count}</span>
          </button>
        ))}
      </div>

      <main className="notes-list">
        {loading && <p className="state-msg">加载中…</p>}
        {error && <p className="state-msg state-msg--error">{error}</p>}
        {!loading && !error && notes.length === 0 && (
          <p className="state-msg">还没有便签，去后台随手记一条吧。</p>
        )}
        {notes.map((note) => (
          <article key={note.id} className="note-card">
            <p className="note-card__content">{note.content}</p>
            <div className="note-card__meta">
              <div className="note-card__tags">
                {note.tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className="tag-pill tag-pill--sm"
                    onClick={() => setActiveTag(tag)}
                  >
                    {tag}
                  </button>
                ))}
              </div>
              <time dateTime={note.updated_at}>{formatTime(note.updated_at)}</time>
            </div>
          </article>
        ))}
      </main>
    </div>
  )
}
