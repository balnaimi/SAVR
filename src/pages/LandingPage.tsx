import { useI18n } from '@/i18n'
import { formatBytes, formatNumber, formatPercent } from '@/lib/format'
import { supportsDirectoryPicker } from '@/lib/browser'
import { Icon, type IconName } from '@/components/Icon'

interface LandingPageProps {
  hasBrowserVault: boolean
  onCreate: () => void
  onOpenFolder: () => void
  onOpenBrowser: () => void
  onOpenGuide: () => void
}

interface Feature {
  icon: IconName
  titleKey:
    | 'landing.featureEncryptedTitle'
    | 'landing.featureDedupeTitle'
    | 'landing.featureVerifyTitle'
    | 'landing.featureRestoreTitle'
    | 'landing.featureLocalTitle'
    | 'landing.featurePwaTitle'
  bodyKey:
    | 'landing.featureEncryptedBody'
    | 'landing.featureDedupeBody'
    | 'landing.featureVerifyBody'
    | 'landing.featureRestoreBody'
    | 'landing.featureLocalBody'
    | 'landing.featurePwaBody'
}

const FEATURES: Feature[] = [
  {
    icon: 'lock',
    titleKey: 'landing.featureEncryptedTitle',
    bodyKey: 'landing.featureEncryptedBody'
  },
  {
    icon: 'layers',
    titleKey: 'landing.featureDedupeTitle',
    bodyKey: 'landing.featureDedupeBody'
  },
  {
    icon: 'shieldCheck',
    titleKey: 'landing.featureVerifyTitle',
    bodyKey: 'landing.featureVerifyBody'
  },
  {
    icon: 'restore',
    titleKey: 'landing.featureRestoreTitle',
    bodyKey: 'landing.featureRestoreBody'
  },
  {
    icon: 'eyeOff',
    titleKey: 'landing.featureLocalTitle',
    bodyKey: 'landing.featureLocalBody'
  },
  {
    icon: 'wifiOff',
    titleKey: 'landing.featurePwaTitle',
    bodyKey: 'landing.featurePwaBody'
  }
]

export function LandingPage({
  hasBrowserVault,
  onCreate,
  onOpenFolder,
  onOpenBrowser,
  onOpenGuide
}: LandingPageProps) {
  const { t, language } = useI18n()
  const canOpenFolder = supportsDirectoryPicker()

  return (
    <div className="landing">
      <section className="hero">
        <div className="hero-backdrop" aria-hidden="true" />
        <div className="container hero-grid">
          <div className="hero-copy">
            <p className="eyebrow">
              <span className="eyebrow-dot" />
              {t('landing.eyebrow')}
            </p>
            <h1 className="hero-title">
              {t('landing.titleStart')} <em>{t('landing.titleEmphasis')}</em>{' '}
              {t('landing.titleEnd')}
            </h1>
            <p className="hero-lede">{t('landing.subtitle')}</p>
            <div className="hero-actions">
              <button type="button" className="button button-primary button-lg" onClick={onCreate}>
                <Icon name="plus" size={19} />
                {t('landing.createVault')}
              </button>
              {canOpenFolder ? (
                <button
                  type="button"
                  className="button button-secondary button-lg"
                  onClick={onOpenFolder}
                >
                  <Icon name="folderOpen" size={19} />
                  {t('landing.openVault')}
                </button>
              ) : null}
              {hasBrowserVault ? (
                <button
                  type="button"
                  className="button button-quiet button-lg"
                  onClick={onOpenBrowser}
                >
                  <Icon name="monitor" size={19} />
                  {t('landing.openBrowserVault')}
                </button>
              ) : null}
            </div>
            <button type="button" className="text-link hero-guide-link" onClick={onOpenGuide}>
              {t('landing.readGuide')}
              <Icon name="chevronRight" size={16} className="icon-flip-rtl" />
            </button>
            <ul className="hero-trust">
              <li>
                <Icon name="eyeOff" size={16} />
                {t('landing.trustPrivate')}
              </li>
              <li>
                <Icon name="hardDrive" size={16} />
                {t('landing.trustLocal')}
              </li>
              <li>
                <Icon name="wifiOff" size={16} />
                {t('landing.trustOffline')}
              </li>
            </ul>
          </div>

          <div className="hero-art" role="img" aria-label={t('landing.demoAria')}>
            <div className="hero-art-glow" aria-hidden="true" />
            <div className="hero-card-shadow" aria-hidden="true" />
            <div className="vault-demo" aria-hidden="true">
              <div className="vault-demo-top">
                <span className="status-pill">
                  <span className="status-dot" />
                  {t('landing.demo.status')}
                </span>
                <span className="demo-location">{t('landing.demo.where')}</span>
              </div>
              <div className="vault-demo-body">
                <div className="demo-snapshot">
                  <span className="demo-kicker">{t('landing.demo.snapshot')}</span>
                  <div className="demo-snapshot-title">
                    <h2>{t('landing.demo.snapshotName')}</h2>
                    <span>{t('landing.demo.when')}</span>
                  </div>
                </div>
                <div className="demo-stats">
                  <div>
                    <span>{t('landing.demo.files')}</span>
                    <strong>{formatNumber(1284, language)}</strong>
                  </div>
                  <div>
                    <span>{t('landing.demo.protected')}</span>
                    <strong>{formatBytes(5_050_000_000, language)}</strong>
                  </div>
                  <div>
                    <span>{t('landing.demo.saved')}</span>
                    <strong>{formatPercent(0.71, language)}</strong>
                  </div>
                </div>
                <div className="demo-integrity">
                  <span className="demo-integrity-icon">
                    <Icon name="shieldCheck" size={21} />
                  </span>
                  <div>
                    <strong>{t('landing.demo.verified')}</strong>
                    <span className="mono">{t('landing.demo.encryption')}</span>
                  </div>
                </div>
                <div className="demo-flow">
                  <span>{t('landing.demo.store')}</span>
                  <Icon name="chevronRight" size={15} />
                  <span>{t('landing.demo.verify')}</span>
                  <Icon name="chevronRight" size={15} />
                  <span>{t('landing.demo.restore')}</span>
                </div>
              </div>
            </div>
            <div className="floating-chip floating-chip-lock" aria-hidden="true">
              <Icon name="lock" size={16} />
              <span>{t('landing.demo.encryption')}</span>
            </div>
            <div className="floating-chip floating-chip-check" aria-hidden="true">
              <Icon name="checkCircle" size={16} />
              <span>{t('landing.demo.verified')}</span>
            </div>
          </div>
        </div>
      </section>

      <section className="section promise-section">
        <div className="container">
          <div className="section-heading">
            <p className="eyebrow">{t('landing.promiseEyebrow')}</p>
            <h2>{t('landing.promiseTitle')}</h2>
            <p>{t('landing.promiseSubtitle')}</p>
          </div>
          <div className="promise-grid">
            <article className="promise-card">
              <span className="promise-number">01</span>
              <span className="promise-icon">
                <Icon name="layers" size={23} />
              </span>
              <h3>{t('landing.storeTitle')}</h3>
              <p>{t('landing.storeBody')}</p>
            </article>
            <article className="promise-card">
              <span className="promise-number">02</span>
              <span className="promise-icon">
                <Icon name="shieldCheck" size={23} />
              </span>
              <h3>{t('landing.verifyTitle')}</h3>
              <p>{t('landing.verifyBody')}</p>
            </article>
            <article className="promise-card">
              <span className="promise-number">03</span>
              <span className="promise-icon">
                <Icon name="restore" size={23} />
              </span>
              <h3>{t('landing.restoreTitle')}</h3>
              <p>{t('landing.restoreBody')}</p>
            </article>
          </div>
        </div>
      </section>

      <section className="section features-section">
        <div className="container">
          <div className="section-heading">
            <p className="eyebrow">{t('landing.featuresEyebrow')}</p>
            <h2>{t('landing.featuresTitle')}</h2>
            <p>{t('landing.featuresSubtitle')}</p>
          </div>
          <div className="feature-grid">
            {FEATURES.map((feature) => (
              <article className="feature-card" key={feature.titleKey}>
                <span className="feature-icon">
                  <Icon name={feature.icon} size={21} />
                </span>
                <h3>{t(feature.titleKey)}</h3>
                <p>{t(feature.bodyKey)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section privacy-section">
        <div className="container privacy-grid">
          <div className="privacy-copy">
            <p className="eyebrow">{t('landing.privacyEyebrow')}</p>
            <h2>{t('landing.privacyTitle')}</h2>
            <p>{t('landing.privacyBody')}</p>
          </div>
          <div className="privacy-card">
            <span className="privacy-seal">
              <Icon name="shieldCheck" size={28} />
            </span>
            <ul className="privacy-list">
              <li>
                <Icon name="check" size={17} />
                {t('landing.privacyPoint1')}
              </li>
              <li>
                <Icon name="check" size={17} />
                {t('landing.privacyPoint2')}
              </li>
              <li>
                <Icon name="check" size={17} />
                {t('landing.privacyPoint3')}
              </li>
              <li>
                <Icon name="check" size={17} />
                {t('landing.privacyPoint4')}
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section className="section prior-section">
        <div className="container">
          <div className="prior-card">
            <div>
              <span className="prior-mark">
                <Icon name="layers" size={22} />
              </span>
              <h2>{t('landing.priorTitle')}</h2>
              <p>{t('landing.priorBody')}</p>
            </div>
            <a
              className="button button-secondary"
              href="https://github.com/balnaimi/SAVR"
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('landing.priorLink')}
              <Icon name="externalLink" size={17} />
            </a>
          </div>
        </div>
      </section>
    </div>
  )
}
