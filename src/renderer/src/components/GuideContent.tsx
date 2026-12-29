import { useState } from 'react'
import type { JSX } from 'react'
import { useTranslation } from 'react-i18next'
import type { InterfaceMode } from '../../../shared/types'
import { Icon, type IconName } from '../icons'
import { pageVisibleInMode, type Page } from './Sidebar'

interface QuickStep {
  title: string
  body: string
  action?: string
  page?: Page
}

interface GuideAction {
  label: string
  page: Page
}

interface GuideSectionData {
  id: string
  icon: IconName
  title: string
  intro: string
  steps: string[]
  note?: string
  action?: GuideAction
}

interface GuideSectionProps {
  section: GuideSectionData
  defaultOpen: boolean
  onNavigate?: (page: Page) => void
  interfaceMode: InterfaceMode
}

function GuideSection({
  section,
  defaultOpen,
  onNavigate,
  interfaceMode
}: GuideSectionProps): JSX.Element {
  const [open, setOpen] = useState(defaultOpen)
  const action = section.action

  return (
    <details
      className="card guide-section"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="guide-summary">
        <span className="guide-summary-title">
          <span className="guide-summary-icon">
            <Icon name={section.icon} size={17} />
          </span>
          {section.title}
        </span>
        <span className="guide-summary-chevron">
          <Icon name="chevron-down" size={16} />
        </span>
      </summary>
      <div className="guide-section-body">
        <p className="guide-intro">{section.intro}</p>
        <ol className="guide-steps">
          {section.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        {section.note && (
          <div className="notice info guide-note">
            <Icon name="info" size={16} />
            <div>{section.note}</div>
          </div>
        )}
        {onNavigate && action && pageVisibleInMode(action.page, interfaceMode) && (
          <button
            className="btn btn-secondary btn-sm guide-action"
            onClick={() => onNavigate(action.page)}
          >
            {action.label}
          </button>
        )}
      </div>
    </details>
  )
}

interface Props {
  /** When omitted (for example inside the first-run dialog), page shortcuts are hidden. */
  onNavigate?: (page: Page) => void
  interfaceMode?: InterfaceMode
}

export default function GuideContent({
  onNavigate,
  interfaceMode = 'advanced'
}: Props): JSX.Element {
  const { t } = useTranslation()

  const quickSteps: QuickStep[] = [
    {
      title: t('guide.quickRepoTitle'),
      body: t('guide.quickRepoBody'),
      action: t('guide.quickRepoAction'),
      page: 'settings'
    },
    {
      title: t('guide.quickSetsTitle'),
      body: t('guide.quickSetsBody'),
      action: t('guide.quickSetsAction'),
      page: 'sets'
    },
    {
      title: t('guide.quickRunTitle'),
      body: t('guide.quickRunBody'),
      action: t('guide.quickRunAction'),
      page: 'sets'
    },
    {
      title: t('guide.quickVerifyTitle'),
      body: t('guide.quickVerifyBody'),
      action: t('guide.quickVerifyAction'),
      page: 'health'
    }
  ]

  const sections: GuideSectionData[] = [
    {
      id: 'repositories',
      icon: 'database',
      title: t('guide.repositoriesTitle'),
      intro: t('guide.repositoriesIntro'),
      steps: [
        t('guide.repositoriesStep1'),
        t('guide.repositoriesStep2'),
        t('guide.repositoriesStep3'),
        t('guide.repositoriesStep4')
      ],
      note: t('guide.repositoriesNote'),
      action: { label: t('guide.repositoriesAction'), page: 'settings' }
    },
    {
      id: 'sets',
      icon: 'layers',
      title: t('guide.setsTitle'),
      intro: t('guide.setsIntro'),
      steps: [
        t('guide.setsStep1'),
        t('guide.setsStep2'),
        t('guide.setsStep3'),
        t('guide.setsStep4'),
        t('guide.setsStep5'),
        t('guide.setsStep6')
      ],
      action: { label: t('guide.setsAction'), page: 'sets' }
    },
    {
      id: 'runs',
      icon: 'clock',
      title: t('guide.runsTitle'),
      intro: t('guide.runsIntro'),
      steps: [
        t('guide.runsStep1'),
        t('guide.runsStep2'),
        t('guide.runsStep3'),
        t('guide.runsStep4'),
        t('guide.runsStep5')
      ],
      note: t('guide.runsNote'),
      action: { label: t('guide.runsAction'), page: 'history' }
    },
    {
      id: 'restore',
      icon: 'download',
      title: t('guide.restoreTitle'),
      intro: t('guide.restoreIntro'),
      steps: [
        t('guide.restoreStep1'),
        t('guide.restoreStep2'),
        t('guide.restoreStep3'),
        t('guide.restoreStep4'),
        t('guide.restoreStep5')
      ],
      note: t('guide.restoreNote'),
      action: { label: t('guide.restoreAction'), page: 'restore' }
    },
    {
      id: 'health',
      icon: 'shield',
      title: t('guide.healthTitle'),
      intro: t('guide.healthIntro'),
      steps: [
        t('guide.healthStep1'),
        t('guide.healthStep2'),
        t('guide.healthStep3'),
        t('guide.healthStep4'),
        t('guide.healthStep5'),
        t('guide.healthStep6')
      ],
      note: t('guide.healthNote'),
      action: { label: t('guide.healthAction'), page: 'health' }
    },
    {
      id: 'troubleshooting',
      icon: 'alert',
      title: t('guide.troubleshootingTitle'),
      intro: t('guide.troubleshootingIntro'),
      steps: [
        t('guide.troubleshootingStep1'),
        t('guide.troubleshootingStep2'),
        t('guide.troubleshootingStep3'),
        t('guide.troubleshootingStep4'),
        t('guide.troubleshootingStep5')
      ],
      action: { label: t('guide.troubleshootingAction'), page: 'settings' }
    },
    {
      id: 'settings',
      icon: 'settings',
      title: t('guide.settingsTitle'),
      intro: t('guide.settingsIntro'),
      steps: [
        t('guide.settingsStep1'),
        t('guide.settingsStep2'),
        t('guide.settingsStep3'),
        t('guide.settingsStep4'),
        t('guide.settingsStep5'),
        t('guide.settingsStep6')
      ],
      note: t('guide.settingsNote'),
      action: { label: t('guide.settingsAction'), page: 'settings' }
    },
    {
      id: 'modes',
      icon: 'settings',
      title: t('guide.modesTitle'),
      intro: t('guide.modesIntro'),
      steps: [t('guide.modesStep1'), t('guide.modesStep2'), t('guide.modesStep3')],
      note: t('guide.modesNote'),
      action: { label: t('guide.modesAction'), page: 'settings' }
    },
    {
      id: 'habits',
      icon: 'check-circle',
      title: t('guide.habitsTitle'),
      intro: t('guide.habitsIntro'),
      steps: [t('guide.habit1'), t('guide.habit2'), t('guide.habit3'), t('guide.habit4')],
      action: { label: t('guide.habitsAction'), page: 'health' }
    }
  ]

  return (
    <div className="guide-content">
      <div className="card">
        <div className="card-title guide-title-row">
          <Icon name="book-open" size={16} />
          {t('guide.startTitle')}
        </div>
        <div className="card-desc">{t('guide.startDesc')}</div>
        <div className="guide-start-grid">
          {quickSteps.map((step, index) => (
            <div className="guide-step" key={step.title}>
              <div className="guide-step-header">
                <span className="guide-step-number">{index + 1}</span>
                <div className="guide-step-title">{step.title}</div>
              </div>
              <p>{step.body}</p>
              {onNavigate &&
                step.action &&
                step.page &&
                pageVisibleInMode(step.page, interfaceMode) && (
                  <button
                    className="btn btn-secondary btn-sm"
                    onClick={() => onNavigate(step.page as Page)}
                  >
                    {step.action}
                  </button>
                )}
            </div>
          ))}
        </div>
      </div>

      {sections.map((section, index) => (
        <GuideSection
          key={section.id}
          section={section}
          defaultOpen={index === 0}
          onNavigate={onNavigate}
          interfaceMode={interfaceMode}
        />
      ))}
    </div>
  )
}
