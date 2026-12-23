import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useI18n } from '@/i18n'
import { useErrorText } from '@/hooks/useErrorText'
import { formatBytes, formatDateTime, formatNumber } from '@/lib/format'
import { buildRestoreSelection } from '@/lib/restore'
import { collectFiles, buildTree, findNode, type TreeNode } from '@/lib/tree'
import type { RestoreSelection, VaultManifest } from '@/lib/types'
import { loadManifest, type VaultSession } from '@/lib/vault'
import { Alert } from '@/components/Alert'
import { Icon, Spinner } from '@/components/Icon'
import { RestoreDialog } from './RestoreDialog'

interface SnapshotPageProps {
  session: VaultSession
  snapshotId: string
  onBack: () => void
  onVerify: (snapshotId: string) => void
  onRequestDelete: (snapshotId: string) => void
}

interface RestoreRequest {
  scope: 'all' | 'selection'
  selection: RestoreSelection
}

interface FolderCheckboxProps {
  checked: boolean
  indeterminate: boolean
  disabled: boolean
  label: string
  onChange: (checked: boolean) => void
}

function FolderCheckbox({
  checked,
  indeterminate,
  disabled,
  label,
  onChange
}: FolderCheckboxProps) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate
  }, [indeterminate])
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      aria-label={label}
      onChange={(event) => onChange(event.target.checked)}
    />
  )
}

function Checkbox({
  checked,
  disabled,
  label,
  onChange
}: {
  checked: boolean
  disabled?: boolean
  label: string
  onChange: (checked: boolean) => void
}) {
  return (
    <input
      type="checkbox"
      checked={checked}
      disabled={disabled}
      aria-label={label}
      onChange={(event) => onChange(event.target.checked)}
    />
  )
}

export function SnapshotPage({
  session,
  snapshotId,
  onBack,
  onVerify,
  onRequestDelete
}: SnapshotPageProps) {
  const { t, language } = useI18n()
  const describeError = useErrorText()
  const snapshot = session.index.snapshots.find((entry) => entry.id === snapshotId)
  const [manifest, setManifest] = useState<VaultManifest | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(Boolean(snapshot))
  const [reloadToken, setReloadToken] = useState(0)
  const [currentPath, setCurrentPath] = useState('')
  const [query, setQuery] = useState('')
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set())
  const [restoreRequest, setRestoreRequest] = useState<RestoreRequest | null>(null)

  const manifestId = snapshot?.manifestId
  useEffect(() => {
    if (!snapshot || !manifestId) {
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    setLoadError(null)
    loadManifest(session, manifestId)
      .then((loaded) => {
        if (!active) return
        setManifest(loaded)
      })
      .catch((error: unknown) => {
        if (!active) return
        setLoadError(describeError(error))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
    // The session keys and store stay stable while the same snapshot is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manifestId, reloadToken])

  useEffect(() => {
    setCurrentPath('')
    setQuery('')
    setSelectedFiles(new Set())
  }, [snapshotId])

  const tree = useMemo(() => (manifest ? buildTree(manifest) : null), [manifest])
  const currentNode = tree && !query.trim() ? (findNode(tree, currentPath) ?? tree) : null
  const searchMatches = useMemo(() => {
    if (!manifest || !query.trim()) return []
    const normalized = query.trim().toLocaleLowerCase(language)
    return manifest.files.filter((file) =>
      file.path.toLocaleLowerCase(language).includes(normalized)
    )
  }, [language, manifest, query])

  const toggleFiles = useCallback((paths: string[], checked: boolean) => {
    setSelectedFiles((current) => {
      const next = new Set(current)
      for (const path of paths) {
        if (checked) next.add(path)
        else next.delete(path)
      }
      return next
    })
  }, [])

  const selectAll = (): void => {
    if (!manifest) return
    setSelectedFiles(new Set(manifest.files.map((file) => file.path)))
  }

  if (!snapshot) {
    return (
      <div className="page-container">
        <button type="button" className="text-link" onClick={onBack}>
          <Icon name="arrowLeft" size={16} className="icon-flip-rtl" />
          {t('snapshot.back')}
        </button>
        <div className="empty-card">
          <span className="empty-icon">
            <Icon name="alertTriangle" size={27} />
          </span>
          <h2>{t('snapshot.loadFailedTitle')}</h2>
          <p>{t('errors.snapshot_not_found')}</p>
        </div>
      </div>
    )
  }

  const openRestoreAll = (): void => {
    if (!manifest) return
    setRestoreRequest({ scope: 'all', selection: buildRestoreSelection(manifest, 'all') })
  }

  const openRestoreSelected = (): void => {
    if (!manifest || selectedFiles.size === 0) return
    setRestoreRequest({
      scope: 'selection',
      selection: buildRestoreSelection(manifest, [...selectedFiles])
    })
  }

  const breadcrumbSegments = currentPath ? currentPath.split('/') : []
  const selectedCount = selectedFiles.size
  const queryActive = query.trim().length > 0

  const renderFileRow = (
    path: string,
    name: string,
    size: number,
    mtimeMs: number,
    subtitle?: string
  ) => {
    const checked = selectedFiles.has(path)
    return (
      <div className="file-row" key={path}>
        <span className="file-check">
          <Checkbox
            checked={checked}
            label={t('snapshot.selectFileAria', { name })}
            onChange={(next) => {
              setSelectedFiles((current) => {
                const updated = new Set(current)
                if (next) updated.add(path)
                else updated.delete(path)
                return updated
              })
            }}
          />
        </span>
        <span className="file-icon">
          <Icon name="file" size={18} />
        </span>
        <span className="file-name">
          <strong>{name}</strong>
          {subtitle ? (
            <span className="file-path-line" dir="ltr">
              {subtitle}
            </span>
          ) : null}
        </span>
        <span className="file-size">{formatBytes(size, language)}</span>
        <span className="file-date">
          {formatDateTime(new Date(mtimeMs).toISOString(), language)}
        </span>
      </div>
    )
  }

  const renderFolderRow = (node: TreeNode) => {
    const files = collectFiles(node)
    const allPaths = files.map((file) => file.path)
    const selected = allPaths.filter((path) => selectedFiles.has(path)).length
    const checked = files.length > 0 && selected === files.length
    const indeterminate = selected > 0 && selected < files.length
    return (
      <div className="file-row file-row-folder" key={node.path}>
        <span className="file-check">
          <FolderCheckbox
            checked={checked}
            indeterminate={indeterminate}
            disabled={files.length === 0}
            label={t('snapshot.selectFolderAria', { name: node.name })}
            onChange={(next) => toggleFiles(allPaths, next)}
          />
        </span>
        <button
          type="button"
          className="folder-open-button"
          onClick={() => setCurrentPath(node.path)}
          aria-label={t('snapshot.openFolderAria', { name: node.name })}
        >
          <span className="file-icon folder-icon">
            <Icon name="folder" size={18} />
          </span>
          <strong>{node.name}</strong>
          <Icon name="chevronRight" size={16} className="icon-flip-rtl" />
        </button>
      </div>
    )
  }

  let browserContent: ReactNode
  if (loading) {
    browserContent = (
      <div className="loading-inline">
        <Spinner />
        {t('snapshot.loading')}
      </div>
    )
  } else if (loadError) {
    browserContent = (
      <Alert tone="error" title={t('snapshot.loadFailedTitle')}>
        <p>{t('snapshot.loadFailedBody')}</p>
        <p className="alert-detail">{loadError}</p>
        <button
          type="button"
          className="button button-secondary button-sm"
          onClick={() => setReloadToken((value) => value + 1)}
        >
          <Icon name="refresh" size={16} />
          {t('common.retry')}
        </button>
      </Alert>
    )
  } else if (!manifest || !tree) {
    browserContent = null
  } else if (queryActive) {
    browserContent =
      searchMatches.length === 0 ? (
        <div className="empty-state empty-state-compact">
          <span className="empty-icon">
            <Icon name="search" size={24} />
          </span>
          <p>{t('snapshot.noMatches')}</p>
        </div>
      ) : (
        <div className="file-list">
          {searchMatches.map((file) => {
            const segments = file.path.split('/')
            const name = segments[segments.length - 1] ?? file.path
            return renderFileRow(file.path, name, file.size, file.mtimeMs, file.path)
          })}
        </div>
      )
  } else if (currentNode) {
    const folders = currentNode.children.filter((child) => child.type === 'dir')
    const files = currentNode.children.filter((child) => child.type === 'file')
    browserContent =
      folders.length === 0 && files.length === 0 ? (
        <div className="empty-state empty-state-compact">
          <span className="empty-icon">
            <Icon name="folderOpen" size={24} />
          </span>
          <p>{t('snapshot.emptyFolder')}</p>
        </div>
      ) : (
        <div className="file-list">
          {folders.map(renderFolderRow)}
          {files.map((file) => renderFileRow(file.path, file.name, file.size, file.mtimeMs))}
        </div>
      )
  } else {
    browserContent = (
      <div className="empty-state empty-state-compact">
        <p>{t('snapshot.emptyFolder')}</p>
      </div>
    )
  }

  return (
    <div className="page-container snapshot-page">
      <button type="button" className="text-link snapshot-back" onClick={onBack}>
        <Icon name="arrowLeft" size={16} className="icon-flip-rtl" />
        {t('snapshot.back')}
      </button>

      <header className="page-heading snapshot-heading">
        <div>
          <div className="snapshot-title-row">
            <h1>{snapshot.label}</h1>
            <span
              className={`badge ${snapshot.verifiedAt ? 'badge-success' : 'badge-neutral'}`}
              title={
                snapshot.verifiedAt
                  ? t('snapshot.verifiedOn', {
                      date: formatDateTime(snapshot.verifiedAt, language)
                    })
                  : t('snapshot.notVerified')
              }
            >
              <Icon name={snapshot.verifiedAt ? 'checkCircle' : 'clock'} size={14} />
              {snapshot.verifiedAt
                ? t('snapshot.verifiedOn', { date: formatDateTime(snapshot.verifiedAt, language) })
                : t('snapshot.notVerified')}
            </span>
          </div>
          <p>
            {t('snapshot.created', { date: formatDateTime(snapshot.createdAt, language) })}
            {' · '}
            {snapshot.sources.join(' · ')}
          </p>
        </div>
        <div className="snapshot-actions">
          <button
            type="button"
            className="button button-secondary"
            onClick={() => onVerify(snapshot.id)}
            disabled={!manifest}
          >
            <Icon name="shieldCheck" size={17} />
            {t('snapshot.verify')}
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={openRestoreAll}
            disabled={!manifest}
          >
            <Icon name="restore" size={17} />
            {t('snapshot.restoreAll')}
          </button>
          <button
            type="button"
            className="icon-button icon-button-danger"
            onClick={() => onRequestDelete(snapshot.id)}
            aria-label={t('snapshot.delete')}
            title={t('snapshot.delete')}
          >
            <Icon name="trash" size={18} />
          </button>
        </div>
      </header>

      <section className="stat-grid stat-grid-compact" aria-label={snapshot.label}>
        <article className="stat-card">
          <span className="stat-icon">
            <Icon name="file" size={20} />
          </span>
          <span className="stat-label">{t('snapshot.files')}</span>
          <strong>{formatNumber(snapshot.fileCount, language)}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-icon">
            <Icon name="database" size={20} />
          </span>
          <span className="stat-label">{t('snapshot.size')}</span>
          <strong>{formatBytes(snapshot.logicalBytes, language)}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-icon">
            <Icon name="hardDrive" size={20} />
          </span>
          <span className="stat-label">{t('snapshot.stored')}</span>
          <strong>{formatBytes(snapshot.storedBytes, language)}</strong>
        </article>
        <article className="stat-card">
          <span className="stat-icon">
            <Icon name="layers" size={20} />
          </span>
          <span className="stat-label">{t('snapshot.deduped')}</span>
          <strong>{formatBytes(snapshot.dedupedBytes, language)}</strong>
        </article>
      </section>

      {manifest && manifest.files.length === 0 ? (
        <Alert tone="info">{t('snapshot.emptySnapshot')}</Alert>
      ) : null}

      <section className="card file-browser-card">
        <div className="file-browser-toolbar">
          <label className="search-field" htmlFor="snapshot-file-search">
            <span className="sr-only">{t('snapshot.searchLabel')}</span>
            <Icon name="search" size={18} />
            <input
              id="snapshot-file-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('snapshot.searchPlaceholder')}
              autoComplete="off"
              disabled={!manifest}
            />
          </label>
          <div className="file-browser-actions">
            <span className="selection-count">
              {t('snapshot.selected', { count: formatNumber(selectedCount, language) })}
            </span>
            <button
              type="button"
              className="button button-secondary button-sm"
              onClick={selectAll}
              disabled={
                !manifest || manifest.files.length === 0 || selectedCount === manifest.files.length
              }
            >
              {t('snapshot.selectAll')}
            </button>
            <button
              type="button"
              className="button button-quiet button-sm"
              onClick={() => setSelectedFiles(new Set())}
              disabled={selectedCount === 0}
            >
              {t('snapshot.clearSelection')}
            </button>
            <button
              type="button"
              className="button button-primary button-sm"
              onClick={openRestoreSelected}
              disabled={selectedCount === 0}
            >
              <Icon name="restore" size={16} />
              {t('snapshot.restoreSelected')}
            </button>
          </div>
        </div>

        {!queryActive && !loading && manifest ? (
          <nav className="breadcrumbs" aria-label={t('snapshot.breadcrumbAria')}>
            <button
              type="button"
              className="breadcrumb"
              onClick={() => setCurrentPath('')}
              aria-current={currentPath === '' ? 'location' : undefined}
            >
              {t('snapshot.rootCrumb')}
            </button>
            {breadcrumbSegments.map((segment, index) => {
              const path = breadcrumbSegments.slice(0, index + 1).join('/')
              return (
                <span className="breadcrumb-part" key={path}>
                  <Icon name="chevronRight" size={15} className="icon-flip-rtl" />
                  <button
                    type="button"
                    className="breadcrumb"
                    onClick={() => setCurrentPath(path)}
                    aria-current={path === currentPath ? 'location' : undefined}
                  >
                    {segment}
                  </button>
                </span>
              )
            })}
          </nav>
        ) : null}

        {browserContent}
      </section>

      {restoreRequest ? (
        <RestoreDialog
          session={session}
          snapshot={snapshot}
          scope={restoreRequest.scope}
          selection={restoreRequest.selection}
          onClose={() => setRestoreRequest(null)}
        />
      ) : null}
    </div>
  )
}
