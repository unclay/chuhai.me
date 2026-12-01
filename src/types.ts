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
