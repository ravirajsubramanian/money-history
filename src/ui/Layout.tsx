import { Link, NavLink, Outlet } from 'react-router-dom'

export const Layout = () => (
  <div className="app">
    <header className="app-header">
      <Link to="/" className="app-logo">
        💰 Money History
      </Link>
      <nav className="app-nav">
        <NavLink
          to="/"
          className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
        >
          Home
        </NavLink>
        <NavLink
          to="/cash-flow"
          className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
        >
          Cash Flow
        </NavLink>
        <NavLink
          to="/accounts"
          className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
        >
          Accounts
        </NavLink>
        <NavLink
          to="/investments"
          className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
        >
          Investments &amp; Debts
        </NavLink>
        <NavLink
          to="/reports"
          className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
        >
          Reports
        </NavLink>
        <NavLink
          to="/tax"
          className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
        >
          Tax
        </NavLink>
      </nav>
    </header>
    <main className="app-main">
      <Outlet />
    </main>
    <footer className="app-footer">
      Personal · data stored locally in your browser
    </footer>
  </div>
)
