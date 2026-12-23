import { useTranslation } from 'react-i18next'
import type { UpdateInfo } from '../../../shared/types'
import { Icon } from '../icons'
import { formatBytes } from '../lib'

interface Props {
  update: UpdateInfo
  onDismiss: () => void
}

export default function UpdateNotice({ update, onDismiss }: Props) {
  const { t } = useTranslation()

  return (
    <div className="update-notice">
      <div className="update-notice-head">
        <span className="update-notice-title">
          <Icon name="download" size={14} />
          {t('update.available')}
        </span>
        <button className="icon-btn" onClick={onDismiss} title={t('common.close')}>
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="update-notice-version">
        v{update.latestVersion}
        {update.size !== null && update.size > 0 && (
          <span className="update-notice-size">{formatBytes(update.size)}</span>
        )}
      </div>
      <div className="update-notice-actions">
        <button
          className="update-notice-download"
          onClick={() => window.api.openExternal(update.url)}
        >
          <Icon name="download" size={14} />
          {t('update.download')}
        </button>
        {update.sourceUrl && (
          <button
            className="update-notice-source"
            onClick={() => window.api.openExternal(update.sourceUrl)}
          >
            {t('update.source')}
          </button>
        )}
      </div>
    </div>
  )
}
