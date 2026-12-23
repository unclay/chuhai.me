import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { SetupBanner } from '../components/SetupBanner'
import { api } from '../lib/api'
import { ICON_OPTIONS, resolveIcon } from '../lib/icons'
import type {
  Category,
  CollectionItem,
  CollectionRecord,
  LinkItem,
  NoteItem,
  ProjectItem,
  TagCount,
} from '../types'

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

function mcpUrl(origin: string, mcpPath: string, token: string) {
  return `${origin}${mcpPath}?token=${encodeURIComponent(token)}`
}

function mcpConfigSnippet(origin: string, mcpPath: string, slug: string, token: string) {
  return JSON.stringify(
    {
      mcpServers: {
        [`chuhai-${slug}`]: {
          url: mcpUrl(origin, mcpPath, token),
        },
      },
    },
    null,
    2,
  )
}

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
  const [tab, setTab] = useState<'notes' | 'links' | 'categories' | 'collections' | 'projects'>('notes')
  const [collections, setCollections] = useState<CollectionItem[]>([])
  const [activeCollection, setActiveCollection] = useState<string>('')
  const [collectionRecords, setCollectionRecords] = useState<CollectionRecord[]>([])
  const [projects, setProjects] = useState<ProjectItem[]>([])
  const [mcpPath, setMcpPath] = useState('/mcp')
  const [apiPath, setApiPath] = useState('/api/v1')
  const [projectForm, setProjectForm] = useState({ name: '', slug: '' })
  const [linkCategoryFilter, setLinkCategoryFilter] = useState<number | 'all'>('all')
  const [noteTagFilter, setNoteTagFilter] = useState<string | 'all'>('all')

  async function refreshData() {
    const tag = noteTagFilter === 'all' ? undefined : noteTagFilter
    const [cats, linkData, noteData, projectData, collectionData] = await Promise.all([
      api.listCategories(),
      api.listLinks(),
      api.listNotes(tag),
      api.listProjects(),
      api.listCollections(),
    ])
    setCategories(cats.categories)
    setLinks(linkData.links)
    setNotes(noteData.notes)
    setNoteTags(noteData.tags)
    setProjects(projectData.projects)
    setCollections(collectionData.collections)
    const nextCollection =
      activeCollection && collectionData.collections.some((item) => item.name === activeCollection)
        ? activeCollection
        : collectionData.collections[0]?.name ?? ''
    setActiveCollection(nextCollection)
    if (nextCollection) {
      const detail = await api.getCollection(nextCollection)
      setCollectionRecords(detail.records)
    } else {
      setCollectionRecords([])
    }
    setMcpPath(projectData.mcp_path)
    setApiPath(projectData.api_path)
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
    setProjects([])
    setCollections([])
    setActiveCollection('')
    setCollectionRecords([])
  }

  async function openCollection(name: string) {
    setActiveCollection(name)
    const detail = await api.getCollection(name)
    setCollectionRecords(detail.records)
  }

  async function removeCollection(name: string) {
    if (!confirm(`删除集合 ${name} 会同时删除其中全部记录，确认？`)) return
    setMessage('')
    try {
      await api.deleteCollection(name)
      setMessage('集合已删除')
      await refreshData()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '删除失败')
    }
  }

  async function removeCollectionRecord(id: number) {
    if (!activeCollection || !confirm('确认删除这条记录？')) return
    setMessage('')
    try {
      await api.deleteCollectionRecord(activeCollection, id)
      setMessage('记录已删除')
      await openCollection(activeCollection)
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '删除失败')
    }
  }

  async function copyText(value: string, okMessage: string) {
    try {
      await navigator.clipboard.writeText(value)
      setMessage(okMessage)
      return
    } catch {
      // 部分环境禁用 clipboard API，改用选中复制
    }
    const helper = document.createElement('textarea')
    helper.value = value
    helper.setAttribute('readonly', '')
    helper.style.position = 'fixed'
    helper.style.left = '-9999px'
    document.body.appendChild(helper)
    helper.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(helper)
    setMessage(ok ? okMessage : '复制失败，请手动选择文本')
  }

  async function saveProject(e: FormEvent) {
    e.preventDefault()
    setMessage('')
    try {
      const data = await api.createProject({
        name: projectForm.name,
        slug: projectForm.slug || undefined,
      })
      setProjectForm({ name: '', slug: '' })
      setMessage(
        data.project.token
          ? `项目已创建，MCP 地址：${mcpUrl(window.location.origin, mcpPath, data.project.token)}`
          : '项目已创建',
      )
      await refreshData()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '保存失败')
    }
  }

  async function rotateToken(id: number) {
    if (!confirm('轮换后旧 Token 立即失效，确认？')) return
    setMessage('')
    try {
      const data = await api.rotateProjectToken(id)
      setMessage(
        data.project.token
          ? `Token 已轮换，MCP 地址：${mcpUrl(window.location.origin, mcpPath, data.project.token)}`
          : 'Token 已轮换',
      )
      await refreshData()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '轮换失败')
    }
  }

  async function removeProject(id: number) {
    if (!confirm('删除项目会同时删除其导航和便签数据，确认？')) return
    setMessage('')
    try {
      await api.deleteProject(id)
      setMessage('项目已删除')
      await refreshData()
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '删除失败')
    }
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
            <li>建议加成 Secrets，保存后重新部署，再刷新本页</li>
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
        <button
          type="button"
          className={tab === 'collections' ? 'is-active' : ''}
          onClick={() => setTab('collections')}
        >
          集合
        </button>
        <button
          type="button"
          className={tab === 'projects' ? 'is-active' : ''}
          onClick={() => setTab('projects')}
        >
          MCP 项目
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

      {tab === 'collections' && (
        <div className="admin-panel">
          <div className="mcp-help">
            <h2>动态集合</h2>
            <p>
              这里显示默认项目里由 MCP 或接口创建的集合，例如待办表。新建和改数据建议直接用 MCP。
            </p>
          </div>

          {collections.length === 0 && <p className="state-msg">还没有集合。可以用 MCP 调用 create_collection 创建。</p>}

          {collections.length > 0 && (
            <div className="collection-layout">
              <div className="collection-list">
                {collections.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`collection-list__item${activeCollection === item.name ? ' is-active' : ''}`}
                    onClick={() => openCollection(item.name)}
                  >
                    <strong>{item.title}</strong>
                    <span>{item.name}</span>
                  </button>
                ))}
              </div>

              {activeCollection && (
                <div className="collection-detail">
                  <div className="project-card__head">
                    <div>
                      <h3>{collections.find((item) => item.name === activeCollection)?.title}</h3>
                      <p>
                        字段：
                        {collections
                          .find((item) => item.name === activeCollection)
                          ?.schema.fields.map((field) => field.name)
                          .join('、') || '-'}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn-danger"
                      onClick={() => removeCollection(activeCollection)}
                    >
                      删除集合
                    </button>
                  </div>

                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>ID</th>
                          <th>数据</th>
                          <th>更新时间</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {collectionRecords.map((record) => (
                          <tr key={record.id}>
                            <td>{record.id}</td>
                            <td>
                              <code className="collection-json">{JSON.stringify(record.data)}</code>
                            </td>
                            <td>{record.updated_at.replace('T', ' ').slice(0, 16)}</td>
                            <td className="admin-table__actions">
                              <button
                                type="button"
                                className="btn-danger"
                                onClick={() => removeCollectionRecord(record.id)}
                              >
                                删除
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {collectionRecords.length === 0 && <p className="state-msg">这个集合还没有记录</p>}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'projects' && (
        <div className="admin-panel">
          <div className="mcp-help">
            <h2>MCP 项目管理</h2>
            <p>
              内置导航站继续走公开接口，读写默认项目。每个项目有自己的 MCP 地址，Token
              已经拼在 URL 后面，复制即可接入。HTTP 接口默认用 Header 传 Token，特殊情况再用{' '}
              <code>?token=</code>。
            </p>
            <p>
              MCP 入口：<code>{`${window.location.origin}${mcpPath}?token=项目Token`}</code>
            </p>
          </div>

          <form className="admin-form" onSubmit={saveProject}>
            <h2>新增 MCP 项目</h2>
            <label>
              名称
              <input
                value={projectForm.name}
                onChange={(e) => setProjectForm({ ...projectForm, name: e.target.value })}
                required
              />
            </label>
            <label>
              slug（可选，英文标识）
              <input
                value={projectForm.slug}
                onChange={(e) => setProjectForm({ ...projectForm, slug: e.target.value })}
                placeholder="例如 other-site"
              />
            </label>
            <div className="admin-form__actions">
              <button type="submit">创建并生成 MCP 地址</button>
            </div>
          </form>

          <div className="project-list">
            {projects.map((project) => {
              const token = project.token
              const origin = window.location.origin
              const fullMcpUrl = token ? mcpUrl(origin, mcpPath, token) : ''
              return (
                <article key={project.id} className="project-card">
                  <div className="project-card__head">
                    <div>
                      <h3>
                        {project.name}
                        {project.is_default && <span className="project-badge">默认 / 本站</span>}
                      </h3>
                      <p>
                        slug: <code>{project.slug}</code>
                      </p>
                    </div>
                    <div className="admin-table__actions">
                      <button type="button" onClick={() => rotateToken(project.id)}>
                        轮换 Token
                      </button>
                      {!project.is_default && (
                        <button
                          type="button"
                          className="btn-danger"
                          onClick={() => removeProject(project.id)}
                        >
                          删除
                        </button>
                      )}
                    </div>
                  </div>
                  <label className="token-field">
                    MCP 地址
                    <div className="token-field__row">
                      <input
                        readOnly
                        value={
                          fullMcpUrl ||
                          `${origin}${mcpPath}?token=${project.token_prefix}…（请轮换后查看完整地址）`
                        }
                      />
                      {fullMcpUrl && (
                        <button
                          type="button"
                          onClick={() => copyText(fullMcpUrl, 'MCP 地址已复制')}
                        >
                          复制
                        </button>
                      )}
                    </div>
                  </label>
                  {token && (
                    <div className="admin-form__actions">
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() => copyText(fullMcpUrl, 'MCP 地址已复制')}
                      >
                        复制 MCP 地址
                      </button>
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() =>
                          copyText(
                            mcpConfigSnippet(origin, mcpPath, project.slug, token),
                            'MCP 配置已复制',
                          )
                        }
                      >
                        复制 MCP 配置
                      </button>
                      <button
                        type="button"
                        className="btn-ghost"
                        onClick={() =>
                          copyText(
                            `curl -H "Authorization: Bearer ${token}" ${origin}${apiPath}/nav`,
                            '接口示例已复制',
                          )
                        }
                      >
                        复制接口示例
                      </button>
                    </div>
                  )}
                </article>
              )
            })}
            {projects.length === 0 && <p className="state-msg">暂无项目</p>}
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
