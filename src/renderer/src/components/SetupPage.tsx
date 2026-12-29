import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { InterfaceMode, Language, RepositoryConfig } from '../../../shared/types'
import { Icon } from '../icons'
import { BrandMark } from './BrandMark'
import GuideContent from './GuideContent'
import InterfaceModeSwitch from './InterfaceModeSwitch'
import Modal from './Modal'

interface Props {
  notify: (message: string) => void
  describe: (code: string | undefined, detail?: string) => string
  language: Language
  interfaceMode: InterfaceMode
  onInterfaceMode: (mode: InterfaceMode) => Promise<void>
  /** apply the chosen language to the running app */
  onLanguage: (language: Language) => Promise<void>
  onDone: (repository: RepositoryConfig) => Promise<void>
}

/**
 * First-run repository setup.
 *
 * English is always the initial language. The small toggle here lets a new user switch before
 * the repository is configured; the same control is available in the sidebar afterwards.
 */
export default function SetupPage({
  notify,
  describe,
  language,
  interfaceMode,
  onInterfaceMode,
  onLanguage,
  onDone
}: Props) {
  const { t } = useTranslation()
  const simple = interfaceMode === 'simple'
  const [kind, setKind] = useState<RepositoryConfig['kind']>('local')
  const [location, setLocation] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [keyringAvailable, setKeyringAvailable] = useState(true)
  const [busy, setBusy] = useState(false)
  const [showGuide, setShowGuide] = useState(false)

  useEffect(() => {
    void (async () => {
      const keyring = await window.api.keyringStatus()
      if (keyring.ok && keyring.data) {
        setKeyringAvailable(keyring.data.available)
      }
    })()
  }, [])

  const pickFolder = async (): Promise<void> => {
    const result = await window.api.pickDirectory()
    if (result.ok && result.data && result.data.length > 0) setLocation(result.data[0])
  }

  const configure = async (init: boolean): Promise<void> => {
    if (!location.trim() || !password) return
    setBusy(true)
    try {
      const modeResult = await window.api.setInterfaceMode(interfaceMode)
      if (!modeResult.ok) throw new Error(describe(modeResult.error, modeResult.detail))
      const saved = await window.api.configureRepository({
        kind: simple ? 'local' : kind,
        location: location.trim(),
        password,
        remember
      })
      if (!saved.ok || !saved.data) throw new Error(describe(saved.error, saved.detail))

      if (init) {
        const created = await window.api.initRepository()
        if (!created.ok || !created.data) throw new Error(describe(created.error, created.detail))
        await onDone(created.data.repository)
        notify(t('settings.initDone'))
        return
      }

      await onDone(saved.data)
      notify(t('common.saved'))
    } catch (error) {
      notify(error instanceof Error ? error.message : t('errors.generic'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="lock-screen">
      <div className="lock-card setup-card">
        <div className="setup-language">
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setShowGuide(true)}
            disabled={busy}
          >
            <Icon name="book-open" size={15} />
            {t('guide.open')}
          </button>
          <div className="lang-toggle">
            <button
              className={language === 'ar' ? 'on' : ''}
              onClick={() => void onLanguage('ar')}
              disabled={busy}
            >
              {t('nav.arabic')}
            </button>
            <button
              className={language === 'en' ? 'on' : ''}
              onClick={() => void onLanguage('en')}
              disabled={busy}
            >
              {t('nav.english')}
            </button>
          </div>
        </div>

        <BrandMark size={58} className="setup-brand-mark" />
        <div className="page-title">{t('setup.title')}</div>
        <div className="page-subtitle">{t('setup.subtitle')}</div>

        <div className="setup-mode">
          <span className="setup-mode-label">{t('mode.label')}</span>
          <InterfaceModeSwitch mode={interfaceMode} onChange={onInterfaceMode} disabled={busy} />
        </div>
        <div className="setup-mode-hint">
          {simple ? t('mode.setupSimpleHint') : t('mode.setupAdvancedHint')}
        </div>

        {!simple && (
          <div className="field">
            <label htmlFor="setup-kind">{t('setup.kind')}</label>
            <select
              id="setup-kind"
              className="filter-select"
              value={kind}
              onChange={(event) => setKind(event.target.value as RepositoryConfig['kind'])}
            >
              <option value="local">{t('setup.kindLocal')}</option>
              <option value="sftp">{t('setup.kindSftp')}</option>
              <option value="rest">{t('setup.kindRest')}</option>
            </select>
          </div>
        )}

        <div className="field">
          <label htmlFor="setup-location">{t('setup.location')}</label>
          <div className="toolbar-row">
            <input
              id="setup-location"
              type="text"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
            />
            <button className="btn btn-secondary" onClick={() => void pickFolder()}>
              <Icon name="folder" size={15} />
              {t('restore.pickTarget')}
            </button>
          </div>
          <div className="hint">{t('setup.locationHint')}</div>
        </div>

        <div className="field">
          <label htmlFor="setup-password">{t('setup.password')}</label>
          <input
            id="setup-password"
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
          {simple
            ? t('setup.rememberSimple')
            : keyringAvailable
              ? t('setup.remember')
              : t('setup.rememberFile')}
        </label>

        <div className="toolbar-row setup-actions">
          <button
            className="btn btn-primary"
            disabled={busy || !location.trim() || !password}
            onClick={() => void configure(true)}
          >
            <Icon name="plus" size={16} />
            {busy ? t('setup.saving') : t('setup.create')}
          </button>
          {!simple && (
            <button
              className="btn btn-secondary"
              disabled={busy || !location.trim() || !password}
              onClick={() => void configure(false)}
            >
              <Icon name="database" size={16} />
              {t('setup.useExisting')}
            </button>
          )}
        </div>
      </div>
      {showGuide && (
        <Modal
          title={t('guide.title')}
          onClose={() => setShowGuide(false)}
          wide
          footer={
            <button className="btn btn-secondary" onClick={() => setShowGuide(false)}>
              {t('common.close')}
            </button>
          }
        >
          <GuideContent />
        </Modal>
      )}
    </div>
  )
}
