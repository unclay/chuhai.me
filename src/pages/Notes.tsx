import { useEffect, useMemo, useState } from 'react'
import { SetupBanner } from '../components/SetupBanner'
import { SiteHeader } from '../components/SiteHeader'
import { api } from '../lib/api'
import {
  readNotesCache,
  readStatusCache,
  runWhenIdle,
  writeLocal,
} from '../lib/localData'
import type { NoteItem, TagCount } from '../types'

function formatTime(value: string) {
  return value.replace('T', ' ').slice(0, 16)
}

export function Notes() {
  const [cachedNotes] = useState(() => readNotesCache())
  const [cachedStatus] = useState(() => readStatusCache())
  const [notes, setNotes] = useState<NoteItem[]>(cachedNotes?.notes ?? [])
  const [tags, setTags] = useState<TagCount[]>(cachedNotes?.tags ?? [])
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const [loading, setLoading] = useState(!cachedNotes)
  const [error, setError] = useState('')
  const [adminConfigured, setAdminConfigured] = useState(cachedStatus?.adminConfigured ?? true)
  const [dbConfigured, setDbConfigured] = useState(cachedStatus?.dbConfigured ?? true)

  const visibleNotes = useMemo(
    () => (activeTag ? notes.filter((note) => note.tags.includes(activeTag)) : notes),
    [activeTag, notes],
  )

  useEffect(() => {
    let cancelled = false

    function applyCache() {
      const cached = readNotesCache()
      const status = readStatusCache()
      if (cached) {
        setNotes(cached.notes)
        setTags(cached.tags)
        setLoading(false)
      }
      if (status) {
        setAdminConfigured(status.adminConfigured)
        setDbConfigured(status.dbConfigured)
      }
    }

    async function refresh() {
      try {
        const [status, data] = await Promise.all([api.getStatus(), api.getNotes()])
        if (cancelled) return
        writeLocal('status', status)
        writeLocal('notes', data)
        setAdminConfigured(status.adminConfigured)
        setDbConfigured(status.dbConfigured)
        setNotes(data.notes)
        setTags(data.tags)
        setError('')
      } catch (err) {
        if (!cancelled) {
          if (!readNotesCache()) {
            setAdminConfigured(false)
            setError(err instanceof Error ? err.message : '加载失败')
          }
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    window.addEventListener('chuhai:local-updated', applyCache)

    let cancelIdle: (() => void) | undefined
    if (cachedNotes) {
      cancelIdle = runWhenIdle(() => {
        void refresh()
      })
    } else {
      void refresh()
    }

    return () => {
      cancelled = true
      cancelIdle?.()
      window.removeEventListener('chuhai:local-updated', applyCache)
    }
  }, [cachedNotes])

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
        {!loading && !error && visibleNotes.length === 0 && (
          <p className="state-msg">还没有便签，去后台随手记一条吧。</p>
        )}
        {visibleNotes.map((note) => (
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
