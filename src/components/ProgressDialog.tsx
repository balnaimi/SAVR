import { Modal } from './Modal'
import { ProgressPanel } from './ProgressPanel'

interface ProgressDialogProps {
  title: string
  panelTitle: string
  description?: string
  label?: string
  percent?: number | null
  detail?: string
  currentPath?: string
  currentLabel?: string
  cancelLabel: string
  onCancel: () => void
}

export function ProgressDialog({
  title,
  panelTitle,
  description,
  label,
  percent,
  detail,
  currentPath,
  currentLabel,
  cancelLabel,
  onCancel
}: ProgressDialogProps) {
  return (
    <Modal title={title} onClose={() => undefined} size="sm" dismissible={false} hideClose>
      <ProgressPanel
        title={panelTitle}
        description={description}
        label={label}
        percent={percent}
        detail={detail}
        currentPath={currentPath}
        currentLabel={currentLabel}
        cancelLabel={cancelLabel}
        onCancel={onCancel}
      />
    </Modal>
  )
}
