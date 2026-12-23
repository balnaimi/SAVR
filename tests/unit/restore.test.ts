import { unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { concatBytes, utf8Decode } from '@/lib/encoding'
import { SavrError } from '@/lib/errors'
import {
  buildRestoreSelection,
  createZipFromSelection,
  readManifestFile,
  restoreToDirectory
} from '@/lib/restore'
import { MemoryVaultStore } from '@/lib/store'
import { MAX_ZIP_BYTES, type Bytes, type RestoreDestination, type WritableFile } from '@/lib/types'
import {
  backupPlan,
  bytesFile,
  createSnapshot,
  createVault,
  loadManifest,
  randomBytes,
  TEST_KDF_ITERATIONS,
  TEST_PASSWORD,
  textFile
} from './vaultTestHelpers'

class MemoryDestination implements RestoreDestination {
  readonly directories = new Set<string>()
  readonly files = new Map<string, Bytes>()
  readonly abortedPaths: string[] = []

  async ensureDirectory(path: string): Promise<void> {
    this.directories.add(path)
  }

  async fileExists(path: string): Promise<boolean> {
    return this.files.has(path)
  }

  async createFile(path: string): Promise<WritableFile> {
    const parts: Bytes[] = []
    return {
      write: async (bytes) => {
        parts.push(bytes.slice())
      },
      close: async () => {
        this.files.set(path, concatBytes(parts))
      },
      abort: async () => {
        this.abortedPaths.push(path)
      }
    }
  }
}

async function fixture() {
  const store = new MemoryVaultStore()
  const session = await createVault(store, {
    name: 'Restore test',
    password: TEST_PASSWORD,
    kdfIterations: TEST_KDF_ITERATIONS,
    now: '2026-01-01T00:00:00.000Z'
  })
  const binary = randomBytes(150_000, 11)
  const plan = backupPlan(
    ['Photos', 'Notes'],
    [
      textFile('Photos/a.txt', 'alpha'.repeat(1000)),
      bytesFile('Photos/b.bin', binary),
      textFile('Photos/empty.txt', ''),
      textFile('Notes/note.md', '# Note')
    ],
    ['Photos', 'Photos/empty folder', 'Notes']
  )
  const stored = await createSnapshot(session, plan, { label: 'Fixture', now: () => Date.now() })
  const manifest = await loadManifest(stored.session, stored.snapshot.manifestId)
  return { store, session: stored.session, snapshot: stored.snapshot, manifest, binary }
}

describe('restore selection', () => {
  it('selects whole snapshots, folders, and individual files', async () => {
    const { manifest } = await fixture()
    const all = buildRestoreSelection(manifest, 'all')
    expect(all.files).toHaveLength(4)
    expect(all.directories).toContain('Photos/empty folder')

    const photos = buildRestoreSelection(manifest, ['Photos'])
    expect(photos.files.map((file) => file.path)).toEqual([
      'Photos/a.txt',
      'Photos/b.bin',
      'Photos/empty.txt'
    ])
    expect(photos.directories).toEqual(['Photos', 'Photos/empty folder'])
    expect(photos.totalBytes).toBe(photos.files.reduce((sum, file) => sum + file.size, 0))

    const single = buildRestoreSelection(manifest, ['Notes/note.md'])
    expect(single.files.map((file) => file.path)).toEqual(['Notes/note.md'])
    expect(single.directories).toEqual([])

    const emptyFolder = buildRestoreSelection(manifest, ['Photos'])
    expect(emptyFolder.directories).toContain('Photos/empty folder')
  })
})

describe('restore and download', () => {
  it('restores files and empty directories', async () => {
    const { session, manifest, binary } = await fixture()
    const destination = new MemoryDestination()
    const selection = buildRestoreSelection(manifest, 'all')
    const result = await restoreToDirectory(session, selection, destination)

    expect(result.filesRestored).toBe(4)
    expect(result.filesSkipped).toBe(0)
    expect(result.bytesRestored).toBe(selection.totalBytes)
    expect(destination.directories.has('Photos')).toBe(true)
    expect(destination.directories.has('Photos/empty folder')).toBe(true)
    expect(utf8Decode(destination.files.get('Photos/a.txt')!)).toBe('alpha'.repeat(1000))
    expect(destination.files.get('Photos/b.bin')).toEqual(binary)
    expect(destination.files.get('Photos/empty.txt')).toEqual(new Uint8Array(0))
    expect(utf8Decode(destination.files.get('Notes/note.md')!)).toBe('# Note')
  })

  it('can skip or overwrite an existing file', async () => {
    const { session, manifest } = await fixture()
    const selection = buildRestoreSelection(manifest, ['Photos/a.txt'])
    const skipped = new MemoryDestination()
    skipped.files.set('Photos/a.txt', new TextEncoder().encode('keep me'))
    const skipResult = await restoreToDirectory(session, selection, skipped, {
      skipExisting: true
    })
    expect(skipResult.filesSkipped).toBe(1)
    expect(skipResult.filesRestored).toBe(0)
    expect(utf8Decode(skipped.files.get('Photos/a.txt')!)).toBe('keep me')

    const overwritten = new MemoryDestination()
    overwritten.files.set('Photos/a.txt', new TextEncoder().encode('keep me'))
    await restoreToDirectory(session, selection, overwritten, { skipExisting: false })
    expect(utf8Decode(overwritten.files.get('Photos/a.txt')!)).toBe('alpha'.repeat(1000))
  })

  it('aborts the active file when a chunk is corrupt', async () => {
    const { store, session, manifest } = await fixture()
    const target = manifest.files.find((entry) => entry.path === 'Photos/a.txt')!
    const chunkId = target.chunks[0]!.id
    const bytes = (await store.readObject(chunkId))!
    bytes[bytes.length - 1]! ^= 0xff
    await store.writeObject(chunkId, bytes)

    const destination = new MemoryDestination()
    await expect(
      restoreToDirectory(session, buildRestoreSelection(manifest, ['Photos/a.txt']), destination)
    ).rejects.toMatchObject({ code: 'corrupt_object' })
    expect(destination.abortedPaths).toEqual(['Photos/a.txt'])
    expect(destination.files.has('Photos/a.txt')).toBe(false)
  })

  it('reads a single file from the vault', async () => {
    const { session, manifest, binary } = await fixture()
    const file = manifest.files.find((entry) => entry.path === 'Photos/b.bin')!
    expect(await readManifestFile(session, file)).toEqual(binary)
  })

  it('builds a ZIP archive for browser downloads', async () => {
    const { session, manifest, binary } = await fixture()
    const selection = buildRestoreSelection(manifest, ['Photos'])
    const zip = await createZipFromSelection(session, selection, { label: 'Photos' })
    expect(zip.filename).toMatch(/^savr-Photos-\d{4}-\d{2}-\d{2}\.zip$/)
    expect(zip.fileCount).toBe(3)
    expect(zip.totalBytes).toBe(selection.totalBytes)

    const entries = unzipSync(zip.bytes)
    expect(utf8Decode(entries['Photos/a.txt']!)).toBe('alpha'.repeat(1000))
    expect(entries['Photos/b.bin']).toEqual(binary)
    expect(entries['Photos/empty.txt']).toEqual(new Uint8Array(0))
    expect(Object.keys(entries)).toContain('Photos/empty folder/')
  })

  it('rejects a ZIP selection that is too large to build in memory', async () => {
    const { session, manifest } = await fixture()
    const selection = buildRestoreSelection(manifest, ['Photos/a.txt'])
    selection.totalBytes = MAX_ZIP_BYTES + 1
    selection.files = [{ ...selection.files[0]!, size: MAX_ZIP_BYTES + 1 }]
    await expect(createZipFromSelection(session, selection)).rejects.toBeInstanceOf(SavrError)
    await expect(createZipFromSelection(session, selection)).rejects.toMatchObject({
      code: 'zip_too_large'
    })
  })
})
