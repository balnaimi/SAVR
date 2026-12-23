import type { ReactNode } from 'react'
import { useI18n } from '@/i18n'
import { Modal } from './Modal'
import { Spinner } from './Icon'

interface ConfirmDialogProps {
  title: ReactNode
  body: ReactNode
  confirmLabel: string
  onConfirm: () => void
  onClose: () => void
  busy?: boolean
  tone?: 'default' | 'danger'
}

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  onConfirm,
  onClose,
  busy = false,
  tone = 'default'
}: ConfirmDialogProps) {
  const { t } = useI18n()
  return (
    <Modal
      title={title}
      onClose={onClose}
      size="sm"
      dismissible={!busy}
      footer={
        <>
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
            disabled={busy}
            data-autofocus
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className={`button ${tone === 'danger' ? 'button-danger' : 'button-primary'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? <Spinner /> : null}
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="confirm-body">{body}</div>
    </Modal>
  )
}
