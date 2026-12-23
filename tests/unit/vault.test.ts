import { describe, expect, it } from 'vitest'
import { encodeObject } from '@/lib/crypto'
import { MemoryVaultStore } from '@/lib/store'
import {
  changeVaultPassword,
  cleanupUnusedObjects,
  createSnapshot,
  createVault,
  deleteSnapshot,
  loadManifest,
  openVault,
  refreshVaultSession,
  renameVault,
  verifyVault
} from '@/lib/vault'
import {
  backupPlan,
  bytesFile,
  randomBytes,
  TEST_KDF_ITERATIONS,
  TEST_PASSWORD,
  textFile
} from './helpers'

const NOW = () => Date.parse('2026-06-01T12:00:00.000Z')

async function newVault() {
  const store = new MemoryVaultStore()
  const session = await createVault(store, {
    name: 'Test Vault',
    password: TEST_PASSWORD,
    kdfIterations: TEST_KDF_ITERATIONS,
    now: '2026-01-01T00:00:00.000Z'
  })
  return { store, session }
}

function samplePlan() {
  const alpha = new TextEncoder().encode('alpha'.repeat(10_000))
  const binary = randomBytes(500_000, 3)
  return {
    alpha,
    binary,
    plan: backupPlan(
      ['Photos'],
      [
        textFile('Photos/a.txt', 'alpha'.repeat(10_000)),
        bytesFile('Photos/b.bin', binary),
        textFile('Photos/copy.txt', 'alpha'.repeat(10_000)),
        textFile('Photos/empty.txt', '')
      ],
      ['Photos', 'Photos/empty-dir']
    )
  }
}

describe('vault lifecycle', () => {
  it('creates, locks, and unlocks a vault', async () => {
    const store = new MemoryVaultStore()
    const session = await createVault(store, {
      name: '  My vault  ',
      password: TEST_PASSWORD,
      kdfIterations: TEST_KDF_ITERATIONS,
      now: '2026-01-01T00:00:00.000Z'
    })
    expect(session.index.name).toBe('My vault')
    expect(session.index.snapshots).toEqual([])
    expect(await store.readRoot()).toContain('"format": "savr-vault"')

    await expect(openVault(store, 'wrong password')).rejects.toMatchObject({
      code: 'wrong_password'
    })
    const opened = await openVault(store, TEST_PASSWORD)
    expect(opened.root).toEqual(session.root)
    expect(opened.index).toEqual(session.index)
  })

  it('refuses to overwrite an existing vault or a folder with unrelated data', async () => {
    const { store } = await newVault()
    await expect(
      createVault(store, {
        name: 'Another',
        password: TEST_PASSWORD,
        kdfIterations: TEST_KDF_ITERATIONS
      })
    ).rejects.toMatchObject({ code: 'vault_exists' })

    const nonEmpty = new MemoryVaultStore()
    await nonEmpty.writeObject('a'.repeat(64), randomBytes(32))
    await expect(
      createVault(nonEmpty, {
        name: 'Another',
        password: TEST_PASSWORD,
        kdfIterations: TEST_KDF_ITERATIONS
      })
    ).rejects.toMatchObject({ code: 'folder_not_empty' })
  })

  it('rejects a tampered root file', async () => {
    const { store } = await newVault()
    const root = JSON.parse((await store.readRoot())!) as Record<string, unknown>
    root.updatedAt = '2030-01-01T00:00:00.000Z'
    await store.writeRoot(JSON.stringify(root))
    await expect(openVault(store, TEST_PASSWORD)).rejects.toMatchObject({
      code: 'authentication_failed'
    })
  })

  it('renames the vault and changes the password without re-encrypting data', async () => {
    const { store, session } = await newVault()
    const renamed = await renameVault(session, 'Renamed vault')
    expect(renamed.index.name).toBe('Renamed vault')

    const oldRootId = renamed.root.indexId
    const nextPassword = 'an even better passphrase'
    const updated = await changeVaultPassword(renamed, nextPassword)
    expect(updated.root.indexId).toBe(oldRootId)
    expect(updated.root.wrappedKey.ciphertext).not.toBe(session.root.wrappedKey.ciphertext)
    await expect(openVault(store, TEST_PASSWORD)).rejects.toMatchObject({
      code: 'wrong_password'
    })
    const reopened = await openVault(store, nextPassword)
    expect(reopened.index.name).toBe('Renamed vault')
  })
})

describe('snapshots', () => {
  it('stores a snapshot, deduplicates within it, and preserves empty directories', async () => {
    const { session } = await newVault()
    const { plan, alpha, binary } = samplePlan()
    const result = await createSnapshot(session, plan, { label: 'First snapshot', now: NOW })
    const snapshot = result.snapshot

    expect(result.session.index.snapshots).toHaveLength(1)
    expect(snapshot.label).toBe('First snapshot')
    expect(snapshot.fileCount).toBe(4)
    expect(snapshot.directoryCount).toBe(2)
    expect(snapshot.logicalBytes).toBe(alpha.length + binary.length + alpha.length)
    expect(snapshot.newBytes).toBe(alpha.length + binary.length)
    expect(snapshot.dedupedBytes).toBe(alpha.length)
    expect(snapshot.newChunkCount).toBeGreaterThan(0)
    expect(snapshot.chunkCount).toBeGreaterThan(0)
    expect(snapshot.storedBytes).toBeGreaterThan(0)
    expect(snapshot.verifiedAt).toBeNull()

    const manifest = await loadManifest(result.session, snapshot.manifestId)
    expect(manifest.directories).toContain('Photos/empty-dir')
    expect(manifest.files.map((file) => file.path)).toEqual([
      'Photos/a.txt',
      'Photos/b.bin',
      'Photos/copy.txt',
      'Photos/empty.txt'
    ])
    expect(manifest.files[0]!.chunks).toHaveLength(1)
    expect(manifest.files[2]!.chunks[0]!.id).toBe(manifest.files[0]!.chunks[0]!.id)
    expect(manifest.files[3]!.chunks).toEqual([])
  })

  it('reuses all content on an identical second snapshot', async () => {
    const { session } = await newVault()
    const { plan } = samplePlan()
    const first = await createSnapshot(session, plan, { label: 'First', now: NOW })
    const second = await createSnapshot(first.session, plan, { label: 'Second', now: NOW })
    const snapshot = second.snapshot

    expect(snapshot.newBytes).toBe(0)
    expect(snapshot.newChunkCount).toBe(0)
    expect(snapshot.dedupedBytes).toBe(snapshot.logicalBytes)
    expect(snapshot.storedBytes).toBe(0)
    expect(snapshot.manifestId).toBe(first.snapshot.manifestId)
    expect(second.session.index.snapshots).toHaveLength(2)
  })

  it('refreshes an older session before appending a snapshot', async () => {
    const { store, session } = await newVault()
    const secondTab = await openVault(store, TEST_PASSWORD)
    const pageA = await createSnapshot(session, backupPlan(['A'], [textFile('A/a.txt', 'a')]), {
      label: 'From tab A',
      now: NOW
    })
    const pageB = await createSnapshot(secondTab, backupPlan(['B'], [textFile('B/b.txt', 'b')]), {
      label: 'From tab B',
      now: NOW
    })

    expect(pageB.session.index.snapshots.map((snapshot) => snapshot.label)).toEqual([
      'From tab A',
      'From tab B'
    ])
    expect(pageA.session.index.snapshots).toHaveLength(1)
    const latest = await refreshVaultSession(session)
    expect(latest.index.snapshots).toHaveLength(2)
  })

  it('rejects unsafe paths, duplicate files, and changed files', async () => {
    const { session } = await newVault()
    await expect(
      createSnapshot(session, backupPlan(['Photos'], [textFile('../escape.txt', 'x')]), {
        label: 'Unsafe'
      })
    ).rejects.toMatchObject({ code: 'path_unsafe' })

    await expect(
      createSnapshot(
        session,
        backupPlan(['Photos'], [textFile('Photos/a.txt', 'a'), textFile('Photos/a.txt', 'b')]),
        { label: 'Duplicate' }
      )
    ).rejects.toMatchObject({ code: 'invalid_manifest' })

    await expect(
      createSnapshot(
        session,
        backupPlan(
          ['Photos'],
          [textFile('Photos/a.txt', 'a', { checkUnchanged: async () => false })]
        ),
        { label: 'Changed' }
      )
    ).rejects.toMatchObject({ code: 'file_changed' })
    expect(session.index.snapshots).toEqual([])
  })

  it('can be cancelled', async () => {
    const { session } = await newVault()
    const controller = new AbortController()
    controller.abort()
    await expect(
      createSnapshot(
        session,
        backupPlan(['Photos'], [textFile('Photos/a.txt', 'alpha'.repeat(1000))]),
        { label: 'Cancelled', signal: controller.signal, now: NOW }
      )
    ).rejects.toMatchObject({ code: 'aborted' })
  })
})

describe('verification, deletion, and cleanup', () => {
  it('verifies an empty vault and reports the result', async () => {
    const { session } = await newVault()
    const outcome = await verifyVault(session, { kind: 'vault' })
    expect(outcome.result).toMatchObject({
      ok: true,
      errorCount: 0,
      snapshotsChecked: 0
    })
    expect(outcome.session.index.lastVerification).toEqual(outcome.result)
  })

  it('verifies snapshots, marks them verified, and later detects corruption', async () => {
    const { store, session } = await newVault()
    const { plan } = samplePlan()
    const stored = await createSnapshot(session, plan, { label: 'Verify me', now: NOW })
    const snapshot = stored.snapshot
    const verify = await verifyVault(stored.session, {
      kind: 'snapshot',
      snapshotId: snapshot.id
    })

    expect(verify.result.ok).toBe(true)
    expect(verify.session.index.snapshots[0]!.verifiedAt).not.toBeNull()

    const manifest = await loadManifest(verify.session, snapshot.manifestId)
    const chunkId = manifest.files[1]!.chunks[0]!.id
    const original = (await store.readObject(chunkId))!
    const corrupted = original.slice()
    corrupted[corrupted.length - 5]! ^= 0x01
    await store.writeObject(chunkId, corrupted)

    const failed = await verifyVault(verify.session, {
      kind: 'snapshot',
      snapshotId: snapshot.id
    })
    expect(failed.result.ok).toBe(false)
    expect(failed.result.errorCount).toBeGreaterThan(0)
    expect(failed.session.index.snapshots[0]!.verifiedAt).toBeNull()

    const whole = await verifyVault(failed.session, { kind: 'vault' })
    expect(whole.result.ok).toBe(false)
    expect(whole.session.index.lastVerification?.ok).toBe(false)
  })

  it('detects missing chunks and corrupt unreferenced objects', async () => {
    const { store, session } = await newVault()
    const stored = await createSnapshot(
      session,
      backupPlan(['Photos'], [textFile('Photos/a.txt', 'alpha'.repeat(10000))]),
      { label: 'Missing chunk', now: NOW }
    )
    const manifest = await loadManifest(stored.session, stored.snapshot.manifestId)
    const chunkId = manifest.files[0]!.chunks[0]!.id
    await store.deleteObject(chunkId)

    const missing = await verifyVault(stored.session, { kind: 'vault' })
    expect(missing.result.ok).toBe(false)
    expect(missing.result.errors.some((error) => error.includes('missing'))).toBe(true)

    const { store: orphanStore, session: orphanSession } = await newVault()
    const orphanData = randomBytes(1024, 55)
    const orphan = await encodeObject(orphanData, orphanSession.keys)
    await orphanStore.writeObject(orphan.id, orphan.bytes)
    const orphanBytes = orphan.bytes.slice()
    orphanBytes[orphanBytes.length - 2]! ^= 0x80
    await orphanStore.writeObject(orphan.id, orphanBytes)

    const whole = await verifyVault(orphanSession, { kind: 'vault' })
    expect(whole.result.ok).toBe(false)
    expect(whole.result.errorCount).toBeGreaterThanOrEqual(1)
  })

  it('deletes snapshots and safely removes unreferenced objects', async () => {
    const { store, session } = await newVault()
    const { plan } = samplePlan()
    const first = await createSnapshot(session, plan, { label: 'Keep', now: NOW })
    const secondPlan = backupPlan(['Notes'], [textFile('Notes/n.txt', 'notes only')])
    const second = await createSnapshot(first.session, secondPlan, {
      label: 'Delete me',
      now: NOW
    })
    const removed = await deleteSnapshot(second.session, second.snapshot.id)
    expect(removed.index.snapshots.map((snapshot) => snapshot.id)).toEqual([first.snapshot.id])
    const before = (await store.listObjects()).length
    const cleaned = await cleanupUnusedObjects(removed)

    expect(cleaned.result.removedObjects).toBeGreaterThan(0)
    expect(cleaned.result.removedBytes).toBeGreaterThan(0)
    expect((await store.listObjects()).length).toBe(cleaned.result.keptObjects)
    expect(cleaned.result.keptObjects).toBeLessThan(before)

    const checked = await verifyVault(cleaned.session, { kind: 'vault' })
    expect(checked.result.ok).toBe(true)
    const manifest = await loadManifest(cleaned.session, first.snapshot.manifestId)
    expect(manifest.files).toHaveLength(4)
  })

  it('clears the vault verification summary when a snapshot becomes corrupt', async () => {
    const { store, session } = await newVault()
    const { plan } = samplePlan()
    const stored = await createSnapshot(session, plan, { label: 'Drift', now: NOW })
    const whole = await verifyVault(stored.session, { kind: 'vault' })
    expect(whole.result.ok).toBe(true)
    expect(whole.session.index.lastVerification?.ok).toBe(true)

    const manifest = await loadManifest(whole.session, stored.snapshot.manifestId)
    const chunkId = manifest.files.find((file) => file.path === 'Photos/b.bin')!.chunks[0]!.id
    const bytes = (await store.readObject(chunkId))!
    bytes[bytes.length - 1]! ^= 0xff
    await store.writeObject(chunkId, bytes)

    const failed = await verifyVault(whole.session, {
      kind: 'snapshot',
      snapshotId: stored.snapshot.id
    })
    expect(failed.result.ok).toBe(false)
    expect(failed.session.index.lastVerification).toBeNull()
  })

  it('restores earlier verified data after cleanup', async () => {
    const { session } = await newVault()
    const { plan } = samplePlan()
    const stored = await createSnapshot(session, plan, { label: 'Keep', now: NOW })
    const verified = await verifyVault(stored.session, { kind: 'vault' })
    const cleaned = await cleanupUnusedObjects(verified.session)
    const again = await verifyVault(cleaned.session, { kind: 'vault' })
    expect(again.result.ok).toBe(true)
  })
})
