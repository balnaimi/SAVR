import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  InterfaceMode,
  Language,
  RepositoryConfig,
  ThemePreference
} from '../../../shared/types'
import { Icon, type IconName } from '../icons'
import { BrandMark } from './BrandMark'
import InterfaceModeSwitch from './InterfaceModeSwitch'

export type Page =
  'home' | 'sets' | 'snapshots' | 'restore' | 'browse' | 'history' | 'health' | 'guide' | 'settings'

const ITEMS: Array<{ page: Page; icon: IconName; label: string }> = [
  { page: 'home', icon: 'home', label: 'nav.home' },
  { page: 'sets', icon: 'layers', label: 'nav.sets' },
  { page: 'snapshots', icon: 'clock', label: 'nav.snapshots' },
  { page: 'restore', icon: 'download', label: 'nav.restore' },
  { page: 'browse', icon: 'eye', label: 'nav.browse' },
  { page: 'history', icon: 'activity', label: 'nav.history' },
  { page: 'health', icon: 'activity', label: 'nav.health' },
  { page: 'guide', icon: 'book-open', label: 'nav.guide' },
  { page: 'settings', icon: 'settings', label: 'nav.settings' }
]

const ADVANCED_ONLY_PAGES: Page[] = ['browse', 'history']

export function pageVisibleInMode(page: Page, mode: InterfaceMode): boolean {
  return mode === 'advanced' || !ADVANCED_ONLY_PAGES.includes(page)
}

interface Props {
  page: Page
  onNavigate: (page: Page) => void
  repositories?: RepositoryConfig[]
  activeRepositoryId?: string | null
  onSelectRepository?: (id: string) => void
  language: Language
  onChangeLanguage: (language: Language) => void
  interfaceMode: InterfaceMode
  onChangeInterfaceMode: (mode: InterfaceMode) => void | Promise<void>
  updateNotice?: ReactNode
  theme?: ThemePreference
  onChangeTheme?: (theme: ThemePreference) => void
  version?: string
}

export default function Sidebar({
  page,
  onNavigate,
  repositories = [],
  activeRepositoryId = null,
  onSelectRepository,
  language,
  onChangeLanguage,
  interfaceMode,
  onChangeInterfaceMode,
  updateNotice,
  theme = 'system',
  onChangeTheme,
  version
}: Props) {
  const { t } = useTranslation()
  const visibleItems = ITEMS.filter((item) => pageVisibleInMode(item.page, interfaceMode))

  return (
    <aside className="sidebar">
      <div className="brand">
        <BrandMark size={38} className="brand-mark" />
        <div>
          <div className="brand-title">{t('app.title')}</div>
          <div className="brand-sub">{t('app.subtitle')}</div>
        </div>
      </div>

      {repositories.length > 1 && onSelectRepository && (
        <div className="repo-switcher">
          <label htmlFor="repo-switch">{t('repos.switcher')}</label>
          <select
            id="repo-switch"
            className="filter-select"
            value={activeRepositoryId ?? repositories[0]?.id ?? ''}
            onChange={(event) => onSelectRepository(event.target.value)}
          >
            {repositories.map((repository) => (
              <option key={repository.id} value={repository.id}>
                {repository.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <nav className="nav">
        {visibleItems.map((item) => (
          <button
            key={item.page}
            className={'nav-item' + (page === item.page ? ' active' : '')}
            onClick={() => onNavigate(item.page)}
          >
            <Icon name={item.icon} />
            <span>{t(item.label)}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-footer">
        {updateNotice}
        <InterfaceModeSwitch mode={interfaceMode} onChange={onChangeInterfaceMode} />
        {onChangeTheme && (
          <div className="theme-toggle">
            <button
              className={theme === 'system' ? 'on' : ''}
              onClick={() => onChangeTheme('system')}
              title={t('nav.themeSystem')}
            >
              <Icon name="monitor" size={14} />
              <span>{t('nav.themeSystem')}</span>
            </button>
            <button
              className={theme === 'light' ? 'on' : ''}
              onClick={() => onChangeTheme('light')}
              title={t('nav.themeLight')}
            >
              <Icon name="sun" size={14} />
              <span>{t('nav.themeLight')}</span>
            </button>
            <button
              className={theme === 'dark' ? 'on' : ''}
              onClick={() => onChangeTheme('dark')}
              title={t('nav.themeDark')}
            >
              <Icon name="moon" size={14} />
              <span>{t('nav.themeDark')}</span>
            </button>
          </div>
        )}
        <div className="lang-toggle">
          <button className={language === 'ar' ? 'on' : ''} onClick={() => onChangeLanguage('ar')}>
            {t('nav.arabic')}
          </button>
          <button className={language === 'en' ? 'on' : ''} onClick={() => onChangeLanguage('en')}>
            {t('nav.english')}
          </button>
        </div>
        {version && <div className="sidebar-version">v{version}</div>}
      </div>
    </aside>
  )
}
