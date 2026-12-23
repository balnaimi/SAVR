import { promises as fs } from 'fs'
import { homedir } from 'os'
import { join } from 'path'
import type { ImportCandidate } from '../../shared/types'

/**
 * Read backup configurations from the two established Linux backup GUIs so a new user does
 * not have to retype the folders they already chose.
 *
 * Both tools target Borg repositories, which restic cannot read, so the imported entries are
 * offered as *selection* templates: the folders are reusable, the repository is not.
 */
export async function readImportCandidates(): Promise<ImportCandidate[]> {
  const [pika, vorta] = await Promise.all([readPika(), readVorta()])
  return [...pika, ...vorta]
}

function configRoot(): string {
  return process.env.XDG_CONFIG_HOME || join(homedir(), '.config')
}

/** Pika Backup stores its configuration in a single JSON file. */
async function readPika(): Promise<ImportCandidate[]> {
  const candidates = [
    join(configRoot(), 'pika-backup', 'config.json'),
    join(homedir(), '.var', 'app', 'org.gnome.World.PikaBackup', 'config', 'config.json')
  ]

  for (const path of candidates) {
    try {
      const parsed = JSON.parse(await fs.readFile(path, 'utf8')) as {
        backups?: Record<string, { repo?: { location?: unknown }; include?: unknown[] }>
      }
      const backups = parsed.backups ?? {}
      const out: ImportCandidate[] = []
      for (const [id, entry] of Object.entries(backups)) {
        const paths = toPaths(entry.include)
        if (paths.length === 0) continue
        out.push({
          source: 'pika',
          name: id,
          repository: typeof entry.repo?.location === 'string' ? entry.repo.location : '',
          paths,
          borg: true
        })
      }
      if (out.length > 0) return out
    } catch {
      // Try the next known location.
    }
  }
  return []
}

/** Vorta keeps one JSON file per configured repository. */
async function readVorta(): Promise<ImportCandidate[]> {
  const directory = join(configRoot(), 'vorta')
  let files: string[]
  try {
    files = await fs.readdir(directory)
  } catch {
    return []
  }

  const out: ImportCandidate[] = []
  for (const file of files) {
    if (!file.endsWith('.json') || file === 'settings.json') continue
    try {
      const parsed = JSON.parse(await fs.readFile(join(directory, file), 'utf8')) as {
        repo?: string
        name?: string
        source_dirs?: unknown[]
      }
      const paths = toPaths(parsed.source_dirs)
      if (paths.length === 0) continue
      out.push({
        source: 'vorta',
        name: parsed.name || file.replace(/\.json$/, ''),
        repository: typeof parsed.repo === 'string' ? parsed.repo : '',
        paths,
        borg: true
      })
    } catch {
      // Skip an unreadable profile rather than failing the whole import.
    }
  }
  return out
}

function toPaths(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) {
    if (typeof item === 'string' && item.trim()) out.push(item.trim())
    // Pika stores entries as either a plain string or a one-element list.
    else if (Array.isArray(item) && typeof item[0] === 'string' && item[0].trim()) {
      out.push(item[0].trim())
    }
  }
  return [...new Set(out)]
}
