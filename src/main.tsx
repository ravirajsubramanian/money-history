import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { App } from './App'
import './styles.css'

const rootEl = document.getElementById('root')
if (!rootEl) {
  throw new Error('#root not found')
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
