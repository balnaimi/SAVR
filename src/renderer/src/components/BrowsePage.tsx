import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Language, MountState, Snapshot, SnapshotNode } from '../../../shared/types'
import { Icon } from '../icons'
import { formatBytes, formatDateTime, formatNumber, shortenPath } from '../lib'

interface Props {
  language: Language
  notify: (message: string) => void
  refreshToken: number
  /** snapshot to open when arriving from the Snapshots page */
  preselected: string | null
  onConsumePreselection: () => void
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

function displayPath(path: string): string {
  return path.replace(/^\//, '')
}

/**
 * Browse a snapshot without restoring anything.
 *
 * Two independent ways to look inside: the repository can be mounted read-only so the file
 * manager can browse it like a disk, and the built-in browser lists a snapshot's contents and
 * can pull a single file out to wherever the user wants it.
 */
export default function BrowsePage({
  language,
  notify,
  refreshToken,
  preselected,
  onConsumePreselection
}: Props) {
  const { t } = useTranslation()
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const [snapshotId, setSnapshotId] = useState('')
  const [current, setCurrent] = useState('')
  const [nodes, setNodes] = useState<SnapshotNode[]>([])
  const [loading, setLoading] = useState(false)
  const [mount, setMount] = useState<MountState | null>(null)
  const [mountBusy, setMountBusy] = useState(false)
  const [filter, setFilter] = useState('')
  const [exporting, setExporting] = useState<string | null>(null)

  const loadSnapshots = useCallback(async () => {
    const result = await window.api.listSnapshots()
    if (result.ok && result.data) {
      setSnapshots(result.data)
      setSnapshotId((previous) => previous || result.data?.[0]?.id || '')
    } else if (!result.ok) {
      notify(result.error ?? t('errors.generic'))
    }
  }, [notify, t])

  const loadMount = useCallback(async () => {
    const result = await window.api.mountState()
    if (result.ok && result.data) setMount(result.data)
  }, [])

  useEffect(() => {
    void loadSnapshots()
    void loadMount()
  }, [loadMount, loadSnapshots, refreshToken])

  useEffect(() => {
    if (!preselected) return
    setSnapshotId(preselected)
    setCurrent('')
    onConsumePreselection()
  }, [onConsumePreselection, preselected])

  const loadNodes = useCallback(async () => {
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
  }, [loadNodes, snapshotId])

  const snapshot = snapshots.find((item) => item.id === snapshotId) ?? null

  const entries = useMemo(() => {
    const children = nodes.filter(
      (node) => childOf(node.path, current) !== null && node.path !== `/${current}`
    )
    const needle = filter.trim().toLowerCase()
    return needle ? children.filter((node) => node.name.toLowerCase().includes(needle)) : children
  }, [current, filter, nodes])

  const toggleMount = async (): Promise<void> => {
    setMountBusy(true)
    try {
      const result = mount?.mounted
        ? await window.api.unmountRepository()
        : await window.api.mountRepository()
      if (!result.ok || !result.data) throw new Error(result.error)
      setMount(result.data)
      if (!result.data.mounted && !result.data.fuseAvailable) {
        notify(t(`browse.fuse_${result.data.detail ?? 'unavailable'}`))
      } else {
        notify(result.data.mounted ? t('browse.mounted') : t('browse.unmounted'))
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setMountBusy(false)
    }
  }

  const exportFile = async (node: SnapshotNode): Promise<void> => {
    const target = await window.api.pickExportTarget()
    if (!target.ok || !target.data) return
    setExporting(node.path)
    try {
      const result = await window.api.exportFile({
        snapshotId,
        path: node.path,
        destination: target.data
      })
      if (!result.ok || !result.data) throw new Error(result.error)
      notify(t('browse.exported', { size: formatBytes(result.data.bytes) }))
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setExporting(null)
    }
  }

  /** The selected folder is already mounted, so the file manager can open it directly. */
  const openInFileManager = async (): Promise<void> => {
    const result = await window.api.revealMount()
    if (!result.ok) notify(result.error ?? t('errors.generic'))
  }

  const mountedFolder =
    mount?.mounted && snapshot
      ? `${mount.mountPoint}/snapshots/${snapshot.shortId}/${current}`
      : null

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title">{t('browse.title')}</div>
          <div className="page-subtitle">{t('browse.subtitle')}</div>
        </div>
        <div className="toolbar-row">
          <select
            className="filter-select"
            value={snapshotId}
            onChange={(event) => {
              setSnapshotId(event.target.value)
              setCurrent('')
              setFilter('')
            }}
          >
            <option value="">—</option>
            {snapshots.map((item) => (
              <option key={item.id} value={item.id}>
                {item.shortId} — {formatDateTime(item.time, language)}
              </option>
            ))}
          </select>
          <button className="btn btn-secondary btn-sm" onClick={() => void loadSnapshots()}>
            <Icon name="refresh" size={14} />
            {t('common2.refresh')}
          </button>
        </div>
      </div>

      <div className="settings-content">
        <div className="card">
          <div className="card-title">
            <Icon name="hard-drive" size={16} />
            {t('browse.mountTitle')}
          </div>
          <div className="card-desc">{t('browse.mountDesc')}</div>

          <div className="toolbar-row">
            <button
              className={'btn ' + (mount?.mounted ? 'btn-secondary' : 'btn-primary')}
              disabled={mountBusy || !mount?.fuseAvailable}
              onClick={() => void toggleMount()}
            >
              <Icon name={mount?.mounted ? 'x-circle' : 'play'} size={15} />
              {mountBusy
                ? t('setup.saving')
                : mount?.mounted
                  ? t('browse.unmount')
                  : t('browse.mount')}
            </button>

            {mount?.mounted && (
              <>
                <button className="btn btn-secondary" onClick={() => void openInFileManager()}>
                  <Icon name="external" size={15} />
                  {t('browse.openMounted')}
                </button>
                {mountedFolder && (
                  <span className="mono small" title={mountedFolder}>
                    {shortenPath(mountedFolder, 4)}
                  </span>
                )}
              </>
            )}
          </div>

          {mount && !mount.fuseAvailable && (
            <div className="notice warn">
              <Icon name="alert" size={16} />
              <div>{t(`browse.fuse_${mount.detail ?? 'unavailable'}`)}</div>
            </div>
          )}

          {mount?.mounted && (
            <div className="notice info">
              <Icon name="info" size={16} />
              <div>{t('browse.mountHint')}</div>
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-title">
            <Icon name="folder" size={16} />
            {t('browse.files')}
          </div>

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
            <div className="search-box">
              <Icon name="search" size={14} />
              <input
                type="text"
                value={filter}
                placeholder={t('browse.filter')}
                onChange={(event) => setFilter(event.target.value)}
              />
            </div>
            {current !== '' && (
              <button
                className="btn btn-secondary btn-sm"
                disabled={!snapshot}
                onClick={() => {
                  const folder = nodes.find((node) => displayPath(node.path) === current)
                  if (folder?.type === 'dir') void exportFile(folder)
                }}
              >
                <Icon name="download" size={14} />
                {t('browse.exportFolder')}
              </button>
            )}
          </div>

          {loading ? (
            <div className="hint">{t('restore.loading')}</div>
          ) : !snapshotId ? (
            <div className="hint">{t('restore.snapshotRequired')}</div>
          ) : entries.length === 0 ? (
            <div className="hint">{filter ? t('browse.noMatch') : t('restore.empty')}</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('common.name')}</th>
                    <th>{t('common2.size')}</th>
                    <th>{t('common2.date')}</th>
                    <th className="right">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((node) => {
                    const name = childOf(node.path, current) ?? node.name
                    const isDir = node.type === 'dir'
                    return (
                      <tr key={node.path}>
                        <td className="cell-name">
                          <span className="file-row">
                            <Icon name={isDir ? 'folder' : 'file'} size={15} />
                            {name}
                          </span>
                        </td>
                        <td className="cell-mono">{isDir ? '—' : formatBytes(node.size)}</td>
                        <td className="cell-mono">{formatDateTime(node.mtime, language)}</td>
                        <td>
                          <div className="row-actions">
                            {isDir ? (
                              <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => {
                                  setCurrent(displayPath(node.path))
                                  setFilter('')
                                }}
                              >
                                <Icon name="folder" size={14} />
                                {t('browse.openFolder')}
                              </button>
                            ) : (
                              <button
                                className="btn btn-primary btn-sm"
                                disabled={exporting === node.path}
                                onClick={() => void exportFile(node)}
                              >
                                <Icon name="download" size={14} />
                                {exporting === node.path
                                  ? t('browse.exporting')
                                  : t('browse.exportFile')}
                              </button>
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

          {snapshot && (
            <div className="detail-grid browse-summary">
              <div className="detail-item">
                <div className="label">{t('snapshots.files')}</div>
                <div className="value mono">
                  {formatNumber(snapshot.totalFilesProcessed, language)}
                </div>
              </div>
              <div className="detail-item">
                <div className="label">{t('snapshots.stored')}</div>
                <div className="value mono">{formatBytes(snapshot.dataAddedPacked)}</div>
              </div>
              <div className="detail-item">
                <div className="label">{t('snapshots.tags')}</div>
                <div className="value mono">{snapshot.tags.join(', ') || '—'}</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
