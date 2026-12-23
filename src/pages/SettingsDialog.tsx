import { useEffect, useState, type FormEvent } from 'react'
import { useI18n } from '@/i18n'
import { useErrorText } from '@/hooks/useErrorText'
import { useToast } from '@/components/ToastProvider'
import { Alert } from '@/components/Alert'
import { Icon, Spinner } from '@/components/Icon'
import { Modal } from '@/components/Modal'
import { getStorageEstimate, isPersistentStorage, requestPersistentStorage } from '@/lib/browser'
import { withExclusiveLock } from '@/lib/locks'
import { clearSavedVaultLocation, type VaultLocation } from '@/lib/locations'
import { formatBytes } from '@/lib/format'
import { APP_VERSION, LICENSE_URL, REPOSITORY_URL } from '@/lib/appInfo'
import { changeVaultPassword, renameVault, type VaultSession } from '@/lib/vault'
import { MIN_PASSWORD_LENGTH } from '@/lib/types'

interface SettingsDialogProps {
  session: VaultSession
  location: VaultLocation
  onSession: (session: VaultSession) => void
  onClose: () => void
  onOpenGuide: () => void
  onRequestRemoveVault: () => void
}

export function SettingsDialog({
  session,
  location,
  onSession,
  onClose,
  onOpenGuide,
  onRequestRemoveVault
}: SettingsDialogProps) {
  const { t, language } = useI18n()
  const describeError = useErrorText()
  const { notify } = useToast()
  const [name, setName] = useState(session.index.name)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [nameBusy, setNameBusy] = useState(false)
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [usage, setUsage] = useState<{ usage: number; quota: number } | null | undefined>(undefined)
  const [persistenceBusy, setPersistenceBusy] = useState(false)
  const [shortcutBusy, setShortcutBusy] = useState(false)
  const busy = nameBusy || passwordBusy || persistenceBusy || shortcutBusy

  useEffect(() => {
    let active = true
    if (location.kind === 'browser') {
      void Promise.all([isPersistentStorage(), getStorageEstimate()]).then(
        ([isPersisted, estimate]) => {
          if (!active) return
          setPersisted(isPersisted)
          setUsage(estimate)
        }
      )
    }
    return () => {
      active = false
    }
  }, [location.kind])

  const saveName = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (nameBusy) return
    const trimmed = name.trim()
    if (!trimmed) {
      setNameError(t('errors.invalid_label'))
      return
    }
    setNameBusy(true)
    setNameError(null)
    try {
      const updated = await withExclusiveLock('vault', () => renameVault(session, trimmed))
      onSession(updated)
      setName(trimmed)
      notify(t('settings.renamed'), 'success')
    } catch (caught) {
      setNameError(describeError(caught))
    } finally {
      setNameBusy(false)
    }
  }

  const savePassword = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (passwordBusy) return
    if (password.length < MIN_PASSWORD_LENGTH) {
      setPasswordError(t('settings.passwordTooShort', { min: MIN_PASSWORD_LENGTH }))
      return
    }
    if (password !== confirm) {
      setPasswordError(t('settings.passwordsMismatch'))
      return
    }
    setPasswordBusy(true)
    setPasswordError(null)
    try {
      const updated = await withExclusiveLock('vault', () => changeVaultPassword(session, password))
      onSession(updated)
      setPassword('')
      setConfirm('')
      notify(t('settings.passwordChanged'), 'success')
    } catch (caught) {
      setPasswordError(describeError(caught))
    } finally {
      setPasswordBusy(false)
    }
  }

  const requestPersistence = async (): Promise<void> => {
    setPersistenceBusy(true)
    try {
      const granted = await requestPersistentStorage()
      setPersisted(granted)
      notify(
        granted ? t('settings.persistGranted') : t('settings.persistDenied'),
        granted ? 'success' : 'info'
      )
    } catch (caught) {
      notify(describeError(caught), 'error')
    } finally {
      setPersistenceBusy(false)
    }
  }

  const forgetShortcut = async (): Promise<void> => {
    setShortcutBusy(true)
    try {
      await clearSavedVaultLocation()
      notify(t('settings.shortcutForgotten'), 'success')
    } finally {
      setShortcutBusy(false)
    }
  }

  return (
    <Modal
      title={t('settings.title')}
      description={t('settings.subtitle')}
      onClose={onClose}
      size="lg"
      dismissible={!busy}
      footer={
        <button type="button" className="button button-secondary" onClick={onClose} disabled={busy}>
          {t('settings.close')}
        </button>
      }
    >
      <div className="settings-sections">
        <section className="settings-section">
          <h3>{t('settings.nameSection')}</h3>
          <p className="hint">{t('settings.nameHint')}</p>
          {nameError ? <Alert tone="error">{nameError}</Alert> : null}
          <form className="inline-form" onSubmit={(event) => void saveName(event)}>
            <div className="field">
              <label htmlFor="settings-vault-name">{t('settings.nameLabel')}</label>
              <input
                id="settings-vault-name"
                type="text"
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  if (nameError) setNameError(null)
                }}
                maxLength={80}
                dir="auto"
                disabled={busy}
              />
            </div>
            <button
              type="submit"
              className="button button-secondary"
              disabled={busy || !name.trim()}
            >
              {nameBusy ? <Spinner /> : <Icon name="check" size={17} />}
              {t('settings.rename')}
            </button>
          </form>
        </section>

        <section className="settings-section">
          <h3>{t('settings.passwordSection')}</h3>
          <p className="hint">{t('settings.passwordBody')}</p>
          {passwordError ? <Alert tone="error">{passwordError}</Alert> : null}
          <form className="password-form" onSubmit={(event) => void savePassword(event)}>
            <div className="field-row">
              <div className="field">
                <label htmlFor="settings-new-password">{t('settings.newPassword')}</label>
                <input
                  id="settings-new-password"
                  type="password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value)
                    if (passwordError) setPasswordError(null)
                  }}
                  autoComplete="new-password"
                  dir="ltr"
                  disabled={busy}
                />
              </div>
              <div className="field">
                <label htmlFor="settings-confirm-password">{t('settings.confirmPassword')}</label>
                <input
                  id="settings-confirm-password"
                  type="password"
                  value={confirm}
                  onChange={(event) => {
                    setConfirm(event.target.value)
                    if (passwordError) setPasswordError(null)
                  }}
                  autoComplete="new-password"
                  dir="ltr"
                  disabled={busy}
                />
              </div>
            </div>
            <p className="hint">{t('create.passwordHint', { min: MIN_PASSWORD_LENGTH })}</p>
            <button
              type="submit"
              className="button button-secondary"
              disabled={busy || !password || !confirm}
            >
              {passwordBusy ? <Spinner /> : <Icon name="key" size={17} />}
              {t('settings.changePassword')}
            </button>
          </form>
        </section>

        <section className="settings-section">
          <h3>{t('settings.storageSection')}</h3>
          <div className="settings-storage">
            <span className="storage-type">
              <Icon name={location.kind === 'folder' ? 'folderOpen' : 'monitor'} size={18} />
              {location.kind === 'folder' ? t('settings.folderType') : t('settings.browserType')}
            </span>
            <p className="hint">
              {location.kind === 'folder' ? t('settings.folderNote') : t('settings.browserNote')}
            </p>
            {location.kind === 'browser' ? (
              <>
                <div className="settings-storage-row">
                  <span className="muted">{t('settings.usage')}</span>
                  <strong>
                    {usage === undefined
                      ? t('common.loading')
                      : usage && usage.quota > 0
                        ? t('settings.usageValue', {
                            used: formatBytes(usage.usage, language),
                            quota: formatBytes(usage.quota, language)
                          })
                        : t('settings.usageUnavailable')}
                  </strong>
                </div>
                {persisted !== null ? (
                  <div className="settings-storage-row">
                    <span className="muted">
                      {persisted ? t('settings.persistedYes') : t('settings.persistedNo')}
                    </span>
                    {!persisted ? (
                      <button
                        type="button"
                        className="button button-secondary button-sm"
                        onClick={() => void requestPersistence()}
                        disabled={busy}
                      >
                        {t('settings.requestPersistent')}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        </section>

        <section className="settings-section">
          <h3>{t('settings.shortcutSection')}</h3>
          <p className="hint">{t('settings.shortcutBody')}</p>
          <button
            type="button"
            className="button button-quiet"
            onClick={() => void forgetShortcut()}
            disabled={busy}
          >
            <Icon name="x" size={17} />
            {t('settings.forgetShortcut')}
          </button>
        </section>

        {location.kind === 'browser' ? (
          <section className="settings-section settings-danger">
            <h3>{t('settings.dangerSection')}</h3>
            <p className="hint">{t('settings.dangerBody')}</p>
            <button
              type="button"
              className="button button-danger-soft"
              onClick={onRequestRemoveVault}
              disabled={busy}
            >
              <Icon name="trash" size={17} />
              {t('settings.removeVault')}
            </button>
          </section>
        ) : null}

        <section className="settings-section settings-about">
          <h3>{t('settings.aboutSection')}</h3>
          <div className="about-grid">
            <span className="muted">{t('settings.version', { version: APP_VERSION })}</span>
            <a
              href={REPOSITORY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-link"
            >
              {t('settings.source')}
              <Icon name="externalLink" size={15} />
            </a>
            <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer" className="text-link">
              {t('settings.license')}
              <Icon name="externalLink" size={15} />
            </a>
            <button
              type="button"
              className="text-link"
              onClick={() => {
                onClose()
                onOpenGuide()
              }}
            >
              {t('settings.guide')}
              <Icon name="chevronRight" size={15} className="icon-flip-rtl" />
            </button>
          </div>
        </section>
      </div>
    </Modal>
  )
}
