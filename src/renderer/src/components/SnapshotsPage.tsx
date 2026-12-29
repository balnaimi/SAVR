import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  BackupSet,
  InterfaceMode,
  JobProgress,
  Language,
  Snapshot
} from '../../../shared/types'
import { Icon } from '../icons'
import { formatBytes, formatDateTime, formatNumber } from '../lib'
import Modal from './Modal'
import JobProgressCard from './JobProgressCard'

interface Props {
  sets: BackupSet[]
  language: Language
  notify: (message: string) => void
  onBrowse: (snapshotId: string) => void
  onRestore: (snapshotId: string) => void
  interfaceMode: InterfaceMode
  refreshToken: number
  progress: JobProgress | null
  progressSetName?: string
  onCancel: (jobId: string) => void
}

export default function SnapshotsPage({
  sets,
  language,
  notify,
  onBrowse,
  onRestore,
  interfaceMode,
  refreshToken,
  progress,
  progressSetName,
  onCancel
}: Props) {
  const { t } = useTranslation()
  const simple = interfaceMode === 'simple'
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [loading, setLoading] = useState(true)
  const [setFilter, setSetFilter] = useState<string>('')
  const [confirmForget, setConfirmForget] = useState<Snapshot | null>(null)
  const [retentionSet, setRetentionSet] = useState<BackupSet | null>(null)
  const [retentionIds, setRetentionIds] = useState<string[] | null>(null)
  const [retentionBusy, setRetentionBusy] = useState(false)

  const load = useCallback(
    async (setId?: string): Promise<void> => {
      setLoading(true)
      const result = await window.api.listSnapshots(setId ? { setId } : undefined)
      if (result.ok && result.data) setSnapshots(result.data)
      else if (!result.ok) notify(result.error ?? t('errors.generic'))
      setLoading(false)
    },
    [notify, t]
  )

  useEffect(() => {
    void load(setFilter)
  }, [load, refreshToken, setFilter])

  const setsByTag = useMemo(() => {
    const map = new Map<string, BackupSet>()
    for (const set of sets) map.set(`set:${set.id}`, set)
    return map
  }, [sets])

  const setForSnapshot = (snapshot: Snapshot): BackupSet | null => {
    for (const tag of snapshot.tags) {
      const match = setsByTag.get(tag)
      if (match) return match
      const rawId = tag.startsWith('set:') ? tag.slice(4) : null
      if (rawId) {
        const byId = sets.find((set) => set.id === rawId)
        if (byId) return byId
      }
    }
    return null
  }

  const forget = async (): Promise<void> => {
    if (!confirmForget) return
    const target = confirmForget
    setConfirmForget(null)
    const result = await window.api.forgetSnapshots([target.id])
    if (!result.ok) {
      notify(result.error ?? t('errors.generic'))
      return
    }
    await load(setFilter)
  }

  const runRetention = async (dryRun: boolean): Promise<void> => {
    if (!retentionSet) return
    setRetentionBusy(true)
    try {
      const result = await window.api.applyRetention({ setId: retentionSet.id, dryRun })
      if (!result.ok || !result.data) throw new Error(result.error)
      setRetentionIds(result.data.removed)
      if (!dryRun) {
        notify(
          result.data.removed.length > 0
            ? t('snapshots.retentionApplied', { count: result.data.removed.length })
            : t('snapshots.retentionNone')
        )
        await load(setFilter)
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setRetentionBusy(false)
    }
  }

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title">{t('snapshots.title')}</div>
          <div className="page-subtitle">{t('snapshots.subtitle')}</div>
        </div>
        <div className="toolbar-row">
          <select
            className="filter-select"
            value={setFilter}
            onChange={(event) => setSetFilter(event.target.value)}
          >
            <option value="">{t('snapshots.allSets')}</option>
            {sets.map((set) => (
              <option key={set.id} value={set.id}>
                {set.name}
              </option>
            ))}
          </select>
          <button className="btn btn-secondary btn-sm" onClick={() => void load(setFilter)}>
            <Icon name="refresh" size={14} />
            {t('common2.refresh')}
          </button>
        </div>
      </div>

      <div className="settings-content">
        {progress && (
          <JobProgressCard progress={progress} setName={progressSetName} onCancel={onCancel} />
        )}

        {loading ? (
          <div className="empty">
            <div className="empty-title">{t('snapshots.loading')}</div>
          </div>
        ) : snapshots.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">
              <Icon name="clock" size={24} />
            </div>
            <div className="empty-title">{t('snapshots.empty')}</div>
            <div className="hint">{t('snapshots.emptyHint')}</div>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {!simple && <th>{t('snapshots.id')}</th>}
                  <th>{t('snapshots.time')}</th>
                  <th>{t('snapshots.set')}</th>
                  {!simple && <th>{t('snapshots.files')}</th>}
                  {!simple && <th>{t('snapshots.added')}</th>}
                  {!simple && <th>{t('snapshots.stored')}</th>}
                  <th className="right">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {snapshots.map((snapshot) => {
                  const owner = setForSnapshot(snapshot)
                  return (
                    <tr key={snapshot.id}>
                      {!simple && (
                        <td className="cell-mono" title={snapshot.id}>
                          {snapshot.shortId}
                        </td>
                      )}
                      <td className="cell-mono">{formatDateTime(snapshot.time, language)}</td>
                      <td className="cell-name">{owner?.name ?? '—'}</td>
                      {!simple && (
                        <>
                          <td className="cell-mono">
                            {formatNumber(snapshot.totalFilesProcessed, language)}
                          </td>
                          <td className="cell-mono">{formatBytes(snapshot.dataAdded)}</td>
                          <td className="cell-mono">{formatBytes(snapshot.dataAddedPacked)}</td>
                        </>
                      )}
                      <td>
                        <div className="row-actions">
                          {!simple && (
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={() => onBrowse(snapshot.id)}
                            >
                              <Icon name="eye" size={14} />
                              {t('snapshots.browse')}
                            </button>
                          )}
                          <button
                            className={'btn btn-sm ' + (simple ? 'btn-primary' : 'btn-secondary')}
                            onClick={() => onRestore(snapshot.id)}
                          >
                            <Icon name="download" size={14} />
                            {t('snapshots.restore')}
                          </button>
                          {!simple && (
                            <>
                              <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  setRetentionIds(null)
                                  setRetentionSet(owner)
                                }}
                                disabled={!owner}
                                title={t('snapshots.applyRetention')}
                              >
                                <Icon name="archive" size={14} />
                              </button>
                              <button
                                className="btn btn-danger btn-sm"
                                onClick={() => setConfirmForget(snapshot)}
                                title={t('snapshots.delete')}
                              >
                                <Icon name="trash" size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {confirmForget && (
        <Modal
          title={t('snapshots.delete')}
          onClose={() => setConfirmForget(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setConfirmForget(null)}>
                {t('common.cancel')}
              </button>
              <button className="btn btn-danger" onClick={() => void forget()}>
                {t('common.confirm')}
              </button>
            </>
          }
        >
          <div className="notice warn">
            <Icon name="alert" size={16} />
            <div>{t('snapshots.forgetConfirm', { id: confirmForget.shortId })}</div>
          </div>
        </Modal>
      )}

      {retentionSet && (
        <Modal
          title={t('snapshots.applyRetention')}
          onClose={() => {
            setRetentionSet(null)
            setRetentionIds(null)
          }}
          footer={
            <>
              <button
                className="btn btn-secondary"
                disabled={retentionBusy}
                onClick={() => void runRetention(true)}
              >
                <Icon name="eye" size={15} />
                {t('common2.details')}
              </button>
              <button
                className="btn btn-danger"
                disabled={retentionBusy || retentionIds === null}
                onClick={() => void runRetention(false)}
              >
                <Icon name="trash" size={15} />
                {t('common.confirm')}
              </button>
            </>
          }
        >
          <div className="field">
            <label>{t('snapshots.set')}</label>
            <select
              className="filter-select"
              value={retentionSet.id}
              onChange={(event) => {
                const next = sets.find((set) => set.id === event.target.value)
                if (next) setRetentionSet(next)
                setRetentionIds(null)
              }}
            >
              {sets.map((set) => (
                <option key={set.id} value={set.id}>
                  {set.name}
                </option>
              ))}
            </select>
          </div>
          <div className="hint">
            {t('health.policy', {
              last: retentionSet.retention.keepLast,
              daily: retentionSet.retention.keepDaily,
              weekly: retentionSet.retention.keepWeekly,
              monthly: retentionSet.retention.keepMonthly
            })}
          </div>
          {retentionIds !== null && (
            <div className={'notice ' + (retentionIds.length > 0 ? 'warn' : 'good')}>
              <Icon name={retentionIds.length > 0 ? 'alert' : 'check-circle'} size={16} />
              <div>
                {retentionIds.length > 0
                  ? t('health.removed', { ids: retentionIds.join(', ') })
                  : t('health.removedNone')}
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  )
}
