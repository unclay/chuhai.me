import { useEffect, useState } from 'react'
import { CategorySection } from '../components/CategorySection'
import { SetupBanner } from '../components/SetupBanner'
import { SiteHeader } from '../components/SiteHeader'
import { api } from '../lib/api'
import type { NavCategory } from '../types'

export function Home() {
  const [categories, setCategories] = useState<NavCategory[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [adminConfigured, setAdminConfigured] = useState(true)
  const [dbConfigured, setDbConfigured] = useState(true)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [status, data] = await Promise.all([api.getStatus(), api.getNav().catch(() => null)])
        if (cancelled) return
        setAdminConfigured(status.adminConfigured)
        setDbConfigured(status.dbConfigured)
        if (data) setCategories(data.categories)
        else if (!status.dbConfigured) setError('数据库未就绪')
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '加载失败')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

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
