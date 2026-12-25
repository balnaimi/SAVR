import { spawn } from 'child_process'
import { createWriteStream, mkdirSync } from 'fs'
import { join } from 'path'
import type { JobKind, JobProgress, JobResult, JobStatus } from '../../shared/types'

export interface ResticRunOptions {
  jobId: string
  label: string
  args: string[]
  /** restic binary path */
  binary: string
  /** child environment, built by env.ts */
  env: NodeJS.ProcessEnv
  /** directory for the per-job log file */
  logDir: string
  /** job kind reported on progress events */
  kind?: JobKind
  setId?: string
  signal?: AbortSignal
  onProgress?: (progress: JobProgress) => void
}

interface ResticStatusLine {
  message_type?: string
  percent_done?: number
  total_files?: number
  files_done?: number
  total_bytes?: number
  bytes_done?: number
  seconds_elapsed?: number
  seconds_remaining?: number
  current_files?: string[]
  error_count?: number
  message?: string
  code?: number
  id?: string
  snapshot_id?: string
}

export interface ResticProgressValues {
  percent: number
  filesDone: number
  totalFiles: number
  bytesDone: number
  totalBytes: number
  secondsElapsed: number
  secondsRemaining: number
  currentFiles: string[]
  errorCount: number
}

export interface ParsedResticLine {
  kind: 'status' | 'summary' | 'error' | 'other'
  /** normalised progress values, present for status records */
  progress?: ResticProgressValues
  summary?: Record<string, unknown>
  snapshotId?: string
  message?: string
}

/**
 * Interpret one line of restic's JSON output.
 *
 * Restic emits a `status` record for progress, a final `summary`, and `error`/`exit_error`
 * records for problems. Anything that is not JSON is reported as an error rather than
 * thrown, so one odd line can never kill a running backup.
 */
export function parseResticLine(line: string): ParsedResticLine | null {
  const trimmed = line.trim()
  if (!trimmed) return null

  let parsed: ResticStatusLine & Record<string, unknown>
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return { kind: 'error', message: trimmed }
  }

  const type = parsed.message_type

  if (type === 'status') {
    return {
      kind: 'status',
      progress: {
        percent: Math.round((parsed.percent_done ?? 0) * 1000) / 10,
        filesDone: parsed.files_done ?? 0,
        totalFiles: parsed.total_files ?? 0,
        bytesDone: parsed.bytes_done ?? 0,
        totalBytes: parsed.total_bytes ?? 0,
        secondsElapsed: parsed.seconds_elapsed ?? 0,
        secondsRemaining: parsed.seconds_remaining ?? 0,
        currentFiles: parsed.current_files ?? [],
        errorCount: parsed.error_count ?? 0
      }
    }
  }

  if (type === 'summary') {
    return {
      kind: 'summary',
      summary: parsed,
      snapshotId: typeof parsed.snapshot_id === 'string' ? parsed.snapshot_id : undefined
    }
  }

  if (type === 'error' || type === 'exit_error') {
    return {
      kind: 'error',
      message: typeof parsed.message === 'string' ? parsed.message : trimmed
    }
  }

  // `restic ls --json` and snapshot records use `id`; the backup summary uses `snapshot_id`.
  const identifier =
    typeof parsed.snapshot_id === 'string'
      ? parsed.snapshot_id
      : typeof parsed.id === 'string'
        ? parsed.id
        : undefined

  return { kind: 'other', snapshotId: identifier }
}

export interface ResticRawResult {
  status: JobStatus
  exitCode: number | null
  stdout: string
  stderrLines: string[]
  summary: Record<string, unknown> | null
  snapshotId: string | null
  errorLines: string[]
  logFile: string
}

/** Exit codes documented by restic (see `restic backup --help`). */
export const EXIT_CODES: Record<number, string> = {
  0: 'ok',
  1: 'fatal',
  2: 'goRuntime',
  3: 'incomplete',
  10: 'repositoryMissing',
  11: 'repositoryLocked',
  12: 'wrongPassword'
}

/**
 * Run one restic command and stream its JSON output.
 *
 * The child is started without a shell, so every argument is passed verbatim and no
 * user-supplied path can be interpreted as a command. Password material never appears on
 * the command line (it travels through RESTIC_PASSWORD_FILE).
 */
export async function runRestic(options: ResticRunOptions): Promise<ResticRawResult> {
  const { jobId, label, args, binary, env, logDir, signal, onProgress } = options
  const kind = options.kind ?? 'backup'
  mkdirSync(logDir, { recursive: true })
  const logFile = join(logDir, `${jobId}.log`)
  const log = createWriteStream(logFile, { flags: 'a' })
  log.write(`# ${new Date().toISOString()} restic ${args.join(' ')}\n`)

  let stdout = ''
  let stdoutBuffer = ''
  const stderrLines: string[] = []
  let stderrBuffer = ''
  let summary: Record<string, unknown> | null = null
  let snapshotId: string | null = null
  const errorLines: string[] = []

  const child = spawn(binary, args, { env, signal })
  log.write(`# pid ${child.pid ?? 'unknown'} (${label})\n`)

  const handleJsonLine = (line: string): void => {
    const trimmed = line.trim()
    if (!trimmed) return
    stdout += trimmed + '\n'

    const parsed = parseResticLine(trimmed)
    if (!parsed) return

    if (parsed.kind === 'status') {
      if (onProgress && parsed.progress) {
        onProgress({
          jobId,
          kind,
          setId: options.setId,
          ...parsed.progress
        })
      }
      return
    }

    if (parsed.kind === 'summary') {
      summary = parsed.summary ?? null
      if (parsed.snapshotId) snapshotId = parsed.snapshotId
      return
    }

    if (parsed.kind === 'error') {
      if (parsed.message) errorLines.push(parsed.message)
      return
    }

    if (parsed.snapshotId) snapshotId = parsed.snapshotId
  }

  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk: string) => {
    stdoutBuffer += chunk
    let index = stdoutBuffer.indexOf('\n')
    while (index !== -1) {
      handleJsonLine(stdoutBuffer.slice(0, index))
      stdoutBuffer = stdoutBuffer.slice(index + 1)
      index = stdoutBuffer.indexOf('\n')
    }
  })

  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk: string) => {
    log.write(chunk)
    stderrBuffer += chunk
    let index = stderrBuffer.indexOf('\n')
    while (index !== -1) {
      const line = stderrBuffer.slice(0, index).trimEnd()
      if (line) stderrLines.push(line)
      stderrBuffer = stderrBuffer.slice(index + 1)
      index = stderrBuffer.indexOf('\n')
    }
  })

  const exitCode = await new Promise<number | null>((resolve) => {
    child.on('error', (error) => {
      errorLines.push(error.message)
      resolve(null)
    })
    child.on('close', (code) => resolve(code))
  })

  if (stdoutBuffer.trim()) handleJsonLine(stdoutBuffer)
  if (stderrBuffer.trim()) stderrLines.push(stderrBuffer.trimEnd())
  log.write(`# exit ${exitCode}\n`)
  log.end()

  const cancelled = signal?.aborted === true
  let status: JobStatus = 'done'
  if (cancelled) status = 'cancelled'
  else if (exitCode !== 0) status = 'failed'

  return {
    status,
    exitCode,
    stdout,
    stderrLines,
    summary,
    snapshotId,
    errorLines,
    logFile
  }
}

export interface ResticRunnerDeps {
  binary: string
  env: NodeJS.ProcessEnv
  logDir: string
}

/** Runs a restic command that returns JSON on stdout and is not a long backup job. */
export async function runResticJson<T>(
  deps: ResticRunnerDeps,
  args: string[],
  options: { signal?: AbortSignal; tolerateExitCodes?: number[] } = {}
): Promise<{ data: T; raw: ResticRawResult }> {
  const raw = await runRestic({
    jobId: `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    label: args[0] ?? 'restic',
    args,
    binary: deps.binary,
    env: deps.env,
    logDir: deps.logDir,
    signal: options.signal
  })

  const tolerated = options.tolerateExitCodes ?? [0]
  if (raw.exitCode === null || (!tolerated.includes(raw.exitCode) && raw.exitCode !== 0)) {
    const detail = [...raw.errorLines, ...raw.stderrLines].slice(-6).join('; ')
    throw new ResticError(describeExit(raw.exitCode), raw.exitCode, detail, raw.stderrLines)
  }

  const text = raw.stdout.trim()
  if (!text) return { data: null as T, raw }
  try {
    return { data: JSON.parse(text) as T, raw }
  } catch {
    throw new ResticError('unexpectedOutput', raw.exitCode, text.slice(0, 400), raw.stderrLines)
  }
}

/**
 * Parse either one JSON document or one JSON object per line.
 *
 * `restic ls --json` emits a snapshot record followed by node records as newline-delimited JSON,
 * unlike most restic commands which print one JSON document. Accept both shapes so callers do
 * not have to special-case the version of restic that is bundled.
 */
export function parseJsonLines<T>(text: string): T[] {
  const trimmed = text.trim()
  if (!trimmed) return []
  try {
    const parsed = JSON.parse(trimmed) as unknown
    return (Array.isArray(parsed) ? parsed : [parsed]) as T[]
  } catch {
    // Not one JSON document. It may be newline-delimited JSON or several documents such as
    // `restic forget --json --prune`, which prints the forget groups followed by a prune summary.
  }
  const documents: T[] = []
  for (const line of trimmed.split(/\r?\n/)) {
    const value = line.trim()
    if (!value) continue
    const parsed = JSON.parse(value) as unknown
    if (Array.isArray(parsed)) documents.push(...(parsed as T[]))
    else documents.push(parsed as T)
  }
  return documents
}

/** Like runResticJson, but for restic's newline-delimited JSON commands such as `ls`. */
export async function runResticJsonLines<T>(
  deps: ResticRunnerDeps,
  args: string[],
  options: { signal?: AbortSignal; tolerateExitCodes?: number[] } = {}
): Promise<{ data: T[]; raw: ResticRawResult }> {
  const raw = await runRestic({
    jobId: `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    label: args[0] ?? 'restic',
    args,
    binary: deps.binary,
    env: deps.env,
    logDir: deps.logDir,
    signal: options.signal
  })
  const tolerated = options.tolerateExitCodes ?? [0]
  if (raw.exitCode === null || (!tolerated.includes(raw.exitCode) && raw.exitCode !== 0)) {
    const detail = [...raw.errorLines, ...raw.stderrLines].slice(-6).join('; ')
    throw new ResticError(describeExit(raw.exitCode), raw.exitCode, detail, raw.stderrLines)
  }

  const text = raw.stdout.trim()
  try {
    return { data: parseJsonLines<T>(text), raw }
  } catch {
    throw new ResticError('unexpectedOutput', raw.exitCode, text.slice(0, 400), raw.stderrLines)
  }
}

export interface ResticToFileOptions {
  binary: string
  env: NodeJS.ProcessEnv
  logDir: string
  args: string[]
  label: string
  destination: string
  signal?: AbortSignal
}

/**
 * Stream a binary restic command (currently `dump`) straight into a file.
 * stdout is never buffered in memory, so exporting a large file stays cheap.
 */
export async function runResticToFile(options: ResticToFileOptions): Promise<ResticRawResult> {
  const { binary, env, args, label, destination, signal, logDir } = options
  mkdirSync(logDir, { recursive: true })
  const jobId = `dump-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const logFile = join(logDir, `${jobId}.log`)
  const log = createWriteStream(logFile, { flags: 'a' })
  log.write(`# ${new Date().toISOString()} restic ${args.join(' ')} > ${destination}\n`)

  log.write(`# ${label}\n`)
  const out = createWriteStream(destination)
  const stderrLines: string[] = []
  let stderrBuffer = ''

  const child = spawn(binary, args, { env, signal })
  child.stdout.pipe(out)
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk: string) => {
    log.write(chunk)
    stderrBuffer += chunk
    let index = stderrBuffer.indexOf('\n')
    while (index !== -1) {
      const line = stderrBuffer.slice(0, index).trimEnd()
      if (line) stderrLines.push(line)
      stderrBuffer = stderrBuffer.slice(index + 1)
      index = stderrBuffer.indexOf('\n')
    }
  })

  const exitCode = await new Promise<number | null>((resolve) => {
    child.on('error', () => resolve(null))
    child.on('close', (code) => resolve(code))
  })

  await new Promise<void>((resolve) => out.end(resolve))
  log.write(`# exit ${exitCode}\n`)
  log.end()

  const errorLines = stderrLines.filter((line) => /error|fatal/i.test(line))
  let status: JobStatus = 'done'
  if (signal?.aborted) status = 'cancelled'
  else if (exitCode !== 0) status = 'failed'

  return {
    status,
    exitCode,
    stdout: '',
    stderrLines,
    summary: null,
    snapshotId: null,
    errorLines,
    logFile
  }
}

export class ResticError extends Error {
  readonly code: string
  readonly exitCode: number | null
  readonly detail: string
  readonly stderrLines: string[]

  constructor(code: string, exitCode: number | null, detail: string, stderrLines: string[] = []) {
    super(`${code}${detail ? `: ${detail}` : ''}`)
    this.name = 'ResticError'
    this.code = code
    this.exitCode = exitCode
    this.detail = detail
    this.stderrLines = stderrLines
  }
}

export function describeExit(exitCode: number | null): string {
  if (exitCode === null) return 'spawnFailed'
  return EXIT_CODES[exitCode] ?? `exit${exitCode}`
}

export function resultMessage(raw: ResticRawResult): string {
  if (raw.status === 'cancelled') return 'cancelled'
  if (raw.status === 'done') return 'ok'
  return describeExit(raw.exitCode)
}

export function toJobResult(
  jobId: string,
  kind: JobResult['kind'],
  raw: ResticRawResult,
  startedAt: string
): JobResult {
  const summary = raw.summary
  const result: JobResult = {
    jobId,
    kind,
    status: raw.status,
    startedAt,
    finishedAt: new Date().toISOString(),
    message: resultMessage(raw),
    exitCode: raw.exitCode,
    errorLines: raw.errorLines.slice(0, 50),
    snapshotId: raw.snapshotId ?? undefined
  }
  if (summary) {
    result.summary = {
      filesNew: Number(summary.files_new ?? 0),
      filesChanged: Number(summary.files_changed ?? 0),
      filesUnmodified: Number(summary.files_unmodified ?? 0),
      dirsNew: Number(summary.dirs_new ?? 0),
      totalFilesProcessed: Number(summary.total_files_processed ?? 0),
      totalBytesProcessed: Number(summary.total_bytes_processed ?? 0),
      dataAdded: Number(summary.data_added ?? 0),
      dataAddedPacked: Number(summary.data_added_packed ?? 0)
    }
  }
  return result
}
