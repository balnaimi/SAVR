import { useI18n } from '@/i18n'
import { RELEASES_URL, REPOSITORY_URL } from '@/lib/appInfo'
import { useTheme } from '@/theme/ThemeProvider'
import { Icon } from './Icon'
import { Logo } from './Logo'

interface HeaderProps {
  page: 'home' | 'guide'
  onHome: () => void
  onGuide: () => void
}

export function Header({ page, onHome, onGuide }: HeaderProps) {
  const { t, language, setLanguage } = useI18n()
  const theme = useTheme()
  const themeLabel =
    theme.preference === 'system'
      ? t('theme.system')
      : theme.preference === 'light'
        ? t('theme.light')
        : t('theme.dark')
  const themeIcon =
    theme.preference === 'system' ? 'monitor' : theme.preference === 'light' ? 'sun' : 'moon'
  const themeAria = t('theme.toggleAria', { theme: themeLabel })

  return (
    <header className="site-header site-header-site">
      <div className="header-inner">
        <div className="header-brand">
          <button
            type="button"
            className="brand-button"
            onClick={onHome}
            title={t('header.homeAria')}
            aria-label={t('header.homeAria')}
          >
            <Logo size={36} />
          </button>
        </div>

        <nav className="site-nav" aria-label={t('header.navAria')}>
          <button
            type="button"
            className="site-nav-link"
            onClick={onGuide}
            aria-current={page === 'guide' ? 'page' : undefined}
          >
            {t('header.guide')}
          </button>
          <a
            className="site-nav-link site-nav-download"
            href={RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="download" size={16} />
            {t('header.download')}
          </a>
        </nav>

        <div className="header-actions">
          <a
            className="icon-button"
            href={REPOSITORY_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('header.github')}
            title={t('header.github')}
          >
            <Icon name="github" size={19} />
          </a>
          <button
            type="button"
            className="language-button"
            onClick={() => setLanguage(language === 'en' ? 'ar' : 'en')}
            aria-label={t('language.switchAria')}
            title={t('language.switchAria')}
          >
            <Icon name="globe" size={18} />
            <span>{t('language.switchLabel')}</span>
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={theme.cycle}
            aria-label={themeAria}
            title={themeAria}
          >
            <Icon name={themeIcon} size={19} />
          </button>
        </div>
      </div>
    </header>
  )
}
