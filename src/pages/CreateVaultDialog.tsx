import { useId, useState, type FormEvent } from 'react'
import { useI18n, type TranslationKey } from '@/i18n'
import { useErrorText } from '@/hooks/useErrorText'
import { Alert } from '@/components/Alert'
import { Icon, Spinner } from '@/components/Icon'
import { Modal } from '@/components/Modal'
import {
  pickDirectory,
  requestPersistentStorage,
  requestReadWritePermission,
  supportsDirectoryPicker,
  supportsOpfs
} from '@/lib/browser'
import { SavrError } from '@/lib/errors'
import { FsaVaultStore } from '@/lib/fsaStore'
import { withExclusiveLock } from '@/lib/locks'
import { getBrowserVaultStore, type VaultLocation } from '@/lib/locations'
import { createVault, type VaultSession } from '@/lib/vault'
import { MIN_PASSWORD_LENGTH } from '@/lib/types'

interface CreateVaultDialogProps {
  browserVaultExists: boolean
  onClose: () => void
  onCreated: (session: VaultSession, location: VaultLocation) => void | Promise<void>
}

type LocationKind = 'folder' | 'browser'

const STRENGTH_KEYS: TranslationKey[] = [
  'create.strengthWeak',
  'create.strengthFair',
  'create.strengthGood',
  'create.strengthStrong'
]

function passwordScore(password: string): number {
  if (password.length < MIN_PASSWORD_LENGTH) return 0
  let points = 0
  if (password.length >= 12) points += 1
  if (password.length >= 16) points += 1
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points += 1
  if (/\d/.test(password)) points += 1
  if (/[^\w]/.test(password)) points += 1
  if (points >= 4) return 3
  if (points >= 2) return 2
  return 1
}

export function CreateVaultDialog({
  browserVaultExists,
  onClose,
  onCreated
}: CreateVaultDialogProps) {
  const { t } = useI18n()
  const describeError = useErrorText()
  const formId = useId()
  const canFolder = supportsDirectoryPicker()
  const canBrowser = supportsOpfs() && !browserVaultExists
  const initialLocation: LocationKind | null = canFolder ? 'folder' : canBrowser ? 'browser' : null

  const [location, setLocation] = useState<LocationKind | null>(initialLocation)
  const [folder, setFolder] = useState<FileSystemDirectoryHandle | null>(null)
  const [name, setName] = useState(t('create.nameDefault'))
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const strength = passwordScore(password)
  const noLocation = !canFolder && !canBrowser

  const chooseFolder = async (): Promise<void> => {
    setPicking(true)
    setError(null)
    try {
      const handle = await pickDirectory({ mode: 'readwrite', id: 'savr-vault' })
      if (!handle) return
      const granted = await requestReadWritePermission(handle)
      if (!granted) throw new SavrError('vault_not_saved', 'Folder permission was not granted.')
      const store = new FsaVaultStore(handle)
      const root = await store.readRoot()
      if (root !== null) {
        throw new SavrError('vault_exists', 'This folder already contains a vault.')
      }
      if (!(await store.isDirectoryEmpty())) {
        throw new SavrError('folder_not_empty', 'Choose an empty folder.')
      }
      setFolder(handle)
      setLocation('folder')
    } catch (caught) {
      setError(describeError(caught))
    } finally {
      setPicking(false)
    }
  }

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (busy) return
    setError(null)
    if (!location) {
      setError(t('create.chooseLocationFirst'))
      return
    }
    if (location === 'folder' && !folder) {
      setError(t('create.chooseFolderFirst'))
      return
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(t('create.passwordTooShort', { min: MIN_PASSWORD_LENGTH }))
      return
    }
    if (password !== confirm) {
      setError(t('create.passwordsMismatch'))
      return
    }
    setBusy(true)
    try {
      let store: FsaVaultStore
      let vaultLocation: VaultLocation
      if (location === 'folder' && folder) {
        store = new FsaVaultStore(folder)
        vaultLocation = { kind: 'folder', handle: folder }
      } else {
        const browserStore = await getBrowserVaultStore({ create: true })
        if (!browserStore) {
          throw new SavrError('browser_storage_unavailable', 'Browser storage is unavailable.')
        }
        store = browserStore
        vaultLocation = { kind: 'browser' }
      }
      const session = await withExclusiveLock('vault', () =>
        createVault(store, {
          name: name.trim() || t('create.nameDefault'),
          password
        })
      )
      if (vaultLocation.kind === 'browser') void requestPersistentStorage()
      await onCreated(session, vaultLocation)
    } catch (caught) {
      setError(describeError(caught))
      setBusy(false)
    }
  }

  return (
    <Modal
      title={t('create.title')}
      description={t('create.subtitle')}
      onClose={onClose}
      dismissible={!busy && !picking}
      size="md"
      footer={
        <>
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
            disabled={busy || picking}
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            form={formId}
            className="button button-primary"
            disabled={busy || picking || noLocation}
          >
            {busy ? <Spinner /> : <Icon name="plus" size={18} />}
            {busy ? t('create.submitting') : t('create.submit')}
          </button>
        </>
      }
    >
      <form id={formId} className="form-stack" onSubmit={(event) => void submit(event)}>
        {error ? <Alert tone="error">{error}</Alert> : null}
        {noLocation ? (
          <Alert tone="warning" title={t('create.locationTitle')}>
            {t('create.browserExists')}
          </Alert>
        ) : null}

        <fieldset className="location-fieldset">
          <legend>{t('create.locationTitle')}</legend>
          <div className="location-options">
            <div
              className={`location-card${location === 'folder' ? ' location-card-selected' : ''}${!canFolder ? ' location-card-disabled' : ''}`}
            >
              <label className="location-choice">
                <input
                  type="radio"
                  name="vault-location"
                  value="folder"
                  checked={location === 'folder'}
                  onChange={() => setLocation('folder')}
                  disabled={!canFolder || busy}
                />
                <span className="location-icon">
                  <Icon name="folderOpen" size={22} />
                </span>
                <span className="location-text">
                  <strong>{t('create.folderTitle')}</strong>
                  <span>{canFolder ? t('create.folderBody') : t('create.folderUnavailable')}</span>
                </span>
              </label>
              {canFolder ? (
                <div className="location-extra">
                  <button
                    type="button"
                    className="button button-secondary button-sm"
                    onClick={() => void chooseFolder()}
                    disabled={picking || busy}
                  >
                    {picking ? <Spinner /> : <Icon name="folder" size={16} />}
                    {folder ? t('create.folderChange') : t('create.folderPick')}
                  </button>
                  <span className={folder ? 'location-folder' : 'hint'}>
                    {folder ? (
                      <>
                        <span className="location-folder-label">{t('create.folderChosen')}:</span>{' '}
                        <span className="mono" dir="ltr">
                          {folder.name}
                        </span>
                      </>
                    ) : (
                      t('create.folderNotChosen')
                    )}
                  </span>
                </div>
              ) : null}
            </div>

            <div
              className={`location-card${location === 'browser' ? ' location-card-selected' : ''}${!canBrowser ? ' location-card-disabled' : ''}`}
            >
              <label className="location-choice">
                <input
                  type="radio"
                  name="vault-location"
                  value="browser"
                  checked={location === 'browser'}
                  onChange={() => setLocation('browser')}
                  disabled={!canBrowser || busy}
                />
                <span className="location-icon">
                  <Icon name="monitor" size={22} />
                </span>
                <span className="location-text">
                  <strong>{t('create.browserTitle')}</strong>
                  <span>
                    {!supportsOpfs()
                      ? t('create.browserUnavailable')
                      : browserVaultExists
                        ? t('create.browserExists')
                        : t('create.browserBody')}
                  </span>
                </span>
              </label>
            </div>
          </div>
          {canFolder && location === 'folder' ? (
            <p className="hint">{t('create.folderHint')}</p>
          ) : null}
          {!browserVaultExists && supportsOpfs() ? (
            <p className="hint">{t('create.browserPersistence')}</p>
          ) : null}
        </fieldset>

        <div className="field">
          <label htmlFor="vault-name">{t('create.nameLabel')}</label>
          <input
            id="vault-name"
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('create.namePlaceholder')}
            maxLength={80}
            dir="auto"
            autoComplete="off"
            disabled={busy}
            data-autofocus
          />
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor="vault-password">{t('create.passwordLabel')}</label>
            <input
              id="vault-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={t('create.passwordPlaceholder')}
              autoComplete="new-password"
              dir="ltr"
              disabled={busy}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="vault-password-confirm">{t('create.confirmLabel')}</label>
            <input
              id="vault-password-confirm"
              type={showPassword ? 'text' : 'password'}
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              placeholder={t('create.confirmPlaceholder')}
              autoComplete="new-password"
              dir="ltr"
              disabled={busy}
              required
            />
          </div>
        </div>

        <p className="hint">{t('create.passwordHint', { min: MIN_PASSWORD_LENGTH })}</p>

        {password ? (
          <div className="strength" aria-live="polite">
            <div className="strength-head">
              <span>{t('create.strengthLabel')}</span>
              <strong>{t(STRENGTH_KEYS[strength]!)}</strong>
            </div>
            <div className={`strength-bars strength-${strength}`} aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
            </div>
          </div>
        ) : null}

        <button
          type="button"
          className="text-link text-link-small"
          onClick={() => setShowPassword((value) => !value)}
        >
          <Icon name={showPassword ? 'eyeOff' : 'eye'} size={16} />
          {showPassword ? t('common.hidePassword') : t('common.showPassword')}
        </button>

        <Alert tone="warning" title={t('create.warningTitle')}>
          {t('create.warningBody')}
        </Alert>
      </form>
    </Modal>
  )
}
