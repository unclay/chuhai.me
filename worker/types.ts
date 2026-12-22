export type Env = {
  DB?: D1Database
  ASSETS: Fetcher
  ADMIN_PASSWORD?: string
  ADMIN_SECRET?: string
}

export type ProjectRow = {
  id: number
  name: string
  slug: string
  token_hash: string
  token_prefix: string
  token_cipher: string
  is_default: number
  created_at: string
}

export type ProjectPublic = {
  id: number
  name: string
  slug: string
  is_default: boolean
  token: string | null
  token_prefix: string
  created_at: string
}

export type CategoryRow = {
  id: number
  project_id: number
  name: string
  description: string
  sort_order: number
}

export type LinkRow = {
  id: number
  project_id: number
  category_id: number
  name: string
  description: string
  url: string
  icon: string
  sort_order: number
}

export type NoteRow = {
  id: number
  project_id: number
  content: string
  created_at: string
  updated_at: string
}

export type TagRow = {
  id: number
  project_id: number
  name: string
}

export class StoreError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}
