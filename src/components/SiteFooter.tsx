import { useI18n } from '@/i18n'
import { APP_VERSION, LICENSE_URL, REPOSITORY_URL } from '@/lib/appInfo'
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
            <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer" className="footer-link">
              {t('footer.license')}
              <Icon name="externalLink" size={14} />
            </a>
          </div>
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
