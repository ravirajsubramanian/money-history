import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useRef, type ReactNode } from 'react'
import type { StoreApi } from '../core/useStore'

// Minimal line icons for the nav — one per section, shared stroke style so
// the bar reads uniformly.
const icon = (path: ReactNode) => (
  <svg
    className="nav-icon"
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {path}
  </svg>
)

const ICONS = {
  dashboard: icon(
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </>,
  ),
  cashFlow: icon(
    <>
      <path d="M4 7h13" />
      <path d="M14 4l3 3-3 3" />
      <path d="M20 17H7" />
      <path d="M10 14l-3 3 3 3" />
    </>,
  ),
  accounts: icon(
    <>
      <path d="M3 9l9-6 9 6" />
      <path d="M5 9v10h14V9" />
      <path d="M9 19v-6h6v6" />
    </>,
  ),
  investments: icon(
    <>
      <path d="M3 17l5-5 4 3 6-7" />
      <path d="M15 8h4v4" />
    </>,
  ),
  reports: icon(
    <>
      <path d="M6 2h9l4 4v16H6z" />
      <path d="M14 2v5h5" />
      <path d="M9 13h7M9 17h7" />
    </>,
  ),
  tax: icon(
    <>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M8 8h8M8 12h8M8 16h4" />
    </>,
  ),
  tools: icon(
    <>
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
    </>,
  ),
  diary: icon(
    <>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </>,
  ),
}

const NAV_ITEMS: {
  to: string
  label: string
  short?: string
  icon: ReactNode
}[] = [
  { to: '/', label: 'Dashboard', icon: ICONS.dashboard },
  { to: '/cash-flow', label: 'Cash Flow', icon: ICONS.cashFlow },
  { to: '/accounts', label: 'Accounts', icon: ICONS.accounts },
  {
    to: '/investments',
    label: 'Investments & Debts',
    short: 'Investments',
    icon: ICONS.investments,
  },
  { to: '/reports', label: 'Reports', icon: ICONS.reports },
  { to: '/tax', label: 'Tax', icon: ICONS.tax },
  { to: '/tools', label: 'Tools', icon: ICONS.tools },
  { to: '/diary', label: 'Diary', icon: ICONS.diary },
]

export const Layout = ({ store }: { store: StoreApi }) => {
  const location = useLocation()
  const navRef = useRef<HTMLElement>(null)

  // On narrow screens the nav becomes a scrollable bottom tab bar; keep the
  // active tab scrolled into view so the current section is always visible.
  useEffect(() => {
    const recentre = () => {
      // (jsdom does not implement scrollIntoView; hence the optional call.)
      navRef.current
        ?.querySelector('.nav-link.active')
        ?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
    }
    recentre()
    // Crossing the mobile breakpoint can push the active tab out of view
    // without a route change, so re-run when the breakpoint flips.
    // (jsdom has no matchMedia; hence the guard.)
    if (typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(max-width: 720px)')
    query.addEventListener('change', recentre)
    return () => query.removeEventListener('change', recentre)
  }, [location.pathname])

  return (
    <div className="app">
      <header className="app-header">
        <Link to="/" className="app-logo">
          💰 Money History
        </Link>
        <nav className="app-nav" aria-label="Sections" ref={navRef}>
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              aria-label={item.label}
              className={({ isActive }) =>
                isActive ? 'nav-link active' : 'nav-link'
              }
            >
              {item.icon}
              {item.short ? (
                <>
                  {/* Wide screens show the full label, narrow screens the
                      short one; aria-label keeps the accessible name the
                      full label everywhere. */}
                  <span className="nav-label nav-label-full">
                    {item.label}
                  </span>
                  <span className="nav-label nav-label-short">
                    {item.short}
                  </span>
                </>
              ) : (
                item.label
              )}
            </NavLink>
          ))}
        </nav>
      </header>
    <main className="app-main">
        {/* App-level error banner: a refused operation (e.g. deleting a
          holding a SIP still invests in) sets store.error, which used to
          vanish silently on pages that never rendered it. It clears on the
          next successful operation or when dismissed here. */}
        {store.error && (
          <div className="error-banner app-error-banner" role="alert">
            <span>{store.error}</span>
            <button
              className="icon-btn"
              onClick={store.clearError}
              aria-label="Dismiss error"
            >
              ✕
            </button>
          </div>
        )}
        <Outlet />
      </main>
      <footer className="app-footer">
        Personal · data stored locally in your browser
      </footer>
    </div>
  )
}
