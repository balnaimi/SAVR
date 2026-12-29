import { useTranslation } from 'react-i18next'
import type { InterfaceMode } from '../../../shared/types'
import { Icon } from '../icons'

interface Props {
  mode: InterfaceMode
  onChange: (mode: InterfaceMode) => void | Promise<void>
  variant?: 'compact' | 'choices'
  disabled?: boolean
}

export default function InterfaceModeSwitch({
  mode,
  onChange,
  variant = 'compact',
  disabled = false
}: Props) {
  const { t } = useTranslation()

  if (variant === 'choices') {
    return (
      <div className="mode-choices" role="group" aria-label={t('mode.label')}>
        <button
          type="button"
          className={'mode-choice' + (mode === 'simple' ? ' on' : '')}
          aria-pressed={mode === 'simple'}
          onClick={() => void onChange('simple')}
          disabled={disabled}
        >
          <span className="mode-choice-head">
            <Icon name="shield" size={16} />
            {t('mode.simple')}
          </span>
          <span className="mode-choice-desc">{t('mode.simpleDesc')}</span>
        </button>
        <button
          type="button"
          className={'mode-choice' + (mode === 'advanced' ? ' on' : '')}
          aria-pressed={mode === 'advanced'}
          onClick={() => void onChange('advanced')}
          disabled={disabled}
        >
          <span className="mode-choice-head">
            <Icon name="settings" size={16} />
            {t('mode.advanced')}
          </span>
          <span className="mode-choice-desc">{t('mode.advancedDesc')}</span>
        </button>
      </div>
    )
  }

  return (
    <div className="mode-switch" role="group" aria-label={t('mode.label')}>
      <button
        type="button"
        className={mode === 'simple' ? 'on' : ''}
        aria-pressed={mode === 'simple'}
        onClick={() => void onChange('simple')}
        disabled={disabled}
      >
        {t('mode.simple')}
      </button>
      <button
        type="button"
        className={mode === 'advanced' ? 'on' : ''}
        aria-pressed={mode === 'advanced'}
        onClick={() => void onChange('advanced')}
        disabled={disabled}
      >
        {t('mode.advanced')}
      </button>
    </div>
  )
}
