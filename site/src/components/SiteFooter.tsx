import { useI18n } from '@/i18n'
import {
  ALL_RELEASES_URL,
  APP_VERSION,
  DOCUMENTATION_URL,
  LICENSE_URL,
  REPOSITORY_URL
} from '@/lib/appInfo'
import { Icon } from './Icon'
import { Logo } from './Logo'

export function SiteFooter() {
  const { t } = useI18n()
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="footer-brand">
          <Logo size={34} showTagline tagline={t('brand.tagline')} />
          <p className="footer-tagline">{t('footer.tagline')}</p>
        </div>
        <div className="footer-meta">
          <div className="footer-links">
            <a
              href={REPOSITORY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="footer-link"
            >
              <Icon name="github" size={16} />
              {t('footer.source')}
              <Icon name="externalLink" size={14} />
            </a>
            <a
              href={ALL_RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="footer-link"
            >
              {t('footer.releases')}
              <Icon name="externalLink" size={14} />
            </a>
            <a
              href={DOCUMENTATION_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="footer-link"
            >
              {t('footer.docs')}
              <Icon name="externalLink" size={14} />
            </a>
            <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer" className="footer-link">
              {t('footer.license')}
              <Icon name="externalLink" size={14} />
            </a>
          </div>
          <p className="footer-small">{t('footer.personalUse')}</p>
          <p className="footer-small">{t('footer.privacy')}</p>
          <p className="footer-small">{t('footer.builtOn')}</p>
          <p className="footer-small footer-version">
            {t('footer.version', { version: APP_VERSION })}
          </p>
        </div>
      </div>
    </footer>
  )
}
