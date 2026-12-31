import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { App } from './App'
import './styles.css'

const rootEl = document.getElementById('root')
if (!rootEl) {
  throw new Error('#root not found')
}

// PWA: register the service worker in production builds only, so the dev
// server (and the e2e runs against it) never serves a stale cached shell.
// The app's data lives in localStorage, so the worker only needs to keep
// the app shell available offline. The URL is relative (like the manifest
// and the SW itself) so the app also works from a subpath deploy; the
// update check bypasses the HTTP cache so a fixed SW activates promptly.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {
      // Offline support is best-effort; a failed registration must never
      // break the app itself.
    })
  })
}

ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    {/* HashRouter keeps subpage URLs (/#/investments) resolvable on static
        hosting, where a plain refresh of a BrowserRouter path 404s. */}
    <HashRouter>
      <App />
    </HashRouter>
  </React.StrictMode>,
)