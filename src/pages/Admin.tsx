import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { SetupBanner } from '../components/SetupBanner'
import { api } from '../lib/api'
import { ICON_OPTIONS, resolveIcon } from '../lib/icons'
import type { Category, LinkItem, NoteItem, TagCount } from '../types'

type CatForm = {
  id?: number
  name: string
  description: string
  sort_order: number
}

type LinkForm = {
  id?: number
  category_id: number
  name: string
  description: string
  url: string
  icon: string
  sort_order: number
}

type NoteForm = {
  id?: number
  content: string
  tagsText: string
}

const emptyCat = (): CatForm => ({ name: '', description: '', sort_order: 0 })
const emptyLink = (categoryId = 0): LinkForm => ({
  category_id: categoryId,
  name: '',
  description: '',
  url: '',
  icon: 'link',
  sort_order: 0,
})
const emptyNote = (): NoteForm => ({ content: '', tagsText: '' })

function parseTagsText(value: string) {
  return [...new Set(value.split(/[,，\s]+/).map((item) => item.trim()).filter(Boolean))]
}

export function Admin() {
  const [checking, setChecking] = useState(true)
  const [adminConfigured, setAdminConfigured] = useState(true)
  const [dbConfigured, setDbConfigured] = useState(true)
  const [authed, setAuthed] = useState(false)
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [categories, setCategories] = useState<Category[]>([])
  const [links, setLinks] = useState<LinkItem[]>([])
  const [notes, setNotes] = useState<NoteItem[]>([])
  const [noteTags, setNoteTags] = useState<TagCount[]>([])
  const [catForm, setCatForm] = useState<CatForm>(emptyCat())
  const [linkForm, setLinkForm] = useState<LinkForm>(emptyLink())
  const [noteForm, setNoteForm] = useState<NoteForm>(emptyNote())
  const [message, setMessage] = useState('')
  const [tab, setTab] = useState<'notes' | 'links' | 'categories'>('notes')
  const [linkCategoryFilter, setLinkCategoryFilter] = useState<number | 'all'>('all')
  const [noteTagFilter, setNoteTagFilter] = useState<string | 'all'>('all')

  async function refreshData() {
    const tag = noteTagFilter === 'all' ? undefined : noteTagFilter
    const [cats, linkData, noteData] = await Promise.all([
      api.listCategories(),
      api.listLinks(),
      api.listNotes(tag),
    ])
    setCategories(cats.categories)
    setLinks(linkData.links)
    setNotes(noteData.notes)
    setNoteTags(noteData.tags)
    if (!linkForm.category_id && cats.categories[0]) {
      setLinkForm((prev) => ({ ...prev, category_id: cats.categories[0].id }))
    }
  }

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const status = await api.getStatus()
        if (cancelled) return
        setAdminConfigured(status.adminConfigured)
        setDbConfigured(status.dbConfigured)
        if (!status.adminConfigured) {
          setAuthed(false)
          return
        }
        const me = await api.me()
        if (cancelled) return
        setAuthed(me.authenticated)
        if (me.authenticated) await refreshData()
      } catch {
        if (!cancelled) {
          setAuthed(false)
          setAdminConfigured(false)
        }
      } finally {
        if (!cancelled) setChecking(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  async function handleLogin(e: FormEvent) {
    e.preventDefault()
    setLoginError('')
    try {
      await api.login(password)
      setAuthed(true)
      setPassword('')
      await refreshData()
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : '登录失败')
    }
  }

  async function handleLogout() {
    await api.logout()
    setAuthed(false)
    setCategories([])
    setLinks([])
    setNotes([])
    setNoteTags([])
  }

  async function saveNote(e: FormEvent) {
    e.preventDefault()
    setMessage('')
    try {
      const payload = {
        content: noteForm.content,
        tags: parseTagsText(noteForm.tagsText),
      }
      if (noteForm.id) {
        await api.updateNote(noteForm.id, payload)
      } else {
        await api.createNote(payload)
      }
      setNoteForm(emptyNote())
      setMessage('便签已保存')
      await refreshData()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '保存失败')
    }
  }

  async function removeNote(id: number) {
    if (!confirm('确认删除这条便签？')) return
    setMessage('')
    try {
      await api.deleteNote(id)
      if (noteForm.id === id) setNoteForm(emptyNote())
      setMessage('便签已删除')
      await refreshData()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '删除失败')
    }
  }

  async function saveCategory(e: FormEvent) {
    e.preventDefault()
    setMessage('')
    try {
      if (catForm.id) {
        await api.updateCategory(catForm.id, {
          name: catForm.name,
          description: catForm.description,
          sort_order: Number(catForm.sort_order) || 0,
        })
      } else {
        await api.createCategory({
          name: catForm.name,
          description: catForm.description,
          sort_order: Number(catForm.sort_order) || 0,
        })
      }
      setCatForm(emptyCat())
      setMessage('分类已保存')
      await refreshData()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '保存失败')
    }
  }

  async function removeCategory(id: number) {
    if (!confirm('删除分类会同时删除其下所有链接，确认？')) return
    setMessage('')
    try {
      await api.deleteCategory(id)
      if (catForm.id === id) setCatForm(emptyCat())
      setMessage('分类已删除')
      await refreshData()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '删除失败')
    }
  }

  async function saveLink(e: FormEvent) {
    e.preventDefault()
    setMessage('')
    try {
      const payload = {
        category_id: Number(linkForm.category_id),
        name: linkForm.name,
        description: linkForm.description,
        url: linkForm.url,
        icon: linkForm.icon,
        sort_order: Number(linkForm.sort_order) || 0,
      }
      if (linkForm.id) {
        await api.updateLink(linkForm.id, payload)
      } else {
        await api.createLink(payload)
      }
      setLinkForm(emptyLink(categories[0]?.id ?? 0))
      setMessage('链接已保存')
      await refreshData()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '保存失败')
    }
  }

  async function removeLink(id: number) {
    if (!confirm('确认删除该链接？')) return
    setMessage('')
    try {
      await api.deleteLink(id)
      if (linkForm.id === id) setLinkForm(emptyLink(categories[0]?.id ?? 0))
      setMessage('链接已删除')
      await refreshData()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '删除失败')
    }
  }

  if (checking) {
    return (
      <div className="page admin">
        <p className="state-msg">校验登录状态…</p>
      </div>
    )
  }

  if (!adminConfigured || !dbConfigured) {
    return (
      <div className="page admin">
        <header className="admin-top">
          <div>
            <Link className="admin-back" to="/">
              ← 返回前台
            </Link>
            <h1>后台管理</h1>
          </div>
        </header>
        <SetupBanner adminConfigured={adminConfigured} dbConfigured={dbConfigured} />
        <div className="setup-card">
          <h2>配置完成后才能使用后台</h2>
          <ol>
            <li>打开 Cloudflare 对应项目</li>
            <li>
              进入 <code>Settings → Variables and Secrets</code>
            </li>
            <li>
              添加 <code>ADMIN_PASSWORD</code>（登录密码）和 <code>ADMIN_SECRET</code>
              （随机长字符串）
            </li>
            <li>保存后重新部署，再刷新本页</li>
          </ol>
        </div>
      </div>
    )
  }

  if (!authed) {
    return (
      <div className="page admin">
        <header className="admin-top">
          <Link className="admin-back" to="/">
            ← 返回前台
          </Link>
          <h1>后台登录</h1>
        </header>
        <form className="admin-login" onSubmit={handleLogin}>
          <label>
            管理密码
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              required
            />
          </label>
          {loginError && <p className="state-msg state-msg--error">{loginError}</p>}
          <button type="submit">登录</button>
        </form>
      </div>
    )
  }

  const PreviewIcon = resolveIcon(linkForm.icon)

  return (
    <div className="page admin">
      <header className="admin-top">
        <div>
          <Link className="admin-back" to="/">
            ← 返回前台
          </Link>
          <h1>后台管理</h1>
        </div>
        <button type="button" className="btn-ghost" onClick={handleLogout}>
          退出登录
        </button>
      </header>

      {message && <p className="admin-toast">{message}</p>}

      <div className="admin-tabs">
        <button
          type="button"
          className={tab === 'notes' ? 'is-active' : ''}
          onClick={() => setTab('notes')}
        >
          便签
        </button>
        <button
          type="button"
          className={tab === 'links' ? 'is-active' : ''}
          onClick={() => setTab('links')}
        >
          链接
        </button>
        <button
          type="button"
          className={tab === 'categories' ? 'is-active' : ''}
          onClick={() => setTab('categories')}
        >
          分类
        </button>
      </div>

      {tab === 'notes' && (
        <div className="admin-panel">
          <form className="admin-form" onSubmit={saveNote}>
            <h2>{noteForm.id ? '编辑便签' : '新增便签'}</h2>
            <label>
              内容
              <textarea
                rows={5}
                value={noteForm.content}
                onChange={(e) => setNoteForm({ ...noteForm, content: e.target.value })}
                required
                placeholder="随手记一点碎碎念…"
              />
            </label>
            <label>
              标签
              <input
                value={noteForm.tagsText}
                onChange={(e) => setNoteForm({ ...noteForm, tagsText: e.target.value })}
                placeholder="多个标签用逗号或空格分隔，如：SEO 域名"
              />
            </label>
            {noteTags.length > 0 && (
              <div className="tag-cloud tag-cloud--admin">
                {noteTags.map((tag) => (
                  <button
                    key={tag.id}
                    type="button"
                    className="tag-pill tag-pill--sm"
                    onClick={() => {
                      const current = parseTagsText(noteForm.tagsText)
                      if (current.includes(tag.name)) return
                      setNoteForm({
                        ...noteForm,
                        tagsText: [...current, tag.name].join(' '),
                      })
                    }}
                  >
                    + {tag.name}
                  </button>
                ))}
              </div>
            )}
            <div className="admin-form__actions">
              <button type="submit">保存</button>
              {noteForm.id && (
                <button type="button" className="btn-ghost" onClick={() => setNoteForm(emptyNote())}>
                  取消编辑
                </button>
              )}
            </div>
          </form>

          <div className="admin-list-toolbar">
            <label>
              按标签筛选
              <select
                value={noteTagFilter}
                onChange={async (e) => {
                  const value = e.target.value === 'all' ? 'all' : e.target.value
                  setNoteTagFilter(value)
                  const data = await api.listNotes(value === 'all' ? undefined : value)
                  setNotes(data.notes)
                  setNoteTags(data.tags)
                }}
              >
                <option value="all">全部</option>
                {noteTags.map((tag) => (
                  <option key={tag.id} value={tag.name}>
                    {tag.name} ({tag.count})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="notes-admin-list">
            {notes.map((note) => (
              <article key={note.id} className="note-card note-card--admin">
                <p className="note-card__content">{note.content}</p>
                <div className="note-card__meta">
                  <div className="note-card__tags">
                    {note.tags.map((tag) => (
                      <span key={tag} className="tag-pill tag-pill--sm">
                        {tag}
                      </span>
                    ))}
                  </div>
                  <div className="admin-table__actions">
                    <button
                      type="button"
                      onClick={() =>
                        setNoteForm({
                          id: note.id,
                          content: note.content,
                          tagsText: note.tags.join(' '),
                        })
                      }
                    >
                      编辑
                    </button>
                    <button type="button" className="btn-danger" onClick={() => removeNote(note.id)}>
                      删除
                    </button>
                  </div>
                </div>
              </article>
            ))}
            {notes.length === 0 && <p className="state-msg">暂无便签</p>}
          </div>
        </div>
      )}

      {tab === 'categories' && (
        <div className="admin-panel">
          <form className="admin-form" onSubmit={saveCategory}>
            <h2>{catForm.id ? '编辑分类' : '新增分类'}</h2>
            <label>
              名称
              <input
                value={catForm.name}
                onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                required
              />
            </label>
            <label>
              描述
              <input
                value={catForm.description}
                onChange={(e) => setCatForm({ ...catForm, description: e.target.value })}
              />
            </label>
            <label>
              排序
              <input
                type="number"
                value={catForm.sort_order}
                onChange={(e) => setCatForm({ ...catForm, sort_order: Number(e.target.value) })}
              />
            </label>
            <div className="admin-form__actions">
              <button type="submit">保存</button>
              {catForm.id && (
                <button type="button" className="btn-ghost" onClick={() => setCatForm(emptyCat())}>
                  取消编辑
                </button>
              )}
            </div>
          </form>

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>排序</th>
                  <th>名称</th>
                  <th>描述</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {categories.map((cat) => (
                  <tr key={cat.id}>
                    <td>{cat.sort_order}</td>
                    <td>{cat.name}</td>
                    <td>{cat.description}</td>
                    <td className="admin-table__actions">
                      <button type="button" onClick={() => setCatForm(cat)}>
                        编辑
                      </button>
                      <button type="button" className="btn-danger" onClick={() => removeCategory(cat.id)}>
                        删除
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'links' && (
        <div className="admin-panel">
          <form className="admin-form" onSubmit={saveLink}>
            <h2>{linkForm.id ? '编辑链接' : '新增链接'}</h2>
            <label>
              分类
              <select
                value={linkForm.category_id}
                onChange={(e) => setLinkForm({ ...linkForm, category_id: Number(e.target.value) })}
                required
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              名称
              <input
                value={linkForm.name}
                onChange={(e) => setLinkForm({ ...linkForm, name: e.target.value })}
                required
              />
            </label>
            <label>
              描述
              <input
                value={linkForm.description}
                onChange={(e) => setLinkForm({ ...linkForm, description: e.target.value })}
              />
            </label>
            <label>
              URL
              <input
                value={linkForm.url}
                onChange={(e) => setLinkForm({ ...linkForm, url: e.target.value })}
                required
              />
            </label>
            <div className="icon-field">
              <div className="icon-field__label">
                Icon（lucide）
                <span className="icon-field__current">
                  已选：<PreviewIcon size={16} /> {linkForm.icon}
                </span>
              </div>
              <div className="icon-picker" role="listbox" aria-label="选择图标">
                {ICON_OPTIONS.map((name) => {
                  const Icon = resolveIcon(name)
                  const selected = linkForm.icon === name
                  return (
                    <button
                      key={name}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={`icon-picker__item${selected ? ' is-selected' : ''}`}
                      onClick={() => setLinkForm({ ...linkForm, icon: name })}
                      title={name}
                    >
                      <Icon size={20} strokeWidth={1.75} />
                      <span>{name}</span>
                    </button>
                  )
                })}
              </div>
            </div>
            <label>
              排序
              <input
                type="number"
                value={linkForm.sort_order}
                onChange={(e) => setLinkForm({ ...linkForm, sort_order: Number(e.target.value) })}
              />
            </label>
            <div className="admin-form__actions">
              <button type="submit">保存</button>
              {linkForm.id && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setLinkForm(emptyLink(categories[0]?.id ?? 0))}
                >
                  取消编辑
                </button>
              )}
            </div>
          </form>

          <div className="admin-list-toolbar">
            <label>
              按分类筛选
              <select
                value={linkCategoryFilter === 'all' ? 'all' : String(linkCategoryFilter)}
                onChange={(e) => {
                  const value = e.target.value
                  setLinkCategoryFilter(value === 'all' ? 'all' : Number(value))
                }}
              >
                <option value="all">全部</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>排序</th>
                  <th>Icon</th>
                  <th>名称</th>
                  <th>分类</th>
                  <th>URL</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {links
                  .filter(
                    (item) =>
                      linkCategoryFilter === 'all' || item.category_id === linkCategoryFilter,
                  )
                  .map((item) => {
                    const Icon = resolveIcon(item.icon)
                    const catName = categories.find((c) => c.id === item.category_id)?.name ?? '-'
                    return (
                      <tr key={item.id}>
                        <td>{item.sort_order}</td>
                        <td>
                          <Icon size={18} />
                        </td>
                        <td>{item.name}</td>
                        <td>{catName}</td>
                        <td className="admin-table__url">{item.url}</td>
                        <td className="admin-table__actions">
                          <button type="button" onClick={() => setLinkForm(item)}>
                            编辑
                          </button>
                          <button
                            type="button"
                            className="btn-danger"
                            onClick={() => removeLink(item.id)}
                          >
                            删除
                          </button>
                        </td>
                      </tr>
                    )
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
