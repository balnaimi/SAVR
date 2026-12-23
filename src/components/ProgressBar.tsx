interface ProgressBarProps {
  value?: number | null
  label?: string
}

export function ProgressBar({ value, label }: ProgressBarProps) {
  const indeterminate = value === null || value === undefined
  const percent = indeterminate ? 0 : Math.max(0, Math.min(100, (value ?? 0) * 100))
  return (
    <div
      className={`progress${indeterminate ? ' progress-indeterminate' : ''}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={indeterminate ? undefined : 0}
      aria-valuemax={indeterminate ? undefined : 100}
      aria-valuenow={indeterminate ? undefined : Math.round(percent)}
    >
      <span style={{ width: indeterminate ? undefined : `${percent}%` }} />
    </div>
  )
}
