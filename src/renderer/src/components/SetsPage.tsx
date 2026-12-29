import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  BackupSet,
  FileCategory,
  InterfaceMode,
  RepositoryConfig,
  FilterRules,
  JobProgress,
  JobResult,
  Language,
  ScheduleSpec,
  SelectionPreview
} from '../../../shared/types'
import { DEFAULT_RETENTION, DEFAULT_RULES, DEFAULT_SCHEDULE } from '../../../shared/types'
import { Icon, type IconName } from '../icons'
import { formatBytes, formatDateTime, formatNumber, parseExtensionList } from '../lib'
import Modal from './Modal'
import JobProgressCard, { JobResultCard } from './JobProgressCard'
import ScheduleEditor from './ScheduleEditor'

export const CATEGORY_ICON: Record<FileCategory, IconName> = {
  images: 'image',
  videos: 'film',
  audio: 'music',
  documents: 'file-text',
  archives: 'archive',
  code: 'code',
  other: 'file'
}

const CATEGORY_ORDER: FileCategory[] = [
  'images',
  'videos',
  'audio',
  'documents',
  'archives',
  'code',
  'other'
]

interface Props {
  sets: BackupSet[]
  language: Language
  notify: (message: string) => void
  onReload: () => Promise<void>
  onRun: (setId: string) => void
  busySetId: string | null
  progress: JobProgress | null
  progressSetName?: string
  lastResult: JobResult | null
  statuses: Record<
    string,
    { lastSuccessAt: string | null; stale: boolean; lastStatus: string | null }
  >
  repositories: RepositoryConfig[]
  activeRepositoryId: string | null
  interfaceMode: InterfaceMode
  onCancel: (jobId: string) => void
}

interface DraftState {
  id: string | null
  name: string
  roots: string[]
  rules: FilterRules
  schedule: ScheduleSpec
  repoId: string
  compression: string
  keepLast: number
  keepDaily: number
  keepWeekly: number
  keepMonthly: number
}

function statusKey(
  status: { stale: boolean; lastStatus: string | null } | undefined
): 'ok' | 'stale' | 'failed' | 'never' {
  if (!status) return 'never'
  if (status.lastStatus === 'failed') return 'failed'
  if (status.stale) return 'stale'
  if (status.lastStatus === 'done') return 'ok'
  return 'never'
}

function statusTone(status: { stale: boolean; lastStatus: string | null } | undefined): string {
  switch (statusKey(status)) {
    case 'ok':
      return 'green'
    case 'failed':
      return 'red'
    case 'stale':
      return 'amber'
    default:
      return 'slate'
  }
}

function newDraft(defaultRepoId: string, interfaceMode: InterfaceMode): DraftState {
  const rules: FilterRules = {
    ...DEFAULT_RULES,
    excludeDirs: [...DEFAULT_RULES.excludeDirs]
  }
  // Simple mode should protect everything in the chosen folders by default.
  if (interfaceMode === 'simple') rules.mode = 'all'
  return {
    id: null,
    name: '',
    roots: [],
    rules,
    schedule: { ...DEFAULT_SCHEDULE },
    repoId: defaultRepoId,
    compression: '',
    keepLast: DEFAULT_RETENTION.keepLast,
    keepDaily: DEFAULT_RETENTION.keepDaily,
    keepWeekly: DEFAULT_RETENTION.keepWeekly,
    keepMonthly: DEFAULT_RETENTION.keepMonthly
  }
}

function draftFromSet(set: BackupSet, defaultRepoId: string): DraftState {
  return {
    id: set.id,
    name: set.name,
    roots: [...set.roots],
    rules: {
      ...DEFAULT_RULES,
      ...set.rules,
      categories: [...set.rules.categories],
      extensions: [...set.rules.extensions],
      excludedExtensions: [...set.rules.excludedExtensions],
      excludeDirs: [...set.rules.excludeDirs]
    },
    schedule: { ...DEFAULT_SCHEDULE, ...(set.schedule ?? {}) },
    repoId: set.repoId || defaultRepoId,
    compression: set.compression ?? '',
    keepLast: set.retention?.keepLast ?? DEFAULT_RETENTION.keepLast,
    keepDaily: set.retention?.keepDaily ?? DEFAULT_RETENTION.keepDaily,
    keepWeekly: set.retention?.keepWeekly ?? DEFAULT_RETENTION.keepWeekly,
    keepMonthly: set.retention?.keepMonthly ?? DEFAULT_RETENTION.keepMonthly
  }
}

export default function SetsPage({
  sets,
  language,
  notify,
  onReload,
  onRun,
  busySetId,
  progress,
  progressSetName,
  lastResult,
  statuses,
  repositories,
  activeRepositoryId,
  interfaceMode,
  onCancel
}: Props) {
  const { t } = useTranslation()
  const simple = interfaceMode === 'simple'
  const defaultRepoId = activeRepositoryId ?? repositories[0]?.id ?? ''
  const [draft, setDraft] = useState<DraftState | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<BackupSet | null>(null)
  const [dismissedResult, setDismissedResult] = useState<string | null>(null)

  const openNew = (): void => setDraft(newDraft(defaultRepoId, interfaceMode))
  const openEdit = (set: BackupSet): void => setDraft(draftFromSet(set, defaultRepoId))

  const save = async (): Promise<void> => {
    if (!draft) return
    setSaving(true)
    try {
      const rules = draft.rules
      if (draft.id) {
        const existing = sets.find((item) => item.id === draft.id)
        if (!existing) return
        const result = await window.api.updateSet({
          ...existing,
          name: draft.name,
          roots: draft.roots,
          rules,
          schedule: draft.schedule,
          repoId: draft.repoId,
          compression: draft.compression,
          retention: {
            keepLast: draft.keepLast,
            keepDaily: draft.keepDaily,
            keepWeekly: draft.keepWeekly,
            keepMonthly: draft.keepMonthly
          }
        })
        if (!result.ok) throw new Error(result.error)
      } else {
        const created = await window.api.createSet({
          name: draft.name,
          roots: draft.roots,
          rules,
          repoId: draft.repoId
        })
        if (!created.ok || !created.data) throw new Error(created.error)
        await window.api.updateSet({
          ...created.data,
          schedule: draft.schedule,
          compression: draft.compression,
          retention: {
            keepLast: draft.keepLast,
            keepDaily: draft.keepDaily,
            keepWeekly: draft.keepWeekly,
            keepMonthly: draft.keepMonthly
          }
        })
      }
      // Reconcile the systemd timer with the chosen schedule.
      const scheduleResult =
        draft.schedule.kind === 'off'
          ? await window.api.removeSchedule(draft.id ?? '')
          : await window.api.applySchedule(draft.id ?? '')
      await onReload()
      if (!scheduleResult.ok) {
        notify(scheduleResult.error ?? t('errors.generic'))
      } else {
        notify(t('sets.saved'))
      }
      setDraft(null)
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setSaving(false)
    }
  }

  const remove = async (): Promise<void> => {
    if (!confirmDelete) return
    const result = await window.api.deleteSet(confirmDelete.id)
    setConfirmDelete(null)
    if (!result.ok) {
      notify(result.error ?? t('errors.generic'))
      return
    }
    await onReload()
  }

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title">{t('sets.title')}</div>
          <div className="page-subtitle">{t('sets.subtitle')}</div>
        </div>
        <button className="btn btn-primary" onClick={openNew}>
          <Icon name="plus" size={16} />
          {t('sets.newSet')}
        </button>
      </div>

      <div className="settings-content">
        {progress ? (
          <JobProgressCard progress={progress} setName={progressSetName} onCancel={onCancel} />
        ) : (
          lastResult &&
          lastResult.jobId !== dismissedResult && (
            <JobResultCard
              result={lastResult}
              onDismiss={() => setDismissedResult(lastResult.jobId)}
            />
          )
        )}

        {sets.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">
              <Icon name="layers" size={24} />
            </div>
            <div className="empty-title">{t('sets.empty')}</div>
            <button className="btn btn-primary" onClick={openNew}>
              <Icon name="plus" size={16} />
              {t('sets.newSet')}
            </button>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>{t('common.name')}</th>
                  {!simple && <th>{t('sets.roots')}</th>}
                  {!simple && <th>{t('sets.rules')}</th>}
                  <th>{t('sets.status')}</th>
                  <th>{t('sets.lastRun')}</th>
                  <th className="right">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {sets.map((set) => (
                  <tr key={set.id}>
                    <td className="cell-name">{set.name}</td>
                    {!simple && (
                      <>
                        <td className="cell-mono">
                          {set.roots.length === 0
                            ? t('sets.noRoots')
                            : set.roots.map((root) => (
                                <div key={root} title={root}>
                                  {root}
                                </div>
                              ))}
                        </td>
                        <td>
                          {set.rules.mode === 'all' ? (
                            <span className="badge slate">{t('sets.scopeAll')}</span>
                          ) : (
                            <span className="chip-row">
                              {set.rules.categories.map((category) => (
                                <span className="chip chip-static" key={category}>
                                  <Icon name={CATEGORY_ICON[category]} size={13} />
                                  {t(`categories.${category}`)}
                                </span>
                              ))}
                              {set.rules.extensions.length > 0 && (
                                <span className="chip chip-static mono">
                                  +{set.rules.extensions.length}
                                </span>
                              )}
                            </span>
                          )}
                        </td>
                      </>
                    )}
                    <td>
                      <span className={'badge ' + statusTone(statuses[set.id])}>
                        {t(`sets.status_${statusKey(statuses[set.id])}`)}
                      </span>
                      {statuses[set.id]?.stale && (
                        <span className="badge amber stale-badge">
                          <Icon name="alert" size={11} />
                          {t('sets.staleWarning')}
                        </span>
                      )}
                    </td>
                    <td className="cell-mono">
                      {set.lastRunAt ? formatDateTime(set.lastRunAt, language) : t('home.never')}
                    </td>
                    <td>
                      <div className="row-actions">
                        <button className="btn btn-primary btn-sm" onClick={() => onRun(set.id)}>
                          <Icon name="shield" size={14} />
                          {busySetId === set.id ? t('home.running') : t('sets.runNow')}
                        </button>
                        <button className="btn btn-secondary btn-sm" onClick={() => openEdit(set)}>
                          <Icon name="settings" size={14} />
                          {t('common2.edit')}
                        </button>
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={() => setConfirmDelete(set)}
                        >
                          <Icon name="trash" size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {draft && (
        <SetEditor
          draft={draft}
          setDraft={setDraft}
          onClose={() => setDraft(null)}
          onSave={save}
          saving={saving}
          notify={notify}
          repositories={repositories}
          simple={simple}
        />
      )}

      {confirmDelete && (
        <Modal
          title={t('sets.deleteSet')}
          onClose={() => setConfirmDelete(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setConfirmDelete(null)}>
                {t('common.cancel')}
              </button>
              <button className="btn btn-danger" onClick={remove}>
                <Icon name="trash" size={15} />
                {t('common.delete')}
              </button>
            </>
          }
        >
          <div className="notice warn">
            <Icon name="alert" size={16} />
            <div>{t('sets.deleteConfirm', { name: confirmDelete.name })}</div>
          </div>
        </Modal>
      )}
    </>
  )
}

interface EditorProps {
  draft: DraftState
  setDraft: (draft: DraftState) => void
  onClose: () => void
  onSave: () => Promise<void>
  saving: boolean
  notify: (message: string) => void
  repositories: RepositoryConfig[]
  simple: boolean
}

function SetEditor({
  draft,
  setDraft,
  onClose,
  onSave,
  saving,
  notify,
  repositories,
  simple
}: EditorProps) {
  const { t } = useTranslation()
  const [advanced, setAdvanced] = useState(false)
  const [preview, setPreview] = useState<SelectionPreview | null>(null)
  const [missing, setMissing] = useState<string[]>([])
  const [previewing, setPreviewing] = useState(false)
  const [scanCount, setScanCount] = useState(0)
  const [extensionsText, setExtensionsText] = useState(draft.rules.extensions.join(', '))
  const [excludedText, setExcludedText] = useState(draft.rules.excludedExtensions.join(', '))
  const [dirsText, setDirsText] = useState(draft.rules.excludeDirs.join(', '))
  const [maxSizeMb, setMaxSizeMb] = useState(
    draft.rules.maxFileSize === null
      ? ''
      : String(Math.round(draft.rules.maxFileSize / (1024 * 1024)))
  )
  const [minSizeKb, setMinSizeKb] = useState(
    draft.rules.minFileSize === null ? '' : String(Math.round(draft.rules.minFileSize / 1024))
  )
  const [maxAgeDays, setMaxAgeDays] = useState(
    draft.rules.modifiedWithinDays === null ? '' : String(draft.rules.modifiedWithinDays)
  )
  const timer = useRef<number | null>(null)

  const patchRules = useCallback(
    (patch: Partial<FilterRules>) => {
      setDraft({ ...draft, rules: { ...draft.rules, ...patch } })
    },
    [draft, setDraft]
  )

  const rules = useMemo<FilterRules>(
    () => ({
      ...draft.rules,
      extensions: parseExtensionList(extensionsText),
      excludedExtensions: parseExtensionList(excludedText),
      excludeDirs: dirsText
        .split(/[,\n]+/)
        .map((item) => item.trim())
        .filter(Boolean),
      maxFileSize: maxSizeMb.trim() === '' ? null : Number(maxSizeMb) * 1024 * 1024,
      minFileSize: minSizeKb.trim() === '' ? null : Number(minSizeKb) * 1024,
      modifiedWithinDays: maxAgeDays.trim() === '' ? null : Number(maxAgeDays)
    }),
    [draft.rules, extensionsText, excludedText, dirsText, maxSizeMb, minSizeKb, maxAgeDays]
  )

  const runPreview = useCallback(async () => {
    if (draft.roots.length === 0) {
      setPreview(null)
      return
    }
    setPreviewing(true)
    setScanCount(0)
    const tick = window.setInterval(() => setScanCount((value) => value + 1), 120)
    try {
      const result = await window.api.previewSet({ roots: draft.roots, rules })
      if (!result.ok || !result.data) throw new Error(result.error)
      setPreview(result.data.preview)
      setMissing(result.data.missing)
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      window.clearInterval(tick)
      setPreviewing(false)
    }
  }, [draft.roots, notify, rules, t])

  // Re-preview shortly after any change so the numbers always describe the current rules.
  useEffect(() => {
    if (draft.roots.length === 0) return
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      void runPreview()
    }, 700)
    return () => {
      if (timer.current) window.clearTimeout(timer.current)
    }
  }, [draft.roots, runPreview])

  const addRoots = async (kind: 'directory' | 'files'): Promise<void> => {
    const result =
      kind === 'directory' ? await window.api.pickDirectory() : await window.api.pickFiles()
    if (!result.ok || !result.data) return
    const next = [...draft.roots]
    for (const path of result.data) if (!next.includes(path)) next.push(path)
    setDraft({ ...draft, roots: next })
  }

  const toggleCategory = (category: FileCategory): void => {
    const has = draft.rules.categories.includes(category)
    const categories = has
      ? draft.rules.categories.filter((item) => item !== category)
      : [...draft.rules.categories, category]
    patchRules({ categories })
  }

  const excludedTotal = preview
    ? Object.values(preview.excluded).reduce((sum, value) => sum + value, 0)
    : 0

  return (
    <Modal
      title={draft.id ? t('sets.editSet') : t('sets.newSet')}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="btn btn-primary" onClick={() => void onSave()} disabled={saving}>
            <Icon name="save" size={15} />
            {saving ? t('setup.saving') : t('common.save')}
          </button>
        </>
      }
    >
      {(!simple || repositories.length > 1) && (
        <div className="field">
          <label htmlFor="set-repo">{t('sets.repository')}</label>
          <select
            id="set-repo"
            className="filter-select"
            value={draft.repoId}
            onChange={(event) => setDraft({ ...draft, repoId: event.target.value })}
            disabled={repositories.length <= 1}
          >
            {repositories.map((repository) => (
              <option key={repository.id} value={repository.id}>
                {repository.name} — {repository.location}
              </option>
            ))}
          </select>
          <div className="hint">{t('sets.repositoryHint')}</div>
        </div>
      )}

      <div className="field">
        <label htmlFor="set-name">{t('sets.name')}</label>
        <input
          id="set-name"
          type="text"
          value={draft.name}
          placeholder={t('sets.namePlaceholder')}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
      </div>

      <div className="field">
        <label>{t('sets.roots')}</label>
        <div className="toolbar-row">
          <button className="btn btn-secondary btn-sm" onClick={() => void addRoots('directory')}>
            <Icon name="folder" size={14} />
            {t('sets.addFolder')}
          </button>
          <button className="btn btn-secondary btn-sm" onClick={() => void addRoots('files')}>
            <Icon name="file" size={14} />
            {t('sets.addFiles')}
          </button>
        </div>
        {draft.roots.length === 0 ? (
          <div className="hint">{t('sets.noRoots')}</div>
        ) : (
          <div className="source-list">
            {draft.roots.map((root) => (
              <div className="source-item" key={root}>
                <Icon name="folder" size={14} />
                <span className="mono" title={root}>
                  {root}
                </span>
                <button
                  className="icon-btn"
                  title={t('common2.remove')}
                  onClick={() =>
                    setDraft({ ...draft, roots: draft.roots.filter((item) => item !== root) })
                  }
                >
                  <Icon name="close" size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="field">
        <label>{t('sets.rules')}</label>
        <div className="chip-row">
          <button
            className={'chip' + (draft.rules.mode === 'all' ? ' on' : '')}
            onClick={() => patchRules({ mode: 'all' })}
          >
            <Icon name="layers" size={13} />
            {t('sets.scopeAll')}
          </button>
          <button
            className={'chip' + (draft.rules.mode === 'categories' ? ' on' : '')}
            onClick={() => patchRules({ mode: 'categories' })}
          >
            <Icon name="search" size={13} />
            {t('sets.scopeTypes')}
          </button>
        </div>
        <div className="hint">
          {draft.rules.mode === 'all' ? t('sets.scopeAllHint') : t('sets.scopeTypesHint')}
        </div>
      </div>

      {draft.rules.mode === 'categories' && (
        <div className="field">
          <label>{t('sets.categories')}</label>
          <div className="chip-row">
            {CATEGORY_ORDER.map((category) => (
              <button
                key={category}
                className={'chip' + (draft.rules.categories.includes(category) ? ' on' : '')}
                onClick={() => toggleCategory(category)}
              >
                <Icon name={CATEGORY_ICON[category]} size={13} />
                {t(`categories.${category}`)}
              </button>
            ))}
          </div>
        </div>
      )}

      {!simple && (
        <>
          <div className="check-list">
            <label className="check">
              <input
                type="checkbox"
                checked={!draft.rules.excludeHidden}
                onChange={(event) => patchRules({ excludeHidden: !event.target.checked })}
              />
              {t('sets.includeHidden')}
            </label>
            <div className="hint check-hint">{t('sets.includeHiddenHint')}</div>
          </div>

          {draft.rules.mode === 'categories' && (
            <div className="check-list">
              <label className="check">
                <input
                  type="checkbox"
                  checked={draft.rules.detectByContent}
                  onChange={(event) => patchRules({ detectByContent: event.target.checked })}
                />
                {t('sets.detectByContent')}
              </label>
              <div className="hint check-hint">{t('sets.detectByContentHint')}</div>
            </div>
          )}

          {draft.rules.mode === 'categories' && (
            <div className="form-row">
              <div className="field">
                <label htmlFor="set-ext">{t('sets.extraExtensions')}</label>
                <input
                  id="set-ext"
                  type="text"
                  value={extensionsText}
                  placeholder="raf, psd"
                  onChange={(event) => setExtensionsText(event.target.value)}
                />
                <div className="hint">{t('sets.extraExtensionsHint')}</div>
              </div>
              <div className="field">
                <label htmlFor="set-excluded-ext">{t('sets.excludedExtensions')}</label>
                <input
                  id="set-excluded-ext"
                  type="text"
                  value={excludedText}
                  placeholder="tmp, part"
                  onChange={(event) => setExcludedText(event.target.value)}
                />
                <div className="hint">{t('sets.excludedExtensionsHint')}</div>
              </div>
            </div>
          )}

          <div className="field">
            <button className="btn btn-ghost btn-sm" onClick={() => setAdvanced((value) => !value)}>
              <Icon name={advanced ? 'chevron-up' : 'chevron-down'} size={14} />
              {t('sets.advanced')}
            </button>
          </div>

          {advanced && (
            <>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="set-dirs">{t('sets.excludeDirs')}</label>
                  <input
                    id="set-dirs"
                    type="text"
                    value={dirsText}
                    onChange={(event) => setDirsText(event.target.value)}
                  />
                  <div className="hint">{t('sets.excludeDirsHint')}</div>
                </div>
              </div>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="set-max">{t('sets.maxSize')}</label>
                  <input
                    id="set-max"
                    type="number"
                    min="0"
                    value={maxSizeMb}
                    onChange={(event) => setMaxSizeMb(event.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="set-min">{t('sets.minSize')}</label>
                  <input
                    id="set-min"
                    type="number"
                    min="0"
                    value={minSizeKb}
                    onChange={(event) => setMinSizeKb(event.target.value)}
                  />
                </div>
              </div>
              <div className="form-row">
                <div className="field">
                  <label htmlFor="set-age">{t('sets.maxAge')}</label>
                  <input
                    id="set-age"
                    type="number"
                    min="0"
                    value={maxAgeDays}
                    onChange={(event) => setMaxAgeDays(event.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="set-compression">{t('sets.compression')}</label>
                  <select
                    id="set-compression"
                    className="filter-select"
                    value={draft.compression}
                    onChange={(event) => setDraft({ ...draft, compression: event.target.value })}
                  >
                    <option value="">{t('sets.compressionAuto')}</option>
                    <option value="off">{t('sets.compressionOff')}</option>
                    <option value="fastest">{t('sets.compressionFastest')}</option>
                    <option value="better">{t('sets.compressionBetter')}</option>
                    <option value="max">{t('sets.compressionMax')}</option>
                  </select>
                  <div className="hint">{t('sets.compressionHint')}</div>
                </div>
              </div>
              <div className="check-list">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={draft.rules.excludeSymlinks}
                    onChange={(event) => patchRules({ excludeSymlinks: event.target.checked })}
                  />
                  {t('sets.excludeSymlinks')}
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={draft.rules.oneFileSystem}
                    onChange={(event) => patchRules({ oneFileSystem: event.target.checked })}
                  />
                  {t('sets.oneFileSystem')}
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={draft.rules.excludeCaches}
                    onChange={(event) => patchRules({ excludeCaches: event.target.checked })}
                  />
                  {t('sets.excludeCaches')}
                </label>
              </div>
            </>
          )}
        </>
      )}

      <div className="card preview-card">
        <div className="job-head">
          <div className="card-title">
            <Icon name="eye" size={16} />
            {t('sets.preview')}
          </div>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => void runPreview()}
            disabled={previewing}
          >
            <Icon name="refresh" size={14} />
            {previewing ? t('sets.previewing') : t('common2.refresh')}
          </button>
        </div>

        {draft.roots.length === 0 && <div className="hint">{t('sets.noRoots')}</div>}

        {previewing && (
          <div className="hint">
            {t('sets.previewScan', { scanned: formatNumber(scanCount * 120, 'en') })}
          </div>
        )}

        {missing.length > 0 && (
          <div className="notice warn">
            <Icon name="alert" size={16} />
            <div>{t('sets.previewMissing', { paths: missing.join(', ') })}</div>
          </div>
        )}

        {preview && !previewing && (
          <>
            <div className={'preview-stats' + (simple ? ' preview-stats-simple' : '')}>
              <div>
                <div className="stat-label">{t('common2.files')}</div>
                <div className="stat-value small">{formatNumber(preview.files, 'en')}</div>
              </div>
              <div>
                <div className="stat-label">{t('common2.size')}</div>
                <div className="stat-value small">{formatBytes(preview.bytes)}</div>
              </div>
              {!simple && (
                <>
                  <div>
                    <div className="stat-label">{t('common2.folders')}</div>
                    <div className="stat-value small">
                      {formatNumber(preview.directories, 'en')}
                    </div>
                  </div>
                  <div>
                    <div className="stat-label">{t('sets.previewExcluded')}</div>
                    <div className="stat-value small">{formatNumber(excludedTotal, 'en')}</div>
                  </div>
                </>
              )}
            </div>

            {preview.files === 0 && (
              <div className="notice info">
                <Icon name="info" size={16} />
                <div>{t('sets.previewEmpty')}</div>
              </div>
            )}

            {!simple && preview.files > 0 && (
              <div className="preview-grid">
                <div>
                  <div className="preview-heading">{t('sets.previewByCategory')}</div>
                  {CATEGORY_ORDER.filter((category) => preview.byCategory[category].files > 0).map(
                    (category) => (
                      <div className="preview-row" key={category}>
                        <span className="chip chip-static">
                          <Icon name={CATEGORY_ICON[category]} size={13} />
                          {t(`categories.${category}`)}
                        </span>
                        <span className="mono">
                          {formatNumber(preview.byCategory[category].files, 'en')}
                        </span>
                        <span className="mono muted">
                          {formatBytes(preview.byCategory[category].bytes)}
                        </span>
                      </div>
                    )
                  )}
                </div>
                <div>
                  <div className="preview-heading">{t('sets.previewTopExtensions')}</div>
                  {preview.topExtensions.map((bucket) => (
                    <div className="preview-row" key={bucket.extension || 'none'}>
                      <span className="mono">{bucket.extension || '(none)'}</span>
                      <span className="mono">{formatNumber(bucket.files, 'en')}</span>
                      <span className="mono muted">{formatBytes(bucket.bytes)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!simple && preview.detectedByContent > 0 && (
              <div className="notice info">
                <Icon name="info" size={16} />
                <div>
                  {t('sets.previewDetectedByContent', {
                    count: formatNumber(preview.detectedByContent, 'en')
                  })}
                </div>
              </div>
            )}

            {!simple && (
              <div className="preview-excluded">
                {(
                  [
                    ['excludedExtension', preview.excluded.byExtension],
                    ['excludedDirectory', preview.excluded.byDirectory],
                    ['excludedSize', preview.excluded.bySize],
                    ['excludedAge', preview.excluded.byAge],
                    ['excludedHidden', preview.excluded.byHidden],
                    ['excludedSymlink', preview.excluded.bySymlink],
                    ['excludedUnreadable', preview.excluded.unreadable]
                  ] as const
                )
                  .filter(([, count]) => count > 0)
                  .map(([key, count]) => (
                    <span className="badge slate" key={key}>
                      {t(`sets.${key}`)}: {formatNumber(count, 'en')}
                    </span>
                  ))}
              </div>
            )}
          </>
        )}
      </div>

      <div className="field">
        <label>{t('sets.schedule')}</label>
        <ScheduleEditor
          schedule={draft.schedule}
          setId={draft.id}
          notify={notify}
          onChange={(schedule) => setDraft({ ...draft, schedule })}
          simple={simple}
        />
      </div>

      {!simple && (
        <div className="field">
          <label>{t('sets.retention')}</label>
          <div className="grid-4">
            <div>
              <div className="stat-label">{t('sets.keepLast')}</div>
              <input
                type="number"
                min="0"
                value={draft.keepLast}
                onChange={(event) => setDraft({ ...draft, keepLast: Number(event.target.value) })}
              />
            </div>
            <div>
              <div className="stat-label">{t('sets.keepDaily')}</div>
              <input
                type="number"
                min="0"
                value={draft.keepDaily}
                onChange={(event) => setDraft({ ...draft, keepDaily: Number(event.target.value) })}
              />
            </div>
            <div>
              <div className="stat-label">{t('sets.keepWeekly')}</div>
              <input
                type="number"
                min="0"
                value={draft.keepWeekly}
                onChange={(event) => setDraft({ ...draft, keepWeekly: Number(event.target.value) })}
              />
            </div>
            <div>
              <div className="stat-label">{t('sets.keepMonthly')}</div>
              <input
                type="number"
                min="0"
                value={draft.keepMonthly}
                onChange={(event) =>
                  setDraft({ ...draft, keepMonthly: Number(event.target.value) })
                }
              />
            </div>
          </div>
        </div>
      )}
    </Modal>
  )
}
