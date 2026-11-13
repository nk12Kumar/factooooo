import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles/theme.css'
import { applyAppearance, loadCachedPrefs } from './lib/appearance'

// Before the first paint, not after: a dark-mode user should never see a white flash.
applyAppearance(loadCachedPrefs())

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)

// Report when the workspace is actually on screen. Startup is measured from the renderer's own
// timeline, so the number that gets logged is the one a user would feel.
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    void window.factooooo?.system?.firstPaint?.()
  })
})
