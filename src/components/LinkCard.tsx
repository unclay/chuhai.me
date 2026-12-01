import { resolveIcon } from '../lib/icons'
import type { NavLink } from '../types'

type Props = {
  link: NavLink
}

export function LinkCard({ link }: Props) {
  const Icon = resolveIcon(link.icon)

  return (
    <a className="link-card" href={link.url} target="_blank" rel="noreferrer noopener">
      <div className="link-card__head">
        <span className="link-card__icon" aria-hidden>
          <Icon size={22} strokeWidth={1.75} />
        </span>
        <h3 className="link-card__title">{link.name}</h3>
      </div>
      <p className="link-card__desc">{link.description}</p>
    </a>
  )
}
