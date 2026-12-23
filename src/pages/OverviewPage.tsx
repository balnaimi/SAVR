import { useI18n } from '@/i18n'
import { formatBytes, formatDateTime, formatNumber, formatPercent } from '@/lib/format'
import type { VaultLocation } from '@/lib/locations'
import type { VerificationSummary } from '@/lib/types'
import type { VaultSession } from '@/lib/vault'
import { Icon } from '@/components/Icon'

interface OverviewPageProps {
  session: VaultSession
  location: VaultLocation
  onNewSnapshot: () => void
  onOpenSnapshot: (snapshotId: string) => void
  onVerify: () => void
  onReviewErrors: () => void
  onViewSnapshots: () => void
  onOpenGuide: () => void
}

function HealthSummary({
  verification,
  onVerify,
  onReviewErrors
}: {
  verification: VerificationSummary
  onVerify: () => void
  onReviewErrors: () => void
}) {
  const { t, language } = useI18n()
  return (
    <>
      <div className={`health-status ${verification.ok ? 'health-ok' : 'health-bad'}`}>
        <span className="health-icon">
          <Icon name={verification.ok ? 'checkCircle' : 'alertTriangle'} size={25} />
        </span>
        <div>
          <h2>
            {verification.ok ? t('overview.verificationPassed') : t('overview.verificationFailed')}
          </h2>
          <p>
            {t('overview.lastChecked', { date: formatDateTime(verification.checkedAt, language) })}
          </p>
        </div>
      </div>
      <p className="health-summary">
        {t('overview.verifySummary', {
          objects: formatNumber(verification.objectsChecked, language),
          snapshots: formatNumber(verification.snapshotsChecked, language)
        })}
      </p>
      <div className="health-actions">
        {verification.ok ? (
          <button type="button" className="button button-secondary" onClick={onVerify}>
            <Icon name="refresh" size={17} />
            {t('overview.verifyAgain')}
          </button>
        ) : (
          <>
            <button type="button" className="button button-secondary" onClick={onReviewErrors}>
              <Icon name="alertTriangle" size={17} />
              {t('overview.reviewErrors')}
            </button>
            <button type="button" className="button button-primary" onClick={onVerify}>
              <Icon name="refresh" size={17} />
              {t('overview.verifyAgain')}
            </button>
          </>
        )}
      </div>
    </>
  )
}

export function OverviewPage({
  session,
  location,
  onNewSnapshot,
  onOpenSnapshot,
  onVerify,
  onReviewErrors,
  onViewSnapshots,
  onOpenGuide
}: OverviewPageProps) {
  const { t, language } = useI18n()
  const snapshots = session.index.snapshots
  const recent = [...snapshots].reverse().slice(0, 4)
  const logical = snapshots.reduce((sum, snapshot) => sum + snapshot.logicalBytes, 0)
  const stored = snapshots.reduce((sum, snapshot) => sum + snapshot.storedBytes, 0)
  const deduped = snapshots.reduce((sum, snapshot) => sum + snapshot.dedupedBytes, 0)
  const dedupeRatio = logical > 0 ? deduped / logical : 0
  const verification = session.index.lastVerification
  const locationName =
    location.kind === 'folder' ? location.handle.name : t('overview.browserVault')

  return (
    <div className="page-container">
      <header className="page-heading">
        <div>
          <div className="page-kicker">
            <Icon name={location.kind === 'folder' ? 'folderOpen' : 'monitor'} size={16} />
            <span>{locationName}</span>
          </div>
          <h1>{t('overview.title')}</h1>
          <p>{t('overview.subtitle')}</p>
        </div>
        <button type="button" className="button button-primary" onClick={onNewSnapshot}>
          <Icon name="plus" size={18} />
          {t('overview.newSnapshot')}
        </button>
      </header>

      <section className="stat-grid" aria-label={t('overview.title')}>
        <article className="stat-card">
          <span className="stat-icon">
            <Icon name="archive" size={20} />
          </span>
          <span className="stat-label">{t('overview.statSnapshots')}</span>
          <strong>{formatNumber(snapshots.length, language)}</strong>
          <span className="stat-hint">{t('overview.statSnapshotsHint')}</span>
        </article>
        <article className="stat-card">
          <span className="stat-icon">
            <Icon name="database" size={20} />
          </span>
          <span className="stat-label">{t('overview.statProtected')}</span>
          <strong>{formatBytes(logical, language)}</strong>
          <span className="stat-hint">{t('overview.statProtectedHint')}</span>
        </article>
        <article className="stat-card">
          <span className="stat-icon">
            <Icon name="hardDrive" size={20} />
          </span>
          <span className="stat-label">{t('overview.statStored')}</span>
          <strong>{formatBytes(stored, language)}</strong>
          <span className="stat-hint">{t('overview.statStoredHint')}</span>
        </article>
        <article className="stat-card stat-card-accent">
          <span className="stat-icon">
            <Icon name="layers" size={20} />
          </span>
          <span className="stat-label">{t('overview.statSaved')}</span>
          <strong>{formatPercent(dedupeRatio, language)}</strong>
          <span className="stat-hint">
            {t('overview.statSavedHint', { size: formatBytes(deduped, language) })}
          </span>
        </article>
      </section>

      <div className="overview-grid">
        <section className="card health-card">
          <div className="card-kicker">
            <Icon name="shieldCheck" size={18} />
            {t('overview.healthTitle')}
          </div>
          {verification ? (
            <HealthSummary
              verification={verification}
              onVerify={onVerify}
              onReviewErrors={onReviewErrors}
            />
          ) : (
            <>
              <div className="health-status health-idle">
                <span className="health-icon">
                  <Icon name="shieldCheck" size={25} />
                </span>
                <div>
                  <h2>{t('overview.neverVerified')}</h2>
                  <p>{t('overview.neverVerifiedBody')}</p>
                </div>
              </div>
              <div className="health-actions">
                <button type="button" className="button button-secondary" onClick={onVerify}>
                  <Icon name="shieldCheck" size={17} />
                  {t('overview.verifyNow')}
                </button>
              </div>
            </>
          )}
        </section>

        <section className="card tip-card">
          <span className="tip-icon">
            <Icon name="restore" size={25} />
          </span>
          <h2>{t('overview.tipTitle')}</h2>
          <p>{t('overview.tipBody')}</p>
          <button type="button" className="text-link" onClick={onOpenGuide}>
            {t('overview.openGuide')}
            <Icon name="chevronRight" size={16} className="icon-flip-rtl" />
          </button>
        </section>
      </div>

      <section className="card recent-card">
        <div className="card-heading-row">
          <div>
            <h2>{t('overview.recentTitle')}</h2>
          </div>
          {snapshots.length > 0 ? (
            <button type="button" className="text-link" onClick={onViewSnapshots}>
              {t('overview.viewAll')}
              <Icon name="chevronRight" size={16} className="icon-flip-rtl" />
            </button>
          ) : null}
        </div>
        {recent.length === 0 ? (
          <div className="empty-state empty-state-compact">
            <span className="empty-icon">
              <Icon name="archive" size={25} />
            </span>
            <h3>{t('overview.recentEmpty')}</h3>
            <p>{t('overview.recentEmptyBody')}</p>
            <button type="button" className="button button-primary" onClick={onNewSnapshot}>
              <Icon name="plus" size={18} />
              {t('overview.startBackup')}
            </button>
          </div>
        ) : (
          <div className="snapshot-list">
            {recent.map((snapshot) => (
              <button
                type="button"
                key={snapshot.id}
                className="snapshot-row"
                onClick={() => onOpenSnapshot(snapshot.id)}
                aria-label={t('snapshots.openAria', { label: snapshot.label })}
              >
                <span className="snapshot-row-icon">
                  <Icon name="archive" size={20} />
                </span>
                <span className="snapshot-row-main">
                  <strong>{snapshot.label}</strong>
                  <span className="snapshot-row-meta">
                    <span>{formatDateTime(snapshot.createdAt, language)}</span>
                    <span>{snapshot.sources.join(' · ')}</span>
                  </span>
                </span>
                <span className="snapshot-row-stats">
                  <span>
                    {formatNumber(snapshot.fileCount, language)}
                    <small>{t('snapshots.filesLabel')}</small>
                  </span>
                  <span>
                    {formatBytes(snapshot.logicalBytes, language)}
                    <small>{t('snapshots.sizeLabel')}</small>
                  </span>
                </span>
                <span
                  className={`badge ${snapshot.verifiedAt ? 'badge-success' : 'badge-neutral'}`}
                >
                  <Icon name={snapshot.verifiedAt ? 'checkCircle' : 'clock'} size={14} />
                  {snapshot.verifiedAt ? t('snapshots.verified') : t('snapshots.unverified')}
                </span>
                <Icon
                  name="chevronRight"
                  size={18}
                  className="snapshot-row-chevron icon-flip-rtl"
                />
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
