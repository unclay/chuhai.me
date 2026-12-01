import { Link, NavLink } from 'react-router-dom'

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="site-brand">
        <span className="site-brand__mark" aria-hidden />
        <Link to="/" className="site-brand__name">
          出海漂流
        </Link>
      </div>
      <nav className="site-nav">
        <NavLink to="/" end className={({ isActive }) => (isActive ? 'is-active' : undefined)}>
          导航
        </NavLink>
        <NavLink to="/notes" className={({ isActive }) => (isActive ? 'is-active' : undefined)}>
          便签
        </NavLink>
        <Link className="admin-entry" to="/admin">
          后台
        </Link>
      </nav>
    </header>
  )
}
