import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { SessionProvider } from './session'
import '@fontsource/merriweather-sans/400.css'
import '@fontsource/merriweather-sans/700.css'
import './styles.css'

// Routes live at the host root, so there is NO basename. Only assets sit under
// /spa/ (the Vite `base`); see vite.config.ts.

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <App />
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
)
