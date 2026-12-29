import type { IconName } from '@/components/Icon'
import { Icon } from '@/components/Icon'
import { useI18n, type TranslationKey } from '@/i18n'
import { ALL_RELEASES_URL, RELEASES_URL } from '@/lib/appInfo'

interface LandingPageProps {
  onGuide: () => void
}

interface Feature {
  icon: IconName
  title: TranslationKey
  body: TranslationKey
}

const FEATURES: Feature[] = [
  {
    icon: 'lock',
    title: 'landing.featureEncryptedTitle',
    body: 'landing.featureEncryptedBody'
  },
  {
    icon: 'layers',
    title: 'landing.featureDedupeTitle',
    body: 'landing.featureDedupeBody'
  },
  {
    icon: 'shieldCheck',
    title: 'landing.featureVerifyTitle',
    body: 'landing.featureVerifyBody'
  },
  {
    icon: 'restore',
    title: 'landing.featureRestoreTitle',
    body: 'landing.featureRestoreBody'
  },
  {
    icon: 'database',
    title: 'landing.featureRepositoriesTitle',
    body: 'landing.featureRepositoriesBody'
  },
  {
    icon: 'clock',
    title: 'landing.featureScheduleTitle',
    body: 'landing.featureScheduleBody'
  }
]

export function LandingPage({ onGuide }: LandingPageProps) {
  const { t, language } = useI18n()
  const base = import.meta.env.BASE_URL
  const homeShot = `${base}screenshots/home-${language}.png`
  const snapshotsShot = `${base}screenshots/snapshots-${language}.png`
  const healthShot = `${base}screenshots/health-${language}.png`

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
              <a
                className="button button-primary button-lg"
                href={RELEASES_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="download" size={19} />
                {t('landing.download')}
              </a>
              <button type="button" className="button button-secondary button-lg" onClick={onGuide}>
                {t('landing.readGuide')}
              </button>
            </div>
            <ul className="hero-trust">
              <li>
                <Icon name="eyeOff" size={16} />
                {t('landing.trustPrivate')}
              </li>
              <li>
                <Icon name="lock" size={16} />
                {t('landing.trustLocal')}
              </li>
              <li>
                <Icon name="hardDrive" size={16} />
                {t('landing.trustOffline')}
              </li>
              <li>
                <Icon name="info" size={16} />
                {t('landing.trustPersonal')}
              </li>
            </ul>
          </div>

          <div className="hero-art">
            <div className="hero-art-glow" aria-hidden="true" />
            <figure className="hero-shot">
              <img
                src={homeShot}
                width={1320}
                height={858}
                alt={t('landing.screenshotAria')}
                fetchPriority="high"
              />
            </figure>
            <div className="floating-chip floating-chip-lock" aria-hidden="true">
              <Icon name="lock" size={16} />
              <span>{t('landing.chipEngine')}</span>
            </div>
            <div className="floating-chip floating-chip-check" aria-hidden="true">
              <Icon name="clock" size={16} />
              <span>{t('landing.chipSchedule')}</span>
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
              <article className="feature-card" key={feature.title}>
                <span className="feature-icon">
                  <Icon name={feature.icon} size={21} />
                </span>
                <h3>{t(feature.title)}</h3>
                <p>{t(feature.body)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section showcase-section">
        <div className="container">
          <div className="section-heading">
            <p className="eyebrow">{t('landing.showcaseEyebrow')}</p>
            <h2>{t('landing.showcaseTitle')}</h2>
            <p>{t('landing.showcaseBody')}</p>
          </div>
          <div className="screenshot-grid">
            <figure className="screenshot-card">
              <div className="screenshot-frame">
                <img
                  src={snapshotsShot}
                  width={1320}
                  height={858}
                  alt={t('landing.showcaseSnapshotsCaption')}
                  loading="lazy"
                />
              </div>
              <figcaption>
                <h3>{t('landing.showcaseSnapshotsTitle')}</h3>
                <p>{t('landing.showcaseSnapshotsCaption')}</p>
              </figcaption>
            </figure>
            <figure className="screenshot-card">
              <div className="screenshot-frame">
                <img
                  src={healthShot}
                  width={1320}
                  height={858}
                  alt={t('landing.showcaseHealthCaption')}
                  loading="lazy"
                />
              </div>
              <figcaption>
                <h3>{t('landing.showcaseHealthTitle')}</h3>
                <p>{t('landing.showcaseHealthCaption')}</p>
              </figcaption>
            </figure>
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

      <section className="section download-section" id="download">
        <div className="container">
          <div className="download-panel">
            <div className="download-copy">
              <p className="eyebrow">{t('landing.downloadEyebrow')}</p>
              <h2>{t('landing.downloadTitle')}</h2>
              <p>{t('landing.downloadBody')}</p>
            </div>
            <div className="download-actions">
              <a
                className="button button-primary button-lg"
                href={RELEASES_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="download" size={19} />
                {t('landing.downloadButton')}
              </a>
              <a
                className="button button-secondary button-lg"
                href={ALL_RELEASES_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t('landing.releasesButton')}
              </a>
              <p className="download-meta">{t('landing.downloadMeta')}</p>
              <p className="install-hint">{t('landing.installHint')}</p>
            </div>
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
