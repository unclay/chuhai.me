import { useEffect, useState } from 'react'
import { CategorySection } from '../components/CategorySection'
import { SetupBanner } from '../components/SetupBanner'
import { SiteHeader } from '../components/SiteHeader'
import { api } from '../lib/api'
import {
  readNavCache,
  readStatusCache,
  runWhenIdle,
  writeLocal,
} from '../lib/localData'
import type { NavCategory } from '../types'

export function Home() {
  const [cachedNav] = useState(() => readNavCache())
  const [cachedStatus] = useState(() => readStatusCache())
  const [categories, setCategories] = useState<NavCategory[]>(cachedNav ?? [])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(!cachedNav)
  const [adminConfigured, setAdminConfigured] = useState(cachedStatus?.adminConfigured ?? true)
  const [dbConfigured, setDbConfigured] = useState(cachedStatus?.dbConfigured ?? true)

  useEffect(() => {
    let cancelled = false

    function applyCache() {
      const nav = readNavCache()
      const status = readStatusCache()
      if (nav) {
        setCategories(nav)
        setLoading(false)
      }
      if (status) {
        setAdminConfigured(status.adminConfigured)
        setDbConfigured(status.dbConfigured)
      }
    }

    async function refresh() {
      try {
        const [status, data] = await Promise.all([api.getStatus(), api.getNav().catch(() => null)])
        if (cancelled) return
        writeLocal('status', status)
        setAdminConfigured(status.adminConfigured)
        setDbConfigured(status.dbConfigured)
        if (data) {
          writeLocal('nav', data.categories)
          setCategories(data.categories)
          setError('')
        } else if (!status.dbConfigured) {
          setError('数据库未就绪')
        }
      } catch (err) {
        if (!cancelled && !readNavCache()) {
          setError(err instanceof Error ? err.message : '加载失败')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    window.addEventListener('chuhai:local-updated', applyCache)

    let cancelIdle: (() => void) | undefined
    if (cachedNav) {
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
  }, [cachedNav])

  return (
    <div className="page home">
      <SiteHeader />
      <SetupBanner adminConfigured={adminConfigured} dbConfigured={dbConfigured} />

      <main className="home__main">
        {loading && <p className="state-msg">加载中…</p>}
        {error && <p className="state-msg state-msg--error">{error}</p>}
        {!loading && !error && categories.length === 0 && adminConfigured && dbConfigured && (
          <p className="state-msg">暂无内容，请先到后台添加分类和链接。</p>
        )}
        {categories.map((category) => (
          <CategorySection key={category.id} category={category} />
        ))}
      </main>
    </div>
  )
}
