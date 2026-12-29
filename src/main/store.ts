import { promises as fs } from 'fs'
import path from 'path'
import type {
  BackupSet,
  GeneralSettings,
  HealthReport,
  HistoryEntry,
  MaintenanceConfig,
  MaintenanceRun,
  MirrorConfig,
  RepositoryConfig,
  RestoreDrillReport,
  Settings
} from '../shared/types'
import { DEFAULT_MAINTENANCE_CONFIG, DEFAULT_SCHEDULE } from '../shared/types'
import { getDataDir } from './paths'

export interface StoredSettings extends Settings {
  general: GeneralSettings
}

export const DEFAULT_GENERAL: GeneralSettings = {
  useScanCache: true,
  defaultOverwrite: 'if-newer',
  historyLimit: 200,
  staleAfterDays: 7,
  notificationDelayMs: 1500
}

export const DEFAULT_SETTINGS: StoredSettings = {
  language: 'en',
  interfaceMode: 'simple',
  general: DEFAULT_GENERAL
}

function filePath(name: string): string {
  return path.join(getDataDir(), name)
}

async function readJson<T>(name: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(filePath(name), 'utf8')
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

/** Write via a temporary file so an interrupted write can never truncate the original. */
async function writeJson(name: string, value: unknown): Promise<void> {
  const target = filePath(name)
  await fs.mkdir(path.dirname(target), { recursive: true })
  const tmp = `${target}.tmp`
  await fs.writeFile(tmp, JSON.stringify(value, null, 2), 'utf8')
  await fs.rename(tmp, target)
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

const SETTINGS_FILE = 'settings.json'
const DEFAULT_REPOSITORY_ID = 'default'

export async function loadSettings(): Promise<StoredSettings> {
  const parsed = await readJson<Partial<StoredSettings>>(SETTINGS_FILE, {})
  // New installations start in Simple mode. Installations with a repository keep the full
  // interface unless the user explicitly chooses Simple, so an upgrade never hides tools.
  const storedMode =
    parsed.interfaceMode === 'simple' || parsed.interfaceMode === 'advanced'
      ? parsed.interfaceMode
      : null
  const interfaceMode =
    storedMode ?? ((await loadRepositories()).length > 0 ? 'advanced' : 'simple')
  return {
    language: parsed.language === 'ar' ? 'ar' : 'en',
    interfaceMode,
    general: { ...DEFAULT_GENERAL, ...(parsed.general ?? {}) }
  }
}

export async function saveSettings(settings: StoredSettings): Promise<void> {
  await writeJson('settings.json', settings)
}

// ---------------------------------------------------------------------------
// Repository
// ---------------------------------------------------------------------------

function normalizeRepository(parsed: Partial<RepositoryConfig> | null): RepositoryConfig | null {
  if (!parsed || typeof parsed.location !== 'string' || !parsed.location) return null
  return {
    id: typeof parsed.id === 'string' && parsed.id ? parsed.id : DEFAULT_REPOSITORY_ID,
    name:
      typeof parsed.name === 'string' && parsed.name ? parsed.name : defaultRepositoryName(parsed),
    kind: parsed.kind ?? 'local',
    location: parsed.location,
    initialized: parsed.initialized === true,
    hasPassword: parsed.hasPassword === true
  }
}

/** Name a repository after its location when the user has not chosen one. */
function defaultRepositoryName(repository: Partial<RepositoryConfig>): string {
  const location = (repository.location ?? '').replace(/[/\\]+$/, '')
  const last = location.split(/[/\\]/).filter(Boolean).pop()
  return last || 'Repository'
}

/**
 * Every configured repository.
 *
 * Older installations only have a single `repository.json`; it is read as a one-element list
 * and rewritten in the new shape on the next save, so nothing has to be reconfigured by hand.
 */
export async function loadRepositories(): Promise<RepositoryConfig[]> {
  const list = await readJson<Partial<RepositoryConfig>[]>('repositories.json', [])
  if (Array.isArray(list) && list.length > 0) {
    const repositories = list
      .map(normalizeRepository)
      .filter((item): item is RepositoryConfig => item !== null)
    if (repositories.length > 0) return repositories
  }

  const legacy = normalizeRepository(
    await readJson<Partial<RepositoryConfig> | null>('repository.json', null)
  )
  return legacy ? [legacy] : []
}

export async function saveRepositories(repositories: RepositoryConfig[]): Promise<void> {
  await writeJson('repositories.json', repositories)
}

/** The repository the read-only pages are looking at. */
export async function loadActiveRepositoryId(): Promise<string | null> {
  const parsed = await readJson<{ id?: string } | null>('active-repository.json', null)
  return typeof parsed?.id === 'string' && parsed.id ? parsed.id : null
}

export async function saveActiveRepositoryId(id: string | null): Promise<void> {
  await writeJson('active-repository.json', { id })
}

export async function loadActiveRepository(): Promise<RepositoryConfig | null> {
  const repositories = await loadRepositories()
  if (repositories.length === 0) return null
  const id = await loadActiveRepositoryId()
  return repositories.find((item) => item.id === id) ?? repositories[0]
}

/** Kept for the mirror overlap check and the one-repository call sites. */
export async function loadRepository(): Promise<RepositoryConfig | null> {
  return loadActiveRepository()
}

export async function saveRepository(repository: RepositoryConfig | null): Promise<void> {
  if (!repository) return
  const repositories = await loadRepositories()
  const index = repositories.findIndex((item) => item.id === repository.id)
  if (index === -1) await saveRepositories([...repositories, repository])
  else {
    const next = [...repositories]
    next[index] = repository
    await saveRepositories(next)
  }
  await saveActiveRepositoryId(repository.id)
}

// ---------------------------------------------------------------------------
// Mirror repository
// ---------------------------------------------------------------------------

export async function loadMirror(): Promise<MirrorConfig | null> {
  const parsed = await readJson<MirrorConfig | null>('mirror.json', null)
  if (!parsed || typeof parsed.location !== 'string' || !parsed.location) return null
  return {
    location: parsed.location,
    initialized: parsed.initialized === true,
    hasPassword: parsed.hasPassword === true,
    lastCopyAt: typeof parsed.lastCopyAt === 'string' ? parsed.lastCopyAt : null
  }
}

export async function saveMirror(mirror: MirrorConfig | null): Promise<void> {
  await writeJson('mirror.json', mirror)
}

export async function readMirrorVault(): Promise<string | null> {
  const parsed = await readJson<{ password?: string } | null>('mirror-credentials.json', null)
  return typeof parsed?.password === 'string' ? parsed.password : null
}

export async function writeMirrorVault(encrypted: string | null): Promise<void> {
  await writeJson('mirror-credentials.json', { password: encrypted })
}

// ---------------------------------------------------------------------------
// Backup sets
// ---------------------------------------------------------------------------

export async function loadSets(): Promise<BackupSet[]> {
  const parsed = await readJson<BackupSet[]>('sets.json', [])
  if (!Array.isArray(parsed)) return []
  return parsed
    .filter((set) => set && typeof set.id === 'string' && Array.isArray(set.roots))
    .map((set) => ({
      ...set,
      repoId: typeof set.repoId === 'string' ? set.repoId : '',
      schedule: set.schedule ?? { ...DEFAULT_SCHEDULE }
    }))
}

export async function saveSets(sets: BackupSet[]): Promise<void> {
  await writeJson('sets.json', sets)
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

export async function loadHistory(): Promise<HistoryEntry[]> {
  const parsed = await readJson<HistoryEntry[]>('history.json', [])
  if (!Array.isArray(parsed)) return []
  return parsed
}

export async function appendHistory(entry: HistoryEntry, limit: number): Promise<HistoryEntry[]> {
  const history = await loadHistory()
  const next = [entry, ...history].slice(0, Math.max(1, limit))
  await writeJson('history.json', next)
  return next
}

export async function clearHistory(): Promise<void> {
  await writeJson('history.json', [])
}

// ---------------------------------------------------------------------------
// Repository maintenance
// ---------------------------------------------------------------------------

export interface StoredMaintenance {
  config: MaintenanceConfig
  lastRun: MaintenanceRun | null
  lastCheck: HealthReport | null
  lastDrill: RestoreDrillReport | null
}

type MaintenanceMap = Record<string, Partial<StoredMaintenance>>

let maintenanceQueue: Promise<void> = Promise.resolve()

function normalizeMaintenance(raw: Partial<StoredMaintenance> | undefined): StoredMaintenance {
  const storedConfig = raw?.config
  const config: MaintenanceConfig = {
    schedule: {
      ...DEFAULT_MAINTENANCE_CONFIG.schedule,
      ...(storedConfig?.schedule && typeof storedConfig.schedule === 'object'
        ? storedConfig.schedule
        : {})
    },
    check: storedConfig?.check !== false,
    drill: storedConfig?.drill !== false,
    retention: storedConfig?.retention === true,
    readDataSubset:
      typeof storedConfig?.readDataSubset === 'string' && storedConfig.readDataSubset
        ? storedConfig.readDataSubset
        : null
  }
  return {
    config,
    lastRun: raw?.lastRun ?? null,
    lastCheck: raw?.lastCheck ?? null,
    lastDrill: raw?.lastDrill ?? null
  }
}

async function readMaintenanceMap(): Promise<MaintenanceMap> {
  const value = await readJson<MaintenanceMap>('maintenance.json', {})
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

async function updateMaintenance(
  repositoryId: string,
  update: (current: StoredMaintenance) => StoredMaintenance
): Promise<StoredMaintenance> {
  const operation = maintenanceQueue.then(async () => {
    const map = await readMaintenanceMap()
    const next = update(normalizeMaintenance(map[repositoryId]))
    map[repositoryId] = next
    await writeJson('maintenance.json', map)
    return next
  })
  maintenanceQueue = operation.then(
    () => undefined,
    () => undefined
  )
  return operation
}

export async function loadMaintenance(repositoryId: string): Promise<StoredMaintenance> {
  const map = await readMaintenanceMap()
  return normalizeMaintenance(map[repositoryId])
}

export async function saveMaintenanceConfig(
  repositoryId: string,
  config: MaintenanceConfig
): Promise<StoredMaintenance> {
  return updateMaintenance(repositoryId, (current) => ({
    ...current,
    config: normalizeMaintenance({ config }).config
  }))
}

export async function saveMaintenanceCheck(
  repositoryId: string,
  report: HealthReport
): Promise<StoredMaintenance> {
  return updateMaintenance(repositoryId, (current) => ({ ...current, lastCheck: report }))
}

export async function saveMaintenanceDrill(
  repositoryId: string,
  report: RestoreDrillReport
): Promise<StoredMaintenance> {
  return updateMaintenance(repositoryId, (current) => ({ ...current, lastDrill: report }))
}

export async function saveMaintenanceRun(
  repositoryId: string,
  run: MaintenanceRun
): Promise<StoredMaintenance> {
  return updateMaintenance(repositoryId, (current) => ({ ...current, lastRun: run }))
}

export async function removeMaintenance(repositoryId: string): Promise<void> {
  const operation = maintenanceQueue.then(async () => {
    const map = await readMaintenanceMap()
    if (!(repositoryId in map)) return
    delete map[repositoryId]
    await writeJson('maintenance.json', map)
  })
  maintenanceQueue = operation.then(
    () => undefined,
    () => undefined
  )
  await operation
}
