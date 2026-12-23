import { useRef, useState, type FormEvent } from 'react'
import { useI18n } from '@/i18n'
import { useErrorText } from '@/hooks/useErrorText'
import type { VaultLocation } from '@/lib/locations'
import { Alert } from '@/components/Alert'
import { Icon, Spinner } from '@/components/Icon'
import { BrandMark } from '@/components/Logo'

interface UnlockPageProps {
  location: VaultLocation
  onUnlock: (password: string) => Promise<void>
  onBack: () => void
}

export function UnlockPage({ location, onUnlock, onBack }: UnlockPageProps) {
  const { t } = useI18n()
  const describeError = useErrorText()
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (!password || busy) return
    setBusy(true)
    setError(null)
    try {
      await onUnlock(password)
    } catch (caught) {
      setError(describeError(caught))
      setBusy(false)
      window.setTimeout(() => inputRef.current?.focus(), 0)
    }
  }

  return (
    <div className="unlock-page">
      <div className="unlock-backdrop" aria-hidden="true" />
      <div className="unlock-card">
        <div className="unlock-mark">
          <BrandMark size={54} />
        </div>
        <p className="eyebrow eyebrow-center">{t('unlock.eyebrow')}</p>
        <h1>{t('unlock.title')}</h1>
        <p className="unlock-subtitle">{t('unlock.subtitle')}</p>

        <div className="unlock-location">
          <span className="muted">{t('unlock.target')}</span>
          <span className="unlock-location-value">
            <Icon name={location.kind === 'folder' ? 'folderOpen' : 'monitor'} size={17} />
            <span>
              {location.kind === 'folder' ? t('unlock.folderVault') : t('unlock.browserVault')}
              {location.kind === 'folder' ? (
                <span className="unlock-folder-name" dir="ltr">
                  {location.handle.name}
                </span>
              ) : null}
            </span>
          </span>
        </div>

        {error ? <Alert tone="error">{error}</Alert> : null}

        <form onSubmit={(event) => void submit(event)} className="form-stack">
          <div className="field">
            <label htmlFor="unlock-password">{t('unlock.passwordLabel')}</label>
            <div className="input-with-action">
              <input
                id="unlock-password"
                ref={inputRef}
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value)
                  if (error) setError(null)
                }}
                placeholder={t('unlock.passwordPlaceholder')}
                autoComplete="current-password"
                dir="ltr"
                autoFocus
                disabled={busy}
                required
              />
              <button
                type="button"
                className="input-action"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? t('common.hidePassword') : t('common.showPassword')}
                title={showPassword ? t('common.hidePassword') : t('common.showPassword')}
                tabIndex={-1}
              >
                <Icon name={showPassword ? 'eyeOff' : 'eye'} size={19} />
              </button>
            </div>
          </div>
          <button
            type="submit"
            className="button button-primary button-lg button-block"
            disabled={busy || !password}
          >
            {busy ? <Spinner /> : <Icon name="lock" size={19} />}
            {busy ? t('unlock.unlocking') : t('unlock.submit')}
          </button>
        </form>

        <p className="unlock-note">
          <Icon name="shieldCheck" size={16} />
          {t('unlock.note')}
        </p>
        <button type="button" className="text-link unlock-switch" onClick={onBack}>
          <Icon name="arrowLeft" size={16} className="icon-flip-rtl" />
          {t('unlock.differentVault')}
        </button>
      </div>
    </div>
  )
}
