import { useI18n, type TranslationKey } from '@/i18n'
import { APP_VERSION, DOCUMENTATION_URL, LICENSE_URL } from '@/lib/appInfo'
import { Icon } from '@/components/Icon'

interface GuidePageProps {
  onBack?: () => void
}

interface Section {
  icon: 'layers' | 'lock' | 'monitor' | 'hardDrive' | 'archive' | 'alertTriangle'
  title: TranslationKey
  body: TranslationKey
}

const FLOW: { title: TranslationKey; body: TranslationKey; step: string }[] = [
  { step: '01', title: 'guide.storeTitle', body: 'guide.storeBody' },
  { step: '02', title: 'guide.verifyTitle', body: 'guide.verifyBody' },
  { step: '03', title: 'guide.restoreTitle', body: 'guide.restoreBody' }
]

const SECTIONS: Section[] = [
  {
    icon: 'layers',
    title: 'guide.optionsTitle',
    body: 'guide.optionsBody'
  },
  {
    icon: 'hardDrive',
    title: 'guide.folderVaultTitle',
    body: 'guide.folderVaultBody'
  },
  {
    icon: 'monitor',
    title: 'guide.browserVaultTitle',
    body: 'guide.browserVaultBody'
  },
  {
    icon: 'archive',
    title: 'guide.sourceTitle',
    body: 'guide.sourceBody'
  },
  {
    icon: 'hardDrive',
    title: 'guide.storageTitle',
    body: 'guide.storageBody'
  }
]

const FAQ: { question: TranslationKey; answer: TranslationKey }[] = [
  { question: 'guide.faq1Q', answer: 'guide.faq1A' },
  { question: 'guide.faq2Q', answer: 'guide.faq2A' },
  { question: 'guide.faq3Q', answer: 'guide.faq3A' },
  { question: 'guide.faq4Q', answer: 'guide.faq4A' },
  { question: 'guide.faq5Q', answer: 'guide.faq5A' },
  { question: 'guide.faq6Q', answer: 'guide.faq6A' },
  { question: 'guide.faq7Q', answer: 'guide.faq7A' }
]

export function GuidePage({ onBack }: GuidePageProps) {
  const { t } = useI18n()
  return (
    <div className="guide-page">
      <div className="container guide-layout">
        <div className="guide-top">
          {onBack ? (
            <button type="button" className="text-link" onClick={onBack}>
              <Icon name="arrowLeft" size={16} className="icon-flip-rtl" />
              {t('guide.backHome')}
            </button>
          ) : null}
          <p className="eyebrow">{t('header.guide')}</p>
          <h1>{t('guide.title')}</h1>
          <p className="page-lede">{t('guide.subtitle')}</p>
        </div>

        <section className="guide-card guide-intro">
          <span className="guide-card-icon">
            <Icon name="shieldCheck" size={22} />
          </span>
          <div>
            <h2>{t('guide.introTitle')}</h2>
            <p>{t('guide.introBody')}</p>
          </div>
        </section>

        <section className="guide-section">
          <h2>{t('guide.flowTitle')}</h2>
          <div className="guide-flow">
            {FLOW.map((flow) => (
              <article className="guide-flow-card" key={flow.step}>
                <span className="promise-number">{flow.step}</span>
                <h3>{t(flow.title)}</h3>
                <p>{t(flow.body)}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="guide-section">
          <h2>{t('guide.browserTitle')}</h2>
          <div className="guide-grid">
            {SECTIONS.map((section) => (
              <article className="guide-card" key={section.title}>
                <span className="guide-card-icon">
                  <Icon name={section.icon} size={21} />
                </span>
                <div>
                  <h3>{t(section.title)}</h3>
                  <p>{t(section.body)}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="guide-card guide-legacy">
          <span className="guide-card-icon">
            <Icon name="info" size={21} />
          </span>
          <div>
            <h2>{t('guide.legacyTitle')}</h2>
            <p>{t('guide.legacyBody')}</p>
          </div>
        </section>

        <section className="guide-section">
          <h2>{t('guide.securityTitle')}</h2>
          <div className="guide-security">
            <p>{t('guide.securityPassword')}</p>
            <p>{t('guide.securityEncryption')}</p>
            <p>{t('guide.securityLimits')}</p>
          </div>
        </section>

        <section className="guide-card guide-privacy">
          <span className="guide-card-icon">
            <Icon name="eyeOff" size={21} />
          </span>
          <div>
            <h2>{t('guide.privacyTitle')}</h2>
            <p>{t('guide.privacyBody')}</p>
          </div>
        </section>

        <section className="guide-card guide-drill">
          <span className="guide-card-icon">
            <Icon name="restore" size={21} />
          </span>
          <div>
            <h2>{t('guide.drillTitle')}</h2>
            <p>{t('guide.drillBody')}</p>
          </div>
        </section>

        <section className="guide-section">
          <h2>{t('guide.faqTitle')}</h2>
          <div className="faq-list">
            {FAQ.map((item) => (
              <details key={item.question} className="faq-item">
                <summary>{t(item.question)}</summary>
                <p>{t(item.answer)}</p>
              </details>
            ))}
          </div>
        </section>

        <div className="guide-footer">
          <a
            href={DOCUMENTATION_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-link"
          >
            {t('guide.docsLink')}
            <Icon name="externalLink" size={15} />
          </a>
          <span className="muted">{t('guide.version', { version: APP_VERSION })}</span>
          <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer" className="text-link">
            {t('guide.license')}
            <Icon name="externalLink" size={15} />
          </a>
        </div>
      </div>
    </div>
  )
}
