import { Notification } from 'electron'
import { setTimeout as delay } from 'timers/promises'
import { loadRepositories, loadSettings, loadSets } from './store'
import { runScheduledMaintenance, runScheduledSet } from './service'

export interface CliArgs {
  /** run this backup set once and exit */
  runSet: string | null
  /** run repository maintenance once and exit */
  maintenance: string | null
  /** keep the process alive after a scheduled run so the notification is visible */
  quiet: boolean
}

/**
 * Parse the small command line the scheduler uses.
 *
 * A timer cannot click a button, so `--run-set <id>` performs one backup and
 * `--maintenance <repository-id>` performs one maintenance plan without opening a window.
 * Everything else is ignored, which keeps the GUI behaviour untouched.
 */
export function parseCliArgs(argv: string[]): CliArgs {
  let runSet: string | null = null
  let maintenance: string | null = null
  let quiet = false
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (arg === '--run-set') {
      const value = argv[index + 1]
      if (value && !value.startsWith('--')) {
        runSet = value
        index++
      }
    } else if (arg.startsWith('--run-set=')) {
      runSet = arg.slice('--run-set='.length) || null
    } else if (arg === '--maintenance') {
      const value = argv[index + 1]
      if (value && !value.startsWith('--')) {
        maintenance = value
        index++
      }
    } else if (arg.startsWith('--maintenance=')) {
      maintenance = arg.slice('--maintenance='.length) || null
    } else if (arg === '--quiet') {
      quiet = true
    }
  }
  return { runSet, maintenance, quiet }
}

/**
 * Run one set for the scheduler and translate the outcome into an exit code.
 *
 * Exit codes: 0 success, 1 backup failed, 2 the set does not exist.
 */
export async function reportScheduledRun(setId: string): Promise<number> {
  try {
    const sets = await loadSets()
    if (!sets.some((set) => set.id === setId)) {
      console.error(`savr: unknown backup set ${setId}`)
      return 2
    }

    const result = await runScheduledSet(setId)
    await notifyOutcome(result.status === 'done', result.setName ?? setId, result.message)
    return result.status === 'done' ? 0 : 1
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`savr: scheduled run failed: ${message}`)
    await notifyOutcome(false, setId, message)
    return 1
  }
}

/**
 * Run one repository's maintenance plan for the scheduler and translate the outcome into an
 * exit code. The run's own result is persisted, so the Health page can show it after restart.
 */
export async function reportScheduledMaintenance(repositoryId: string): Promise<number> {
  try {
    const repositories = await loadRepositories()
    const repository = repositories.find((item) => item.id === repositoryId)
    if (!repository) {
      console.error(`savr: unknown repository ${repositoryId}`)
      return 2
    }

    const run = await runScheduledMaintenance(repositoryId)
    await notifyMaintenanceOutcome(run.ok, repository.name, run.message)
    return run.ok ? 0 : 1
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`savr: scheduled maintenance failed: ${message}`)
    await notifyMaintenanceOutcome(false, repositoryId, message)
    return 1
  }
}

async function notifyOutcome(ok: boolean, name: string, detail: string): Promise<void> {
  try {
    const settings = await loadSettings()
    if (!Notification.isSupported()) return
    const title = ok ? 'SAVR: backup finished' : 'SAVR: backup failed'
    const body = ok ? `${name} was backed up.` : `${name}: ${detail}`
    new Notification({ title, body, urgency: ok ? 'normal' : 'critical' }).show()
    // Give the notification daemon a moment to display it before the process exits.
    await delay(settings.general.notificationDelayMs)
  } catch {
    // Never fail a backup because a notification could not be shown.
  }
}

async function notifyMaintenanceOutcome(ok: boolean, name: string, detail: string): Promise<void> {
  try {
    const settings = await loadSettings()
    if (!Notification.isSupported()) return
    const title = ok ? 'SAVR: maintenance finished' : 'SAVR: maintenance failed'
    const body = ok ? `Repository maintenance finished for ${name}.` : `${name}: ${detail}`
    new Notification({ title, body, urgency: ok ? 'normal' : 'critical' }).show()
    await delay(settings.general.notificationDelayMs)
  } catch {
    // Never fail maintenance because a notification could not be shown.
  }
}
