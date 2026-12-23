import type { ReactNode } from 'react'
import { Icon } from './Icon'

interface AlertProps {
  tone?: 'error' | 'warning' | 'info' | 'success'
  title?: ReactNode
  children?: ReactNode
  className?: string
}

export function Alert({ tone = 'info', title, children, className }: AlertProps) {
  const icon =
    tone === 'error' || tone === 'warning'
      ? 'alertTriangle'
      : tone === 'success'
        ? 'checkCircle'
        : 'info'
  return (
    <div
      className={`alert alert-${tone}${className ? ` ${className}` : ''}`}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <Icon name={icon} size={19} />
      <div className="alert-content">
        {title ? <div className="alert-title">{title}</div> : null}
        {children ? <div className="alert-body">{children}</div> : null}
      </div>
    </div>
  )
}
