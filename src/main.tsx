import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import { applyDocumentLanguage, I18nProvider, readStoredLanguage } from './i18n'
import { applyDocumentTheme, readThemePreference, ThemeProvider } from './theme/ThemeProvider'
import { ToastProvider } from './components/ToastProvider'
import './styles/fonts.css'
import './styles/base.css'
import './styles/landing.css'
import './styles/app.css'

applyDocumentLanguage(readStoredLanguage())
applyDocumentTheme(readThemePreference(), window.matchMedia('(prefers-color-scheme: dark)').matches)

if (import.meta.env.PROD) {
  registerSW({ immediate: true })
}

const container = document.getElementById('root')
if (!container) throw new Error('The application root element is missing.')

createRoot(container).render(
  <StrictMode>
    <I18nProvider>
      <ThemeProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </ThemeProvider>
    </I18nProvider>
  </StrictMode>
)
