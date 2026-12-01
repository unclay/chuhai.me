import { useEffect, useState } from 'react'
import { CategorySection } from '../components/CategorySection'
import { SiteHeader } from '../components/SiteHeader'
import { api } from '../lib/api'
import type { NavCategory } from '../types'

export function Home() {
  const [categories, setCategories] = useState<NavCategory[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const data = await api.getNav()
        if (!cancelled) setCategories(data.categories)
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

      <main className="home__main">
        {loading && <p className="state-msg">加载中…</p>}
        {error && <p className="state-msg state-msg--error">{error}</p>}
        {!loading && !error && categories.length === 0 && (
          <p className="state-msg">暂无内容，请先到后台添加分类和链接。</p>
        )}
        {categories.map((category) => (
          <CategorySection key={category.id} category={category} />
        ))}
      </main>
    </div>
  )
}
