import type { IconName } from '@/components/Icon'
import { Icon } from '@/components/Icon'
import { useI18n, type TranslationKey } from '@/i18n'
import { APP_VERSION, DOCUMENTATION_URL, LICENSE_URL, RELEASES_URL } from '@/lib/appInfo'

interface GuidePageProps {
  onBack: () => void
}

interface Section {
  icon: IconName
  title: TranslationKey
  body: TranslationKey
}

const FLOW: { step: string; title: TranslationKey; body: TranslationKey }[] = [
  { step: '01', title: 'guide.storeTitle', body: 'guide.storeBody' },
  { step: '02', title: 'guide.verifyTitle', body: 'guide.verifyBody' },
  { step: '03', title: 'guide.restoreTitle', body: 'guide.restoreBody' }
]

const SECTIONS: Section[] = [
  { icon: 'download', title: 'guide.installTitle', body: 'guide.installBody' },
  { icon: 'database', title: 'guide.repositoriesTitle', body: 'guide.repositoriesBody' },
  { icon: 'archive', title: 'guide.openExistingTitle', body: 'guide.openExistingBody' },
  { icon: 'eye', title: 'guide.mountTitle', body: 'guide.mountBody' },
  { icon: 'clock', title: 'guide.schedulesTitle', body: 'guide.schedulesBody' },
  { icon: 'shieldCheck', title: 'guide.retentionTitle', body: 'guide.retentionBody' },
  { icon: 'sliders', title: 'guide.modesTitle', body: 'guide.modesBody' }
]

const FAQ: { question: TranslationKey; answer: TranslationKey }[] = [
  { question: 'guide.faq1Q', answer: 'guide.faq1A' },
  { question: 'guide.faq2Q', answer: 'guide.faq2A' },
  { question: 'guide.faq3Q', answer: 'guide.faq3A' },
  { question: 'guide.faq4Q', answer: 'guide.faq4A' },
  { question: 'guide.faq5Q', answer: 'guide.faq5A' },
  { question: 'guide.faq6Q', answer: 'guide.faq6A' },
  { question: 'guide.faq7Q', answer: 'guide.faq7A' },
  { question: 'guide.faq8Q', answer: 'guide.faq8A' },
  { question: 'guide.faq9Q', answer: 'guide.faq9A' }
]

export function GuidePage({ onBack }: GuidePageProps) {
  const { t } = useI18n()
  return (
    <div className="guide-page">
      <div className="container guide-layout">
        <div className="guide-top">
          <button type="button" className="text-link" onClick={onBack}>
            <Icon name="arrowLeft" size={16} className="icon-flip-rtl" />
            {t('guide.backHome')}
          </button>
          <p className="eyebrow">{t('header.guide')}</p>
          <h1>{t('guide.title')}</h1>
          <p className="page-lede">{t('guide.subtitle')}</p>
          <div className="guide-actions">
            <a
              className="button button-primary"
              href={RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="download" size={17} />
              {t('landing.download')}
            </a>
          </div>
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
          <h2>{t('guide.sectionsTitle')}</h2>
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
