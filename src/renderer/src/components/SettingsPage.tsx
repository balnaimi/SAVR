import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  AppState,
  BackupSet,
  ImportCandidate,
  InterfaceMode,
  RepositoryConfig
} from '../../../shared/types'
import { Icon } from '../icons'
import { formatBytes, formatDateTime } from '../lib'
import InterfaceModeSwitch from './InterfaceModeSwitch'
import Modal from './Modal'

interface Props {
  state: AppState
  sets: BackupSet[]
  onChanged: () => Promise<void>
  notify: (message: string) => void
  checkingUpdates: boolean
  onCheckUpdates: () => Promise<void>
  onInterfaceMode: (mode: InterfaceMode) => void | Promise<void>
}

export default function SettingsPage({
  state,
  sets,
  onChanged,
  notify,
  checkingUpdates,
  onCheckUpdates,
  onInterfaceMode
}: Props) {
  const { t } = useTranslation()
  const mode = state.settings.interfaceMode
  const simple = mode === 'simple'
  const repository = state.activeRepository
  const [keyring, setKeyring] = useState<{ available: boolean } | null>(null)
  const [passwordKind, setPasswordKind] = useState<string>('none')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [confirmRepoDelete, setConfirmRepoDelete] = useState<RepositoryConfig | null>(null)
  const [editing, setEditing] = useState(false)
  const [location, setLocation] = useState(repository?.location ?? '')
  const [kind, setKind] = useState<RepositoryConfig['kind']>(repository?.kind ?? 'local')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [busy, setBusy] = useState(false)
  const [paths, setPaths] = useState<{ data: string; logs: string } | null>(null)
  const [testing, setTesting] = useState(false)
  const [mirrorEditing, setMirrorEditing] = useState(false)
  const [mirrorLocation, setMirrorLocation] = useState(state.mirror?.location ?? '')
  const [mirrorPassword, setMirrorPassword] = useState('')
  const [mirrorRemember, setMirrorRemember] = useState(true)
  const [mirrorSet, setMirrorSet] = useState<string>('')
  const [imports, setImports] = useState<ImportCandidate[] | null>(null)
  const [importing, setImporting] = useState(false)
  const [copying, setCopying] = useState(false)

  useEffect(() => {
    if (mode !== 'advanced') return
    void window.api.keyringStatus().then((result) => {
      if (result.ok && result.data) {
        setKeyring({ available: result.data.available })
        if (!result.data.available) setRemember(false)
      }
    })
    void window.api.dataPaths().then((result) => {
      if (result.ok && result.data) setPaths({ data: result.data.data, logs: result.data.logs })
    })
    void window.api.passwordStorage().then((result) => {
      if (result.ok && result.data) setPasswordKind(result.data)
    })
  }, [mode])

  useEffect(() => {
    setLocation(repository?.location ?? '')
    setKind(repository?.kind ?? 'local')
  }, [repository])

  const saveRepository = async (): Promise<void> => {
    setBusy(true)
    try {
      const result = await window.api.configureRepository({
        kind,
        location,
        password,
        remember,
        ...(editingId ? { id: editingId } : {}),
        ...(name ? { name } : {})
      })
      if (!result.ok) throw new Error(result.error)
      setPassword('')
      setEditing(false)
      setEditingId(null)
      setName('')
      await onChanged()
      notify(t('common.saved'))
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setBusy(false)
    }
  }

  const initRepository = async (): Promise<void> => {
    setBusy(true)
    try {
      const result = await window.api.initRepository()
      if (!result.ok) throw new Error(result.error)
      await onChanged()
      notify(t('settings.initDone'))
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setBusy(false)
    }
  }

  const unlock = async (): Promise<void> => {
    setBusy(true)
    try {
      const result = await window.api.unlockRepository()
      if (!result.ok) throw new Error(result.error)
      notify(t('settings.unlockDone'))
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setBusy(false)
    }
  }

  const forgetPassword = async (): Promise<void> => {
    setBusy(true)
    try {
      const result = await window.api.forgetPassword()
      if (!result.ok) throw new Error(result.error)
      await onChanged()
      notify(t('settings.forgetPasswordDone'))
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setBusy(false)
    }
  }

  const useRepository = async (id: string): Promise<void> => {
    const result = await window.api.setActiveRepository(id)
    if (!result.ok) {
      notify(describeError(result.error, result.detail))
      return
    }
    await onChanged()
  }

  const removeRepository = async (): Promise<void> => {
    if (!confirmRepoDelete) return
    const target = confirmRepoDelete
    setConfirmRepoDelete(null)
    setBusy(true)
    try {
      const result = await window.api.deleteRepository(target.id)
      if (!result.ok) throw new Error(describeError(result.error, result.detail))
      await onChanged()
      notify(t('repos.deleted'))
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setBusy(false)
    }
  }

  const testConnection = async (): Promise<void> => {
    setTesting(true)
    try {
      const result = await window.api.testConnection()
      if (!result.ok || !result.data) throw new Error(describeError(result.error, result.detail))
      notify(t('settings.testOk', { count: result.data.snapshots }))
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setTesting(false)
    }
  }

  const describeError = (code?: string, detail?: string): string => {
    if (!code) return t('errors.generic')
    const key = `errors.${code}`
    const translated = t(key)
    return translated !== key ? translated : detail ? `${code}: ${detail}` : code
  }

  const saveMirror = async (): Promise<void> => {
    setBusy(true)
    try {
      const result = await window.api.configureMirror({
        location: mirrorLocation,
        password: mirrorPassword,
        remember: mirrorRemember
      })
      if (!result.ok) throw new Error(describeError(result.error, result.detail))
      setMirrorPassword('')
      setMirrorEditing(false)
      await onChanged()
      notify(t('common.saved'))
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setBusy(false)
    }
  }

  const initMirror = async (): Promise<void> => {
    setBusy(true)
    try {
      const result = await window.api.initMirror()
      if (!result.ok) throw new Error(describeError(result.error, result.detail))
      await onChanged()
      notify(t('settings.mirrorInitDone'))
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setBusy(false)
    }
  }

  const loadImports = async (): Promise<void> => {
    setImporting(true)
    try {
      const result = await window.api.importCandidates()
      if (!result.ok || !result.data) throw new Error(describeError(result.error, result.detail))
      setImports(result.data)
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setImporting(false)
    }
  }

  /** Copy one set's snapshots into the mirror repository. */
  const copyToMirror = async (setId: string): Promise<void> => {
    setCopying(true)
    try {
      const result = await window.api.copyToMirror(setId)
      if (!result.ok || !result.data) throw new Error(describeError(result.error, result.detail))
      const job = result.data
      if (job.status === 'done') {
        notify(t('settings.mirrorCopyDone', { size: formatBytes(job.summary?.dataAdded ?? 0) }))
      } else {
        notify(job.errorLines[0] ?? t('job.failed'))
      }
      await onChanged()
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setCopying(false)
    }
  }

  const importCandidate = async (candidate: ImportCandidate): Promise<void> => {
    setBusy(true)
    try {
      const created = await window.api.createSet({
        name: candidate.name,
        roots: candidate.paths
      })
      if (!created.ok) throw new Error(describeError(created.error, created.detail))
      setImports(null)
      await onChanged()
      notify(t('settings.importDone', { name: candidate.name }))
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title">{t('settings.title')}</div>
        </div>
      </div>

      <div className="settings-content">
        <div className="card">
          <div className="card-title">
            <Icon name="settings" size={16} />
            {t('mode.settingsTitle')}
          </div>
          <div className="card-desc">{t('mode.settingsDesc')}</div>
          <InterfaceModeSwitch variant="choices" mode={mode} onChange={onInterfaceMode} />
        </div>

        {simple && repository && (
          <div className="card">
            <div className="card-title">
              <Icon name="database" size={16} />
              {t('settings.repositoryTitle')}
            </div>
            <div className="card-desc">{t('settings.repositoryDesc')}</div>
            <div className="detail-grid">
              <div className="detail-item">
                <div className="label">{t('common.name')}</div>
                <div className="value">{repository.name}</div>
              </div>
              <div className="detail-item">
                <div className="label">{t('settings.location')}</div>
                <div className="value mono">{repository.location}</div>
              </div>
              <div className="detail-item">
                <div className="label">{t('settings.passwordStored')}</div>
                <div className="value">
                  <span className={'badge ' + (repository.hasPassword ? 'green' : 'amber')}>
                    {repository.hasPassword
                      ? t('settings.passwordSaved')
                      : t('settings.passwordNotStored')}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {!simple && (
          <>
            <div className="card">
              <div className="card-title">
                <Icon name="database" size={16} />
                {t('repos.title')}
              </div>
              <div className="card-desc">{t('repos.desc')}</div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t('common.name')}</th>
                      <th>{t('settings.location')}</th>
                      <th>{t('repos.sets')}</th>
                      <th className="right">{t('common.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.repositories.map((item) => (
                      <tr key={item.id}>
                        <td className="cell-name">
                          {item.name}
                          {item.id === state.activeRepositoryId && (
                            <span className="badge green active-badge">{t('repos.active')}</span>
                          )}
                        </td>
                        <td className="cell-mono">{item.location}</td>
                        <td className="cell-mono">
                          {
                            sets.filter(
                              (set) =>
                                set.repoId === item.id ||
                                (!set.repoId && state.repositories.length === 1)
                            ).length
                          }
                        </td>
                        <td>
                          <div className="row-actions">
                            {item.id !== state.activeRepositoryId && (
                              <button
                                className="btn btn-primary btn-sm"
                                onClick={() => void useRepository(item.id)}
                              >
                                <Icon name="check" size={14} />
                                {t('repos.use')}
                              </button>
                            )}
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setEditing(true)
                                setEditingId(item.id)
                                setLocation(item.location)
                                setKind(item.kind)
                                setName(item.name)
                                setPassword('')
                              }}
                            >
                              <Icon name="settings" size={14} />
                              {t('common2.edit')}
                            </button>
                            <button
                              className="btn btn-danger btn-sm"
                              disabled={state.repositories.length <= 1}
                              onClick={() => setConfirmRepoDelete(item)}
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

              <div className="toolbar-row">
                <button
                  className="btn btn-secondary"
                  onClick={() => {
                    setEditing(true)
                    setEditingId(null)
                    setLocation('')
                    setName('')
                    setPassword('')
                  }}
                >
                  <Icon name="plus" size={15} />
                  {t('repos.add')}
                </button>
              </div>
            </div>

            <div className="card">
              <div className="card-title">
                <Icon name="database" size={16} />
                {t('settings.repositoryTitle')}
              </div>
              <div className="card-desc">{t('settings.repositoryDesc')}</div>

              {!repository || editing ? (
                <>
                  <div className="field">
                    <label htmlFor="repo-name">{t('repos.name')}</label>
                    <input
                      id="repo-name"
                      type="text"
                      value={name}
                      placeholder={t('repos.namePlaceholder')}
                      onChange={(event) => setName(event.target.value)}
                    />
                  </div>
                  <div className="form-row">
                    <div className="field">
                      <label htmlFor="repo-kind">{t('setup.kind')}</label>
                      <select
                        id="repo-kind"
                        className="filter-select"
                        value={kind}
                        onChange={(event) =>
                          setKind(event.target.value as RepositoryConfig['kind'])
                        }
                      >
                        <option value="local">{t('setup.kindLocal')}</option>
                        <option value="sftp">{t('setup.kindSftp')}</option>
                        <option value="rest">{t('setup.kindRest')}</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="repo-location">{t('setup.location')}</label>
                      <input
                        id="repo-location"
                        type="text"
                        value={location}
                        onChange={(event) => setLocation(event.target.value)}
                      />
                      <div className="hint">{t('setup.locationHint')}</div>
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="repo-password">{t('setup.password')}</label>
                    <input
                      id="repo-password"
                      type="password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                    <div className="hint">{t('setup.passwordHint')}</div>
                  </div>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={remember}
                      onChange={(event) => setRemember(event.target.checked)}
                    />
                    {keyring?.available === false ? t('setup.rememberFile') : t('setup.remember')}
                  </label>
                  <div className="toolbar-row">
                    <button
                      className="btn btn-primary"
                      disabled={busy || !location || !password}
                      onClick={() => void saveRepository()}
                    >
                      <Icon name="save" size={15} />
                      {busy ? t('setup.saving') : t('common.save')}
                    </button>
                    {repository && (
                      <button className="btn btn-secondary" onClick={() => setEditing(false)}>
                        {t('common.cancel')}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="detail-grid">
                    <div className="detail-item">
                      <div className="label">{t('settings.type')}</div>
                      <div className="value">
                        {t(
                          `setup.kind${repository.kind === 'local' ? 'Local' : repository.kind === 'sftp' ? 'Sftp' : 'Rest'}`
                        )}
                      </div>
                    </div>
                    <div className="detail-item">
                      <div className="label">{t('settings.location')}</div>
                      <div className="value mono">{repository.location}</div>
                    </div>
                    <div className="detail-item">
                      <div className="label">{t('settings.passwordStored')}</div>
                      <div className="value">
                        <span className={'badge ' + (repository.hasPassword ? 'green' : 'amber')}>
                          {repository.hasPassword
                            ? passwordKind === 'file'
                              ? t('settings.passwordInFile')
                              : t('settings.passwordInKeyring')
                            : t('settings.passwordNotStored')}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="notice info">
                    <Icon name="info" size={16} />
                    <div>{t('settings.engineNote')}</div>
                  </div>

                  {passwordKind === 'file' && (
                    <div className="notice warn">
                      <Icon name="alert" size={16} />
                      <div>{t('settings.passwordFileNote')}</div>
                    </div>
                  )}

                  <div className="toolbar-row">
                    <button
                      className="btn btn-secondary"
                      disabled={testing}
                      onClick={() => void testConnection()}
                    >
                      <Icon name="activity" size={15} />
                      {testing ? t('settings.testing') : t('settings.testConnection')}
                    </button>
                    <button className="btn btn-secondary" onClick={() => setEditing(true)}>
                      <Icon name="settings" size={15} />
                      {t('settings.changePassword')}
                    </button>
                    <button
                      className="btn btn-secondary"
                      disabled={busy}
                      onClick={() => void unlock()}
                    >
                      <Icon name="unlock" size={15} />
                      {t('settings.unlock')}
                    </button>
                    {!repository.initialized && (
                      <button
                        className="btn btn-primary"
                        disabled={busy}
                        onClick={() => void initRepository()}
                      >
                        <Icon name="plus" size={15} />
                        {t('settings.initRepository')}
                      </button>
                    )}
                    {repository.hasPassword && (
                      <button
                        className="btn btn-danger"
                        disabled={busy}
                        onClick={() => void forgetPassword()}
                      >
                        <Icon name="trash" size={15} />
                        {t('settings.forgetPassword')}
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>

            <div className="card">
              <div className="card-title">
                <Icon name="copy" size={16} />
                {t('settings.mirrorTitle')}
              </div>
              <div className="card-desc">{t('settings.mirrorDesc')}</div>

              {!state.mirror || mirrorEditing ? (
                <>
                  <div className="field">
                    <label htmlFor="mirror-location">{t('settings.mirrorLocation')}</label>
                    <input
                      id="mirror-location"
                      type="text"
                      value={mirrorLocation}
                      onChange={(event) => setMirrorLocation(event.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="mirror-password">{t('setup.password')}</label>
                    <input
                      id="mirror-password"
                      type="password"
                      value={mirrorPassword}
                      onChange={(event) => setMirrorPassword(event.target.value)}
                    />
                  </div>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={mirrorRemember}
                      onChange={(event) => setMirrorRemember(event.target.checked)}
                    />
                    {keyring?.available === false ? t('setup.rememberFile') : t('setup.remember')}
                  </label>
                  <div className="toolbar-row">
                    <button
                      className="btn btn-primary"
                      disabled={busy || !mirrorLocation || !mirrorPassword}
                      onClick={() => void saveMirror()}
                    >
                      <Icon name="save" size={15} />
                      {t('common.save')}
                    </button>
                    {state.mirror && (
                      <button className="btn btn-secondary" onClick={() => setMirrorEditing(false)}>
                        {t('common.cancel')}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="detail-grid">
                    <div className="detail-item">
                      <div className="label">{t('settings.location')}</div>
                      <div className="value mono">{state.mirror.location}</div>
                    </div>
                    <div className="detail-item">
                      <div className="label">{t('settings.passwordStored')}</div>
                      <div className="value">
                        <span className={'badge ' + (state.mirror.hasPassword ? 'green' : 'amber')}>
                          {state.mirror.hasPassword
                            ? t('settings.passwordSaved')
                            : t('settings.passwordNotStored')}
                        </span>
                      </div>
                    </div>
                    <div className="detail-item">
                      <div className="label">{t('settings.mirrorLastCopy')}</div>
                      <div className="value mono">
                        {state.mirror.lastCopyAt
                          ? formatDateTime(state.mirror.lastCopyAt, state.settings.language)
                          : t('common2.none')}
                      </div>
                    </div>
                  </div>

                  <div className="toolbar-row">
                    {!state.mirror.initialized && (
                      <button
                        className="btn btn-primary"
                        disabled={busy}
                        onClick={() => void initMirror()}
                      >
                        <Icon name="plus" size={15} />
                        {t('settings.mirrorInit')}
                      </button>
                    )}
                    <select
                      className="filter-select"
                      value={mirrorSet || sets[0]?.id || ''}
                      onChange={(event) => setMirrorSet(event.target.value)}
                    >
                      {sets.map((set) => (
                        <option key={set.id} value={set.id}>
                          {set.name}
                        </option>
                      ))}
                    </select>
                    <button
                      className="btn btn-primary"
                      disabled={copying || !state.mirror.initialized || !mirrorSet}
                      onClick={() => void copyToMirror(mirrorSet)}
                      title={t('settings.mirrorCopyHint')}
                    >
                      <Icon name="copy" size={15} />
                      {copying ? t('setup.saving') : t('settings.mirrorCopy')}
                    </button>
                    <button
                      className="btn btn-secondary"
                      onClick={() => {
                        setMirrorLocation(state.mirror?.location ?? '')
                        setMirrorEditing(true)
                      }}
                    >
                      <Icon name="settings" size={15} />
                      {t('common2.edit')}
                    </button>
                  </div>
                  <div className="hint">{t('settings.mirrorCopyHint')}</div>
                </>
              )}
            </div>

            <div className="card">
              <div className="card-title">
                <Icon name="download" size={16} />
                {t('settings.importTitle')}
              </div>
              <div className="card-desc">{t('settings.importDesc')}</div>
              <div className="toolbar-row">
                <button
                  className="btn btn-secondary"
                  disabled={importing}
                  onClick={() => void loadImports()}
                >
                  <Icon name="search" size={15} />
                  {importing ? t('common.loading') : t('settings.importScan')}
                </button>
              </div>
            </div>

            <div className="card">
              <div className="card-title">
                <Icon name="folder" size={16} />
                {t('settings.dataTitle')}
              </div>
              <div className="card-desc">{t('settings.dataDesc')}</div>
              <div className="detail-grid">
                <div className="detail-item">
                  <div className="label">{t('settings.dataTitle')}</div>
                  <div className="value mono">{paths?.data ?? '—'}</div>
                </div>
                <div className="detail-item">
                  <div className="label">{t('common2.showLog')}</div>
                  <div className="value mono">{paths?.logs ?? '—'}</div>
                </div>
              </div>
              <div className="toolbar-row">
                <button
                  className="btn btn-secondary"
                  disabled={!paths}
                  onClick={() => paths && void window.api.openPath(paths.data)}
                >
                  <Icon name="external" size={15} />
                  {t('settings.openData')}
                </button>
                <button
                  className="btn btn-secondary"
                  disabled={!paths}
                  onClick={() => paths && void window.api.openPath(paths.logs)}
                >
                  <Icon name="external" size={15} />
                  {t('settings.openLogs')}
                </button>
              </div>
            </div>

            <div className="card">
              <div className="card-title">
                <Icon name="settings" size={16} />
                {t('settings.generalTitle')}
              </div>
              <div className="detail-grid">
                <div className="detail-item">
                  <div className="label">{t('settings.useCache')}</div>
                  <div className="value">
                    {state.settings.general.useScanCache ? t('common.yes') : t('common.no')}
                  </div>
                </div>
                <div className="detail-item">
                  <div className="label">{t('settings.historyLimit')}</div>
                  <div className="value mono">{state.settings.general.historyLimit}</div>
                </div>
              </div>
            </div>
          </>
        )}

        <div className="card">
          <div className="card-title">{t('settings.languageTitle')}</div>
          <div className="card-desc">{t('settings.languageDesc')}</div>
        </div>

        <div className="card">
          <div className="card-title">{t('settings.aboutTitle')}</div>
          <div className="detail-grid">
            <div className="detail-item">
              <div className="label">{t('settings.version')}</div>
              <div className="value mono">v{state.version}</div>
            </div>
            <div className="detail-item">
              <div className="label">{t('settings.resticVersion')}</div>
              <div className="value mono">{state.resticVersion}</div>
            </div>
            <div className="detail-item">
              <div className="label">{t('settings.platform')}</div>
              <div className="value mono">{state.platform}</div>
            </div>
          </div>
          <div className="toolbar-row">
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => void onCheckUpdates()}
              disabled={checkingUpdates}
            >
              <Icon name="refresh" size={14} />
              {checkingUpdates ? t('settings.checkingUpdates') : t('settings.checkUpdates')}
            </button>
          </div>
        </div>
      </div>

      {confirmRepoDelete && (
        <Modal
          title={t('repos.delete')}
          onClose={() => setConfirmRepoDelete(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setConfirmRepoDelete(null)}>
                {t('common.cancel')}
              </button>
              <button className="btn btn-danger" onClick={() => void removeRepository()}>
                <Icon name="trash" size={15} />
                {t('common.confirm')}
              </button>
            </>
          }
        >
          <div className="notice warn">
            <Icon name="alert" size={16} />
            <div>
              {t('repos.deleteConfirm', {
                name: confirmRepoDelete.name,
                count: sets.filter((set) => set.repoId === confirmRepoDelete.id).length
              })}
            </div>
          </div>
        </Modal>
      )}

      {imports && (
        <Modal
          title={t('settings.importTitle')}
          onClose={() => setImports(null)}
          wide
          footer={
            <button className="btn btn-primary" onClick={() => setImports(null)}>
              {t('common.close')}
            </button>
          }
        >
          {imports.length === 0 ? (
            <div className="hint">{t('settings.importNone')}</div>
          ) : (
            <>
              <div className="notice info">
                <Icon name="info" size={16} />
                <div>{t('settings.importBorgNote')}</div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>{t('common.name')}</th>
                      <th>{t('settings.importSource')}</th>
                      <th>{t('sets.roots')}</th>
                      <th className="right">{t('common.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {imports.map((candidate) => (
                      <tr key={`${candidate.source}-${candidate.name}`}>
                        <td className="cell-name">{candidate.name}</td>
                        <td>
                          <span className="badge slate">{candidate.source}</span>
                        </td>
                        <td className="cell-mono">
                          {candidate.paths.map((path) => (
                            <div key={path}>{path}</div>
                          ))}
                        </td>
                        <td>
                          <button
                            className="btn btn-primary btn-sm"
                            disabled={busy}
                            onClick={() => void importCandidate(candidate)}
                          >
                            <Icon name="plus" size={14} />
                            {t('settings.importAction')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  )
}
