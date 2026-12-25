import { execFile } from 'child_process'
import { promises as fs } from 'fs'
import { homedir } from 'os'
import { join } from 'path'
import { promisify } from 'util'
import type { ScheduleSpec } from '../../shared/types'

const execFileAsync = promisify(execFile)

export const UNIT_PREFIX = 'savr-backup'
export const MAINTENANCE_UNIT_PREFIX = 'savr-maintenance'
/** systemd timer files live in the user unit directory. */
export function unitDirectory(): string {
  return join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'systemd', 'user')
}

export function unitName(setId: string): string {
  return `${UNIT_PREFIX}-${safeUnitId(setId)}`
}

export function maintenanceUnitName(repositoryId: string): string {
  return `${MAINTENANCE_UNIT_PREFIX}-${safeUnitId(repositoryId)}`
}

function safeUnitId(value: string): string {
  // systemd unit names must avoid characters it treats specially.
  return value.replace(/[^a-zA-Z0-9-]/g, '-').slice(0, 40)
}

/** `OnCalendar=` value for a schedule, or a validation error. */
export function calendarFor(
  schedule: ScheduleSpec
): { ok: true; value: string } | { ok: false; error: string } {
  if (schedule.kind === 'custom') {
    const value = (schedule.custom ?? '').trim()
    if (!value) return { ok: false, error: 'scheduleCustomRequired' }
    // Keep the value to a single calendar expression: no newlines, no extra directives.
    if (/[\r\n]/.test(value)) return { ok: false, error: 'scheduleInvalid' }
    if (value.length > 120) return { ok: false, error: 'scheduleInvalid' }
    return { ok: true, value }
  }

  if (schedule.kind === 'hourly') return { ok: true, value: 'hourly' }
  if (schedule.kind === 'daily') {
    const hour = clamp(schedule.hour ?? 3, 0, 23)
    const minute = clamp(schedule.minute ?? 0, 0, 59)
    return { ok: true, value: `${pad(hour)}:${pad(minute)}` }
  }
  if (schedule.kind === 'weekly') {
    const weekday = (schedule.weekday ?? 'Mon').slice(0, 3)
    const allowed = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    if (!allowed.includes(weekday)) return { ok: false, error: 'scheduleInvalid' }
    const hour = clamp(schedule.hour ?? 3, 0, 23)
    const minute = clamp(schedule.minute ?? 0, 0, 59)
    return { ok: true, value: `${weekday} ${pad(hour)}:${pad(minute)}` }
  }
  return { ok: false, error: 'scheduleInvalid' }
}

export interface TimerFiles {
  service: string
  timer: string
}

/**
 * Build the unit pair for one scheduled headless run.
 *
 * `Persistent=true` gives the catch-up behaviour: a run missed while the machine was off is
 * started as soon as the timer can run again.
 */
interface TimerFileInput {
  unit: string
  execLine: string
  calendar: string
  serviceDescription: string
  timerDescription: string
  workingDirectory?: string
}

function buildTimerFiles(input: TimerFileInput): TimerFiles {
  const { unit, calendar, workingDirectory } = input
  const service = [
    '[Unit]',
    `Description=${input.serviceDescription}`,
    'After=network-online.target',
    '',
    '[Service]',
    'Type=oneshot',
    `ExecStart=${input.execLine}`,
    workingDirectory ? `WorkingDirectory=${workingDirectory}` : '',
    // A long first backup must not be killed by the default start timeout.
    'TimeoutStartSec=infinity',
    'Nice=10',
    'IOSchedulingClass=idle',
    '',
    '[Install]',
    'WantedBy=default.target',
    ''
  ]
    .filter((line) => line !== '')
    .join('\n')

  const timer = [
    '[Unit]',
    `Description=${input.timerDescription}`,
    '',
    '[Timer]',
    `OnCalendar=${calendar}`,
    'Persistent=true',
    'AccuracySec=1min',
    `Unit=${unit}.service`,
    '',
    '[Install]',
    'WantedBy=timers.target',
    ''
  ].join('\n')

  return { service, timer }
}

export function timerFiles(input: {
  unit: string
  executable: string
  setId: string
  calendar: string
  workingDirectory?: string
}): TimerFiles {
  return buildTimerFiles({
    unit: input.unit,
    execLine: `${quote(input.executable)} --run-set ${quote(input.setId)}`,
    calendar: input.calendar,
    serviceDescription: `SAVR backup (${input.setId})`,
    timerDescription: `SAVR backup schedule (${input.setId})`,
    ...(input.workingDirectory ? { workingDirectory: input.workingDirectory } : {})
  })
}

export function maintenanceTimerFiles(input: {
  unit: string
  executable: string
  repositoryId: string
  calendar: string
  workingDirectory?: string
}): TimerFiles {
  return buildTimerFiles({
    unit: input.unit,
    execLine: `${quote(input.executable)} --maintenance ${quote(input.repositoryId)}`,
    calendar: input.calendar,
    serviceDescription: `SAVR maintenance (${input.repositoryId})`,
    timerDescription: `SAVR maintenance schedule (${input.repositoryId})`,
    ...(input.workingDirectory ? { workingDirectory: input.workingDirectory } : {})
  })
}

export interface ApplyResult {
  ok: boolean
  /** error code when ok is false */
  error?: string
  /** true when systemd accepted and enabled the timer */
  enabled: boolean
  unit?: string
  detail?: string
}

/** Write both units and ask systemd to pick them up. */
async function writeTimerFiles(unit: string, files: TimerFiles): Promise<ApplyResult> {
  const directory = unitDirectory()

  try {
    await fs.mkdir(directory, { recursive: true })
    await fs.writeFile(join(directory, `${unit}.service`), files.service, 'utf8')
    await fs.writeFile(join(directory, `${unit}.timer`), files.timer, 'utf8')
  } catch (error) {
    return {
      ok: false,
      error: 'scheduleWriteFailed',
      enabled: false,
      detail: error instanceof Error ? error.message : String(error)
    }
  }

  try {
    await systemctl(['daemon-reload'])
    await systemctl(['enable', '--now', `${unit}.timer`])
    return { ok: true, enabled: true, unit }
  } catch (error) {
    // The files are on disk, but systemd did not accept them; report it instead of pretending.
    return {
      ok: false,
      error: 'scheduleEnableFailed',
      enabled: false,
      unit,
      detail: error instanceof Error ? error.message : String(error)
    }
  }
}

export async function applyTimer(input: {
  unit: string
  executable: string
  setId: string
  calendar: string
  workingDirectory?: string
}): Promise<ApplyResult> {
  return writeTimerFiles(input.unit, timerFiles(input))
}

export async function applyMaintenanceTimer(input: {
  unit: string
  executable: string
  repositoryId: string
  calendar: string
  workingDirectory?: string
}): Promise<ApplyResult> {
  return writeTimerFiles(input.unit, maintenanceTimerFiles(input))
}

export async function removeTimer(unit: string): Promise<ApplyResult> {
  const directory = unitDirectory()
  try {
    await systemctl(['disable', '--now', `${unit}.timer`]).catch(() => undefined)
    await fs.rm(join(directory, `${unit}.timer`), { force: true })
    await fs.rm(join(directory, `${unit}.service`), { force: true })
    await systemctl(['daemon-reload']).catch(() => undefined)
    return { ok: true, enabled: false, unit }
  } catch (error) {
    return {
      ok: false,
      error: 'scheduleRemoveFailed',
      enabled: false,
      unit,
      detail: error instanceof Error ? error.message : String(error)
    }
  }
}

export interface TimerStatus {
  installed: boolean
  active: boolean
  /** next elapse reported by systemd, when available */
  nextRun: string | null
  detail?: string
}

export async function timerStatus(unit: string): Promise<TimerStatus> {
  const directory = unitDirectory()
  const installed =
    (await exists(join(directory, `${unit}.timer`))) &&
    (await exists(join(directory, `${unit}.service`)))
  if (!installed) return { installed: false, active: false, nextRun: null }

  try {
    const { stdout } = await systemctl([
      'show',
      `${unit}.timer`,
      '--property=ActiveState',
      '--property=NextElapseUSecRealtime',
      '--property=NextElapseUSecMonotonic'
    ])
    const properties = parseProperties(stdout)
    const next = properties.NextElapseUSecRealtime || properties.NextElapseUSecMonotonic
    return {
      installed: true,
      active: properties.ActiveState === 'active',
      nextRun: formatSystemdTime(next)
    }
  } catch (error) {
    return {
      installed: true,
      active: false,
      nextRun: null,
      detail: error instanceof Error ? error.message : String(error)
    }
  }
}

/** True when the host actually runs systemd for this user. */
export async function schedulingAvailable(): Promise<boolean> {
  if (process.platform !== 'linux') return false
  try {
    await systemctl(['--version'])
    return true
  } catch {
    return false
  }
}

async function systemctl(args: string[]): Promise<{ stdout: string; stderr: string }> {
  return execFileAsync('systemctl', ['--user', ...args], { encoding: 'utf8', timeout: 20_000 })
}

function parseProperties(stdout: string): Record<string, string> {
  const result: Record<string, string> = {}
  for (const line of stdout.split('\n')) {
    const index = line.indexOf('=')
    if (index <= 0) continue
    result[line.slice(0, index)] = line.slice(index + 1).trim()
  }
  return result
}

/** systemd reports either a microsecond timestamp or "n/a". */
function formatSystemdTime(value: string | undefined): string | null {
  if (!value || value === 'n/a' || value === '0') return null
  const micros = Number(value)
  if (!Number.isFinite(micros) || micros <= 0) return null
  return new Date(micros / 1000).toISOString()
}

async function exists(path: string): Promise<boolean> {
  try {
    await fs.access(path)
    return true
  } catch {
    return false
  }
}

/** Quote for a systemd ExecStart line. */
function quote(value: string): string {
  return `"${value.replace(/(["\\])/g, '\\$1')}"`
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.trunc(value)))
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}
