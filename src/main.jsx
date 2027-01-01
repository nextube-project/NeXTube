import './services/screenBridge.js'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './studio.css'
import { getAppSettings, hydrateAllStorage } from './services/storageService'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'

// Restore persisted state before React reads initial queue and subscription values.
async function mount() {
  try { await hydrateAllStorage(); }
  catch { console.warn('Could not restore all local data'); }
  const media=matchMedia('(prefers-color-scheme: light)')
  function theme(){
    document.documentElement.dataset.density=getAppSettings().density
    const t=getAppSettings().theme
    document.documentElement.dataset.theme=t==='system'?(media.matches?'light':'dark'):t
  }
  theme()
  window.addEventListener('nx-settings',theme)
  media.addEventListener?.('change',theme)
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  )
}
mount();
