import React from 'react'
import ReactDOM from 'react-dom/client'
import { I18nProvider } from '@/i18n'
import { ThemeProvider } from '@/theme/ThemeProvider'
import App from './App'
import './styles/fonts.css'
import './styles/base.css'
import './styles/landing.css'
import './styles/site.css'

const siteScope = new URL('./', window.location.href).href

function retireLegacyWorker(): void {
  if (!('serviceWorker' in navigator)) return
  void navigator.serviceWorker
    .getRegistrations()
    .then((registrations) => {
      for (const registration of registrations) {
        if (registration.scope === siteScope) void registration.unregister()
      }
    })
    .catch(() => undefined)
}

retireLegacyWorker()

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ThemeProvider>
      <I18nProvider>
        <App />
      </I18nProvider>
    </ThemeProvider>
  </React.StrictMode>
)
