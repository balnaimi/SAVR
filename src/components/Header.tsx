import { useI18n, type TranslationKey } from '@/i18n'
import { REPOSITORY_URL } from '@/lib/appInfo'
import { useInstallPrompt } from '@/hooks/useInstallPrompt'
import { useTheme } from '@/theme/ThemeProvider'
import { Icon } from './Icon'
import { Logo } from './Logo'

type AppTab = 'overview' | 'snapshots' | 'verify' | 'guide'

interface HeaderProps {
  variant: 'site' | 'app'
  onBrandClick: () => void
  vaultName?: string
  activeTab?: AppTab
  onNavigate?: (tab: AppTab) => void
  onSettings?: () => void
  onLock?: () => void
  showGithub?: boolean
}

const TABS: { id: AppTab; label: TranslationKey }[] = [
  { id: 'overview', label: 'header.overview' },
  { id: 'snapshots', label: 'header.snapshots' },
  { id: 'verify', label: 'header.verify' },
  { id: 'guide', label: 'header.guide' }
]

export function Header({
  variant,
  onBrandClick,
  vaultName,
  activeTab,
  onNavigate,
  onSettings,
  onLock,
  showGithub = false
}: HeaderProps) {
  const { t, language, setLanguage } = useI18n()
  const theme = useTheme()
  const { canInstall, install } = useInstallPrompt()
  const themeLabel =
    theme.preference === 'system'
      ? t('theme.system')
      : theme.preference === 'light'
        ? t('theme.light')
        : t('theme.dark')
  const ThemeIcon =
    theme.preference === 'system' ? 'monitor' : theme.preference === 'light' ? 'sun' : 'moon'
  const themeAria = t('theme.toggleAria', { theme: themeLabel })

  return (
    <header className={`site-header site-header-${variant}`}>
      <div className="header-inner">
        <div className="header-brand">
          <button
            type="button"
            className="brand-button"
            onClick={onBrandClick}
            title={t('header.homeAria')}
          >
            <Logo size={36} />
          </button>
          {variant === 'app' && vaultName ? (
            <span className="vault-chip" title={vaultName}>
              <Icon name="archive" size={15} />
              <span>{vaultName}</span>
            </span>
          ) : null}
        </div>

        {variant === 'app' ? (
          <nav className="app-nav" aria-label={t('header.mainNav')}>
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`nav-tab${activeTab === tab.id ? ' nav-tab-active' : ''}`}
                onClick={() => onNavigate?.(tab.id)}
                aria-current={activeTab === tab.id ? 'page' : undefined}
              >
                {t(tab.label)}
              </button>
            ))}
          </nav>
        ) : null}

        <div className="header-actions">
          {showGithub ? (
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
          ) : null}
          {canInstall ? (
            <button
              type="button"
              className="icon-button"
              onClick={() => void install()}
              aria-label={t('header.installAria')}
              title={t('header.install')}
            >
              <Icon name="download" size={19} />
            </button>
          ) : null}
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
            <Icon name={ThemeIcon} size={19} />
          </button>
          {variant === 'app' ? (
            <>
              <button
                type="button"
                className="icon-button"
                onClick={onSettings}
                aria-label={t('header.settings')}
                title={t('header.settings')}
              >
                <Icon name="sliders" size={19} />
              </button>
              <button
                type="button"
                className="button button-quiet button-sm header-lock"
                onClick={onLock}
                aria-label={t('header.lock')}
                title={t('header.lock')}
              >
                <Icon name="lock" size={17} />
                <span className="header-button-label">{t('header.lock')}</span>
              </button>
            </>
          ) : null}
        </div>
      </div>
    </header>
  )
}
