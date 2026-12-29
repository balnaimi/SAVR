import { useTranslation } from 'react-i18next'
import type { JSX } from 'react'
import type { InterfaceMode } from '../../../shared/types'
import GuideContent from './GuideContent'
import type { Page } from './Sidebar'

interface Props {
  onNavigate: (page: Page) => void
  interfaceMode: InterfaceMode
}

export default function GuidePage({ onNavigate, interfaceMode }: Props): JSX.Element {
  const { t } = useTranslation()

  return (
    <>
      <div className="page-header">
        <div>
          <div className="page-title">{t('guide.title')}</div>
          <div className="page-subtitle">{t('guide.subtitle')}</div>
        </div>
      </div>
      <div className="settings-content">
        <GuideContent onNavigate={onNavigate} interfaceMode={interfaceMode} />
      </div>
    </>
  )
}
