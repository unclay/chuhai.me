export type Env = {
  DB?: D1Database
  ASSETS: Fetcher
  ADMIN_PASSWORD?: string
  ADMIN_SECRET?: string
}

export type CategoryRow = {
  id: number
  name: string
  description: string
  sort_order: number
}

export type LinkRow = {
  id: number
  category_id: number
  name: string
  description: string
  url: string
  icon: string
  sort_order: number
}

export type NoteRow = {
  id: number
  content: string
  created_at: string
  updated_at: string
}

export type TagRow = {
  id: number
  name: string
}
