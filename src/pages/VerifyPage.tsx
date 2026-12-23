import { useState } from 'react'
import { useI18n } from '@/i18n'
import { formatBytes, formatDateTime, formatDuration, formatNumber } from '@/lib/format'
import type { CleanupResult, VerificationSummary } from '@/lib/types'
import type { VaultSession } from '@/lib/vault'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Icon } from '@/components/Icon'

interface VerifyPageProps {
  session: VaultSession
  onVerify: () => void
  onCleanup: () => Promise<CleanupResult | null>
}

function VerificationSummaryCard({
  verification,
  onVerify
}: {
  verification: VerificationSummary
  onVerify: () => void
}) {
  const { t, language } = useI18n()
  const ok = verification.ok
  return (
    <>
      <div className={`health-status ${ok ? 'health-ok' : 'health-bad'}`}>
        <span className="health-icon">
          <Icon name={ok ? 'checkCircle' : 'alertTriangle'} size={25} />
        </span>
        <div>
          <h2>{ok ? t('verify.passed') : t('verify.failed')}</h2>
          <p>{t('verify.checkedAt', { date: formatDateTime(verification.checkedAt, language) })}</p>
        </div>
      </div>
      <p className="health-summary">{ok ? t('verify.summaryOk') : t('verify.summaryFailed')}</p>
      <div className="verify-stat-grid">
        <div>
          <span>{t('verify.objects')}</span>
          <strong>{formatNumber(verification.objectsChecked, language)}</strong>
        </div>
        <div>
          <span>{t('verify.chunks')}</span>
          <strong>{formatNumber(verification.chunksChecked, language)}</strong>
        </div>
        <div>
          <span>{t('verify.snapshots')}</span>
          <strong>{formatNumber(verification.snapshotsChecked, language)}</strong>
        </div>
        <div>
          <span>{t('verify.duration')}</span>
          <strong>{formatDuration(verification.durationMs, language)}</strong>
        </div>
        <div>
          <span>{t('verify.errors')}</span>
          <strong>{formatNumber(verification.errorCount, language)}</strong>
        </div>
      </div>
      {verification.errors.length > 0 ? (
        <div className="verify-errors">
          <h3>{t('verify.errorList')}</h3>
          <ul className="error-list">
            {verification.errors.map((error, index) => (
              <li key={`${index}-${error}`}>
                <code dir="ltr">{error}</code>
              </li>
            ))}
          </ul>
          {verification.errorCount > verification.errors.length ? (
            <p className="hint">
              {t('verify.moreErrors', {
                shown: formatNumber(verification.errors.length, language),
                total: formatNumber(verification.errorCount, language)
              })}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="hint">{t('verify.noErrors')}</p>
      )}
      <div className="health-actions">
        <button type="button" className="button button-secondary" onClick={onVerify}>
          <Icon name="refresh" size={17} />
          {t('verify.run')}
        </button>
      </div>
    </>
  )
}

export function VerifyPage({ session, onVerify, onCleanup }: VerifyPageProps) {
  const { t, language } = useI18n()
  const [confirmCleanup, setConfirmCleanup] = useState(false)
  const [cleanupResult, setCleanupResult] = useState<CleanupResult | null>(null)
  const verification = session.index.lastVerification

  const runCleanup = (): void => {
    setConfirmCleanup(false)
    void onCleanup().then((result) => {
      if (result) setCleanupResult(result)
    })
  }

  return (
    <div className="page-container">
      <header className="page-heading">
        <div>
          <h1>{t('verify.title')}</h1>
          <p>{t('verify.subtitle')}</p>
        </div>
      </header>

      <div className="verify-layout">
        <section className="card verify-card">
          <div className="card-kicker">
            <Icon name="shieldCheck" size={18} />
            {t('verify.lastTitle')}
          </div>
          {verification ? (
            <VerificationSummaryCard verification={verification} onVerify={onVerify} />
          ) : (
            <>
              <div className="health-status health-idle">
                <span className="health-icon">
                  <Icon name="shieldCheck" size={25} />
                </span>
                <div>
                  <h2>{t('verify.never')}</h2>
                  <p>{t('verify.neverBody')}</p>
                </div>
              </div>
              <div className="health-actions">
                <button type="button" className="button button-secondary" onClick={onVerify}>
                  <Icon name="shieldCheck" size={17} />
                  {t('verify.run')}
                </button>
              </div>
            </>
          )}
        </section>

        <aside className="verify-aside">
          <section className="info-card">
            <span className="info-icon">
              <Icon name="search" size={20} />
            </span>
            <h2>{t('verify.whatTitle')}</h2>
            <p>{t('verify.whatBody')}</p>
          </section>
          <section className="info-card info-card-warning">
            <span className="info-icon">
              <Icon name="alertTriangle" size={20} />
            </span>
            <h2>{t('verify.limitTitle')}</h2>
            <p>{t('verify.limitBody')}</p>
          </section>
        </aside>
      </div>

      <section className="card cleanup-card">
        <div className="cleanup-copy">
          <h2>
            <Icon name="database" size={20} />
            {t('verify.cleanupTitle')}
          </h2>
          <p>{t('verify.cleanupBody')}</p>
          <button
            type="button"
            className="button button-secondary"
            onClick={() => setConfirmCleanup(true)}
          >
            <Icon name="trash" size={17} />
            {t('verify.cleanupAction')}
          </button>
        </div>
        {cleanupResult ? (
          <div className="cleanup-result">
            <span className="cleanup-icon">
              <Icon name="checkCircle" size={22} />
            </span>
            <h3>{t('verify.cleanupResultTitle')}</h3>
            {cleanupResult.removedObjects === 0 ? (
              <p className="muted">{t('verify.cleanupNothing')}</p>
            ) : (
              <div className="cleanup-stats">
                <div>
                  <span>{t('verify.cleanupRemoved')}</span>
                  <strong>{formatNumber(cleanupResult.removedObjects, language)}</strong>
                </div>
                <div>
                  <span>{t('verify.cleanupFreed')}</span>
                  <strong>{formatBytes(cleanupResult.removedBytes, language)}</strong>
                </div>
                <div>
                  <span>{t('verify.cleanupKept')}</span>
                  <strong>{formatNumber(cleanupResult.keptObjects, language)}</strong>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </section>

      {confirmCleanup ? (
        <ConfirmDialog
          title={t('verify.cleanupConfirmTitle')}
          body={t('verify.cleanupConfirmBody')}
          confirmLabel={t('verify.cleanupConfirmAction')}
          onConfirm={runCleanup}
          onClose={() => setConfirmCleanup(false)}
        />
      ) : null}
    </div>
  )
}
