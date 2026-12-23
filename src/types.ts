export type NavLink = {
  id: number
  category_id: number
  name: string
  description: string
  url: string
  icon: string
  sort_order: number
}

export type NavCategory = {
  id: number
  name: string
  description: string
  sort_order: number
  links: NavLink[]
}

export type Category = {
  id: number
  name: string
  description: string
  sort_order: number
}

export type LinkItem = NavLink

export type NoteItem = {
  id: number
  content: string
  created_at: string
  updated_at: string
  tags: string[]
}

export type TagCount = {
  id: number
  name: string
  count: number
}

export type ProjectItem = {
  id: number
  name: string
  slug: string
  is_default: boolean
  token: string | null
  token_prefix: string
  created_at: string
}

export type CollectionField = {
  name: string
  type: string
  required?: boolean
  options?: string[]
  description?: string
}

export type CollectionItem = {
  id: number
  name: string
  title: string
  schema: { fields: CollectionField[] }
  created_at: string
  updated_at: string
}

export type CollectionRecord = {
  id: number
  collection: string
  data: Record<string, unknown>
  created_at: string
  updated_at: string
}
