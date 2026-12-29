import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  InterfaceMode,
  JobProgress,
  Language,
  Snapshot,
  SnapshotNode
} from '../../../shared/types'
import { Icon } from '../icons'
import { formatBytes, formatDateTime, toSnapshotPath } from '../lib'
import JobProgressCard from './JobProgressCard'

type Overwrite = 'always' | 'if-changed' | 'if-newer' | 'never'

interface Props {
  language: Language
  notify: (message: string) => void
  preselected: string | null
  interfaceMode: InterfaceMode
  progress: JobProgress | null
  progressSetName?: string
  onCancel: (jobId: string) => void
  refreshToken: number
}

function displayPath(path: string): string {
  return path.replace(/^\//, '')
}

function parentOf(path: string): string {
  const trimmed = path.replace(/\/+$/, '')
  const index = trimmed.lastIndexOf('/')
  if (index <= 0) return ''
  return trimmed.slice(0, index)
}

function childOf(nodePath: string, current: string): string | null {
  const prefix = current === '' ? '' : `${current}/`
  if (!nodePath.startsWith(prefix)) return null
  const rest = nodePath.slice(prefix.length)
  if (!rest) return null
  const segment = rest.split('/')[0]
  return segment || null
}

export default function RestorePage({
  language,
  notify,
  preselected,
  interfaceMode,
  progress,
  progressSetName,
  onCancel,
  refreshToken
}: Props) {
  const { t } = useTranslation()
  const simple = interfaceMode === 'simple'
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [snapshotId, setSnapshotId] = useState<string>('')
  const [current, setCurrent] = useState('')
  const [nodes, setNodes] = useState<SnapshotNode[]>([])
  const [loading, setLoading] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [target, setTarget] = useState('')
  const [overwrite, setOverwrite] = useState<Overwrite>('if-newer')
  const [dryRun, setDryRun] = useState(false)
  const [keepReplaced, setKeepReplaced] = useState(true)
  const [atRisk, setAtRisk] = useState<{ files: number; bytes: number } | null>(null)

  const loadSnapshots = useCallback(async (): Promise<void> => {
    const result = await window.api.listSnapshots()
    if (result.ok && result.data) {
      setSnapshots(result.data)
      setSnapshotId((previous) => previous || result.data?.[0]?.id || '')
    } else if (!result.ok) {
      notify(result.error ?? t('errors.generic'))
    }
  }, [notify, t])

  useEffect(() => {
    void loadSnapshots()
  }, [loadSnapshots, refreshToken])

  useEffect(() => {
    if (preselected) {
      setSnapshotId(preselected)
      setCurrent('')
      setSelected([])
    }
  }, [preselected])

  const loadNodes = useCallback(async (): Promise<void> => {
    const result = await window.api.listSnapshotNodes({
      snapshotId,
      path: current ? `/${current}` : undefined
    })
    if (result.ok && result.data) setNodes(result.data)
    else if (!result.ok) notify(result.error ?? t('errors.generic'))
    setLoading(false)
  }, [current, notify, snapshotId, t])

  useEffect(() => {
    if (!snapshotId) {
      setNodes([])
      return
    }
    setLoading(true)
    void loadNodes()
  }, [loadNodes, refreshToken, snapshotId])

  const snapshot = snapshots.find((item) => item.id === snapshotId) ?? null

  const entries = nodes.filter(
    (node) => childOf(node.path, current) !== null && node.path !== `/${current}`
  )

  const toggle = (path: string): void => {
    setSelected((previous) =>
      previous.includes(path) ? previous.filter((item) => item !== path) : [...previous, path]
    )
  }

  const pickTarget = async (): Promise<void> => {
    const result = await window.api.pickDirectory()
    if (result.ok && result.data && result.data.length > 0) setTarget(result.data[0])
  }

  useEffect(() => {
    if (!snapshotId || !target) {
      setAtRisk(null)
      return
    }
    let cancelled = false
    void window.api
      .replacedFileSummary({ snapshotId, target, includes: selected.map(toSnapshotPath) })
      .then((result) => {
        if (!cancelled && result.ok && result.data) setAtRisk(result.data)
      })
    return () => {
      cancelled = true
    }
  }, [snapshotId, selected, target])

  const start = useCallback(async () => {
    if (!snapshot) {
      notify(t('restore.snapshotRequired'))
      return
    }
    if (!target) {
      notify(t('restore.targetRequired'))
      return
    }
    const result = await window.api.startRestore({
      snapshotId: snapshot.id,
      target,
      includes: selected.map(toSnapshotPath),
      excludes: [],
      overwrite,
      dryRun,
      // Never destroy the files that are about to be overwritten.
      keepReplaced
    })
    if (!result.ok || !result.data) {
      notify(result.error ?? t('errors.generic'))
      return
    }
    const job = result.data
    if (job.status === 'done') notify(t('restore.done'))
    else if (job.errorLines.length > 0) notify(job.errorLines[0])
  }, [dryRun, notify, overwrite, selected, snapshot, t, target])

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title">{t('restore.title')}</div>
          <div className="page-subtitle">{t('restore.subtitle')}</div>
        </div>
        <div className="toolbar-row">
          <button className="btn btn-secondary btn-sm" onClick={() => setSelected([])}>
            <Icon name="x-circle" size={14} />
            {t('restore.selectNone')}
          </button>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => setSelected(entries.map((node) => node.path))}
          >
            <Icon name="check" size={14} />
            {t('restore.selectAll')}
          </button>
        </div>
      </div>

      <div className="settings-content">
        {progress && (
          <JobProgressCard progress={progress} setName={progressSetName} onCancel={onCancel} />
        )}

        <div className="card">
          <div className="form-row">
            <div className="field">
              <label htmlFor="restore-snapshot">{t('restore.chooseSnapshot')}</label>
              <select
                id="restore-snapshot"
                className="filter-select"
                value={snapshotId}
                onChange={(event) => {
                  setSnapshotId(event.target.value)
                  setCurrent('')
                  setSelected([])
                }}
              >
                <option value="">—</option>
                {snapshots.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.shortId} — {formatDateTime(item.time, language)}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="restore-target">{t('restore.chooseTarget')}</label>
              <div className="toolbar-row">
                <input
                  id="restore-target"
                  type="text"
                  value={target}
                  onChange={(event) => setTarget(event.target.value)}
                />
                <button className="btn btn-secondary" onClick={() => void pickTarget()}>
                  <Icon name="folder" size={15} />
                  {t('restore.pickTarget')}
                </button>
              </div>
            </div>
          </div>

          {!simple && (
            <div className="form-row">
              <div className="field">
                <label htmlFor="restore-overwrite">{t('restore.overwrite')}</label>
                <select
                  id="restore-overwrite"
                  className="filter-select"
                  value={overwrite}
                  onChange={(event) => setOverwrite(event.target.value as Overwrite)}
                >
                  <option value="always">{t('restore.overwriteAlways')}</option>
                  <option value="if-changed">{t('restore.overwriteIfChanged')}</option>
                  <option value="if-newer">{t('restore.overwriteIfNewer')}</option>
                  <option value="never">{t('restore.overwriteNever')}</option>
                </select>
              </div>
              <div className="field">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={dryRun}
                    onChange={(event) => setDryRun(event.target.checked)}
                  />
                  {t('restore.dryRun')}
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={keepReplaced}
                    disabled={dryRun}
                    onChange={(event) => setKeepReplaced(event.target.checked)}
                  />
                  {t('restore.keepReplaced')}
                </label>
                <div className="hint">{t('restore.keepReplacedHint')}</div>
              </div>
            </div>
          )}

          <div className="toolbar-row">
            <button
              className="btn btn-primary"
              onClick={() => void start()}
              disabled={!snapshotId || !target}
            >
              <Icon name="download" size={16} />
              {t('restore.start')}
            </button>
            <span className="muted small">
              {selected.length > 0
                ? t('restore.selected', { count: selected.length })
                : t('restore.wholeSnapshot')}
            </span>
            {keepReplaced && !dryRun && atRisk && atRisk.files > 0 && (
              <span className="badge amber">
                <Icon name="alert" size={11} />
                {t('restore.replacedSummary', {
                  count: atRisk.files,
                  size: formatBytes(atRisk.bytes)
                })}
              </span>
            )}
          </div>
          {simple && <div className="hint">{t('restore.simpleHint')}</div>}
        </div>

        <div className="card">
          <div className="toolbar-row">
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => setCurrent(parentOf(current))}
              disabled={current === ''}
            >
              <Icon name="arrow-left" size={14} />
              {t('common2.back')}
            </button>
            <span className="mono">/{current}</span>
          </div>

          {loading ? (
            <div className="hint">{t('restore.loading')}</div>
          ) : entries.length === 0 ? (
            <div className="hint">
              {snapshotId ? t('restore.empty') : t('restore.snapshotRequired')}
            </div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th />
                    <th>{t('common.name')}</th>
                    <th>{t('common2.size')}</th>
                    <th>{t('common2.date')}</th>
                    <th className="right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((node) => {
                    const name = childOf(node.path, current) ?? node.name
                    const isSelected = selected.includes(node.path)
                    return (
                      <tr key={node.path}>
                        <td>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggle(node.path)}
                          />
                        </td>
                        <td className="cell-name">
                          <span className="file-row">
                            <Icon name={node.type === 'dir' ? 'folder' : 'file'} size={15} />
                            {name}
                          </span>
                        </td>
                        <td className="cell-mono">
                          {node.type === 'dir' ? '—' : formatBytes(node.size)}
                        </td>
                        <td className="cell-mono">{formatDateTime(node.mtime, language)}</td>
                        <td>
                          {node.type === 'dir' && (
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => setCurrent(displayPath(node.path))}
                            >
                              <Icon name="folder" size={14} />
                              {t('common2.open')}
                            </button>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
