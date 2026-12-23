async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `请求失败 (${res.status})`)
  }
  return data as T
}

export const api = {
  getStatus: () =>
    request<{ adminConfigured: boolean; dbConfigured: boolean; mcp?: boolean }>('/api/status'),
  getNav: () => request<{ categories: import('../types').NavCategory[] }>('/api/nav'),
  me: () =>
    request<{ authenticated: boolean; adminConfigured?: boolean }>('/api/admin/me'),
  login: (password: string) =>
    request<{ ok: boolean }>('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  logout: () => request<{ ok: boolean }>('/api/admin/logout', { method: 'POST' }),
  listCategories: () =>
    request<{ categories: import('../types').Category[] }>('/api/admin/categories'),
  createCategory: (body: { name: string; description: string; sort_order: number }) =>
    request<{ category: import('../types').Category }>('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateCategory: (id: number, body: { name: string; description: string; sort_order: number }) =>
    request<{ category: import('../types').Category }>(`/api/admin/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteCategory: (id: number) =>
    request<{ ok: boolean }>(`/api/admin/categories/${id}`, { method: 'DELETE' }),
  listLinks: () => request<{ links: import('../types').LinkItem[] }>('/api/admin/links'),
  createLink: (body: {
    category_id: number
    name: string
    description: string
    url: string
    icon: string
    sort_order: number
  }) =>
    request<{ link: import('../types').LinkItem }>('/api/admin/links', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateLink: (
    id: number,
    body: {
      category_id: number
      name: string
      description: string
      url: string
      icon: string
      sort_order: number
    },
  ) =>
    request<{ link: import('../types').LinkItem }>(`/api/admin/links/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteLink: (id: number) =>
    request<{ ok: boolean }>(`/api/admin/links/${id}`, { method: 'DELETE' }),
  getNotes: (tag?: string) =>
    request<{ notes: import('../types').NoteItem[]; tags: import('../types').TagCount[] }>(
      tag ? `/api/notes?tag=${encodeURIComponent(tag)}` : '/api/notes',
    ),
  listNotes: (tag?: string) =>
    request<{ notes: import('../types').NoteItem[]; tags: import('../types').TagCount[] }>(
      tag ? `/api/admin/notes?tag=${encodeURIComponent(tag)}` : '/api/admin/notes',
    ),
  createNote: (body: { content: string; tags: string[] }) =>
    request<{ note: import('../types').NoteItem }>('/api/admin/notes', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateNote: (id: number, body: { content: string; tags: string[] }) =>
    request<{ note: import('../types').NoteItem }>(`/api/admin/notes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteNote: (id: number) =>
    request<{ ok: boolean }>(`/api/admin/notes/${id}`, { method: 'DELETE' }),
  listProjects: () =>
    request<{
      projects: import('../types').ProjectItem[]
      mcp_path: string
      api_path: string
    }>('/api/admin/projects'),
  createProject: (body: { name: string; slug?: string }) =>
    request<{ project: import('../types').ProjectItem }>('/api/admin/projects', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateProject: (id: number, body: { name: string; slug?: string }) =>
    request<{ project: import('../types').ProjectItem }>(`/api/admin/projects/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  rotateProjectToken: (id: number) =>
    request<{ project: import('../types').ProjectItem }>(`/api/admin/projects/${id}/rotate-token`, {
      method: 'POST',
    }),
  deleteProject: (id: number) =>
    request<{ ok: boolean }>(`/api/admin/projects/${id}`, { method: 'DELETE' }),
  listCollections: () =>
    request<{ collections: import('../types').CollectionItem[] }>('/api/admin/collections'),
  getCollection: (name: string) =>
    request<{
      collection: import('../types').CollectionItem
      records: import('../types').CollectionRecord[]
    }>(`/api/admin/collections/${encodeURIComponent(name)}`),
  deleteCollection: (name: string) =>
    request<{ ok: boolean }>(`/api/admin/collections/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    }),
  deleteCollectionRecord: (name: string, id: number) =>
    request<{ ok: boolean }>(`/api/admin/collections/${encodeURIComponent(name)}/records/${id}`, {
      method: 'DELETE',
    }),
}
