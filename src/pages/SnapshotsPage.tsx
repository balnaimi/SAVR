import { useMemo, useState } from 'react'
import { useI18n } from '@/i18n'
import { formatBytes, formatDateTime, formatNumber } from '@/lib/format'
import type { Snapshot } from '@/lib/types'
import type { VaultSession } from '@/lib/vault'
import { Icon } from '@/components/Icon'

interface SnapshotsPageProps {
  session: VaultSession
  onNewSnapshot: () => void
  onOpenSnapshot: (snapshotId: string) => void
  onRequestDelete: (snapshot: Snapshot) => void
}

export function SnapshotsPage({
  session,
  onNewSnapshot,
  onOpenSnapshot,
  onRequestDelete
}: SnapshotsPageProps) {
  const { t, language } = useI18n()
  const [query, setQuery] = useState('')
  const allSnapshots = useMemo(
    () => [...session.index.snapshots].reverse(),
    [session.index.snapshots]
  )
  const normalizedQuery = query.trim().toLocaleLowerCase(language)
  const snapshots = normalizedQuery
    ? allSnapshots.filter((snapshot) => {
        const haystack = [snapshot.label, ...snapshot.sources].join(' ').toLocaleLowerCase(language)
        return haystack.includes(normalizedQuery)
      })
    : allSnapshots

  return (
    <div className="page-container">
      <header className="page-heading">
        <div>
          <h1>{t('snapshots.title')}</h1>
          <p>{t('snapshots.subtitle')}</p>
        </div>
        <button type="button" className="button button-primary" onClick={onNewSnapshot}>
          <Icon name="plus" size={18} />
          {t('snapshots.newSnapshot')}
        </button>
      </header>

      {allSnapshots.length > 0 ? (
        <div className="snapshots-toolbar">
          <label className="search-field" htmlFor="snapshot-search">
            <span className="sr-only">{t('snapshots.searchLabel')}</span>
            <Icon name="search" size={18} />
            <input
              id="snapshot-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('snapshots.searchPlaceholder')}
              autoComplete="off"
            />
          </label>
        </div>
      ) : null}

      {allSnapshots.length === 0 ? (
        <div className="empty-card">
          <span className="empty-icon">
            <Icon name="archive" size={27} />
          </span>
          <h2>{t('snapshots.emptyTitle')}</h2>
          <p>{t('snapshots.emptyBody')}</p>
          <button type="button" className="button button-primary" onClick={onNewSnapshot}>
            <Icon name="plus" size={18} />
            {t('snapshots.newSnapshot')}
          </button>
        </div>
      ) : snapshots.length === 0 ? (
        <div className="empty-card">
          <span className="empty-icon">
            <Icon name="search" size={27} />
          </span>
          <h2>{t('snapshots.noResultsTitle')}</h2>
          <p>{t('snapshots.noResultsBody')}</p>
        </div>
      ) : (
        <div className="snapshots-grid">
          {snapshots.map((snapshot) => (
            <article className="snapshot-card" key={snapshot.id}>
              <button
                type="button"
                className="snapshot-card-main"
                onClick={() => onOpenSnapshot(snapshot.id)}
                aria-label={t('snapshots.openAria', { label: snapshot.label })}
              >
                <span className="snapshot-card-top">
                  <span className="snapshot-card-icon">
                    <Icon name="archive" size={21} />
                  </span>
                  <span className="snapshot-card-title">
                    <strong>{snapshot.label}</strong>
                    <span>{formatDateTime(snapshot.createdAt, language)}</span>
                  </span>
                  <span
                    className={`badge ${snapshot.verifiedAt ? 'badge-success' : 'badge-neutral'}`}
                    title={
                      snapshot.verifiedAt
                        ? t('snapshots.verifiedOn', {
                            date: formatDateTime(snapshot.verifiedAt, language)
                          })
                        : undefined
                    }
                  >
                    <Icon name={snapshot.verifiedAt ? 'checkCircle' : 'clock'} size={14} />
                    {snapshot.verifiedAt ? t('snapshots.verified') : t('snapshots.unverified')}
                  </span>
                </span>
                <span className="snapshot-card-sources">
                  {snapshot.sources.map((source) => (
                    <span className="source-chip" key={source}>
                      <Icon name="folder" size={13} />
                      {source}
                    </span>
                  ))}
                </span>
                <span className="snapshot-card-stats">
                  <span>
                    <small>{t('snapshots.filesLabel')}</small>
                    <strong>{formatNumber(snapshot.fileCount, language)}</strong>
                  </span>
                  <span>
                    <small>{t('snapshots.sizeLabel')}</small>
                    <strong>{formatBytes(snapshot.logicalBytes, language)}</strong>
                  </span>
                  <span>
                    <small>{t('snapshots.storedLabel')}</small>
                    <strong>{formatBytes(snapshot.storedBytes, language)}</strong>
                  </span>
                </span>
              </button>
              <div className="snapshot-card-footer">
                <span className="snapshot-dedupe">
                  {t('snapshots.dedupedLabel')}: {formatBytes(snapshot.dedupedBytes, language)}
                </span>
                <button
                  type="button"
                  className="icon-button icon-button-danger"
                  onClick={() => onRequestDelete(snapshot)}
                  aria-label={t('snapshots.deleteAria', { label: snapshot.label })}
                  title={t('snapshots.delete')}
                >
                  <Icon name="trash" size={17} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
