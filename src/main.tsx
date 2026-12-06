import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// offline support where the browser allows it (a sandboxed frame throws on merely reading serviceWorker)
if (import.meta.env.PROD) {
  window.addEventListener('load', () => {
    try {
      void navigator.serviceWorker?.register('./sw.js').catch(() => {})
    } catch {
      /* not allowed here */
    }
  })
}
