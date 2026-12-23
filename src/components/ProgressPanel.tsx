import { Spinner } from './Icon'
import { ProgressBar } from './ProgressBar'

interface ProgressPanelProps {
  title: string
  description?: string
  label?: string
  percent?: number | null
  detail?: string
  currentPath?: string
  currentLabel?: string
  cancelLabel?: string
  onCancel?: () => void
}

export function ProgressPanel({
  title,
  description,
  label,
  percent,
  detail,
  currentPath,
  currentLabel,
  cancelLabel,
  onCancel
}: ProgressPanelProps) {
  return (
    <div className="progress-panel" aria-busy="true">
      <div className="progress-heading">
        <Spinner />
        <div>
          <h3>{title}</h3>
          {description ? <p className="muted">{description}</p> : null}
        </div>
      </div>
      <ProgressBar value={percent} label={label ?? title} />
      <div className="progress-meta" aria-live="polite">
        {label ? <span>{label}</span> : null}
        {detail ? <span className="progress-detail">{detail}</span> : null}
      </div>
      {currentPath ? (
        <div className="progress-current">
          {currentLabel ? <span className="muted">{currentLabel}</span> : null}
          <span className="mono path-text" dir="ltr">
            {currentPath}
          </span>
        </div>
      ) : null}
      {onCancel && cancelLabel ? (
        <div className="progress-actions">
          <button type="button" className="button button-secondary button-sm" onClick={onCancel}>
            {cancelLabel}
          </button>
        </div>
      ) : null}
    </div>
  )
}
