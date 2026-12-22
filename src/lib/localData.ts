import { api } from './api'
import type { NavCategory, NoteItem, TagCount } from '../types'

const PREFIX = 'chuhai.local.v1.'

export type SiteStatus = {
  adminConfigured: boolean
  dbConfigured: boolean
  mcp?: boolean
}

export type NotesCache = {
  notes: NoteItem[]
  tags: TagCount[]
}

type CacheBox<T> = {
  data: T
  updatedAt: number
}

export function readLocal<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CacheBox<T>
    return parsed?.data ?? null
  } catch {
    return null
  }
}

export function writeLocal<T>(key: string, data: T) {
  try {
    const box: CacheBox<T> = { data, updatedAt: Date.now() }
    localStorage.setItem(PREFIX + key, JSON.stringify(box))
  } catch {
    // 隐私模式或配额不足时忽略，页面仍走网络
  }
}

export function runWhenIdle(task: () => void, timeout = 2000) {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(() => task(), { timeout })
    return () => window.cancelIdleCallback(id)
  }
  const id = window.setTimeout(task, 300)
  return () => window.clearTimeout(id)
}

export async function syncPublicData() {
  const [status, nav, notes] = await Promise.all([
    api.getStatus().catch(() => null),
    api.getNav().catch(() => null),
    api.getNotes().catch(() => null),
  ])
  if (status) writeLocal('status', status)
  if (nav) writeLocal('nav', nav.categories)
  if (notes) writeLocal('notes', notes)
  window.dispatchEvent(new Event('chuhai:local-updated'))
  return { status, nav, notes }
}

export function readNavCache() {
  return readLocal<NavCategory[]>('nav')
}

export function readNotesCache() {
  return readLocal<NotesCache>('notes')
}

export function readStatusCache() {
  return readLocal<SiteStatus>('status')
}
