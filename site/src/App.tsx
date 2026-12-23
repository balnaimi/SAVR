import { useEffect, useState } from 'react'
import { Header } from '@/components/Header'
import { SiteFooter } from '@/components/SiteFooter'
import { useI18n } from '@/i18n'
import { GuidePage } from '@/pages/GuidePage'
import { LandingPage } from '@/pages/LandingPage'

type SitePage = 'home' | 'guide'

function pageFromHash(): SitePage {
  return window.location.hash === '#guide' ? 'guide' : 'home'
}

export default function App() {
  const { t } = useI18n()
  const [page, setPage] = useState<SitePage>(() => pageFromHash())

  useEffect(() => {
    const onHashChange = (): void => setPage(pageFromHash())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const navigate = (next: SitePage): void => {
    if (window.location.hash !== (next === 'guide' ? '#guide' : '')) {
      if (next === 'guide') window.location.hash = '#guide'
      else {
        window.history.replaceState(null, '', window.location.pathname + window.location.search)
      }
    }
    setPage(next)
  }

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
    document.title = page === 'guide' ? `${t('guide.title')} - ${t('brand.name')}` : t('meta.title')
  }, [page, t])

  return (
    <div className="site-shell">
      <Header page={page} onHome={() => navigate('home')} onGuide={() => navigate('guide')} />
      {page === 'guide' ? (
        <GuidePage onBack={() => navigate('home')} />
      ) : (
        <LandingPage onGuide={() => navigate('guide')} />
      )}
      <SiteFooter />
    </div>
  )
}
