import type { NavCategory } from '../types'
import { LinkCard } from './LinkCard'

type Props = {
  category: NavCategory
}

export function CategorySection({ category }: Props) {
  return (
    <section className="category">
      <header className="category__header">
        <h2 className="category__title">{category.name}</h2>
        <p className="category__desc">{category.description}</p>
      </header>
      <div className="category__grid">
        {category.links.map((link) => (
          <LinkCard key={link.id} link={link} />
        ))}
      </div>
    </section>
  )
}
