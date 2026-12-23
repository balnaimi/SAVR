import { describe, expect, it } from 'vitest'
import {
  computeObjectId,
  createVaultKeySetup,
  decodeObject,
  encodeObject,
  parseVaultRoot,
  rewrapVaultRoot,
  sealVaultRoot,
  unlockVaultKeys,
  verifyRootMac
} from '@/lib/crypto'
import { SavrError } from '@/lib/errors'
import { randomBytes, TEST_KDF_ITERATIONS, TEST_PASSWORD } from './helpers'

const INDEX_ID = 'a'.repeat(64)

describe('vault cryptography', () => {
  it('creates an authenticated root and unlocks it with the right password', async () => {
    const setup = await createVaultKeySetup(TEST_PASSWORD, {
      kdfIterations: TEST_KDF_ITERATIONS
    })
    const root = await sealVaultRoot(setup, INDEX_ID, '2026-01-02T03:04:05.000Z')
    const parsed = parseVaultRoot(JSON.stringify(root))

    expect(parsed).toEqual(root)
    expect(await verifyRootMac(parsed, setup.keys.authKey)).toBe(true)

    const keys = await unlockVaultKeys(parsed, TEST_PASSWORD)
    expect(keys.masterRaw).toEqual(setup.keys.masterRaw)
  })

  it('rejects a wrong password and tampered root metadata', async () => {
    const setup = await createVaultKeySetup(TEST_PASSWORD, {
      kdfIterations: TEST_KDF_ITERATIONS
    })
    const root = await sealVaultRoot(setup, INDEX_ID)

    await expect(unlockVaultKeys(root, 'not the right password')).rejects.toMatchObject({
      code: 'wrong_password'
    })

    const tampered = { ...root, indexId: 'b'.repeat(64) }
    await expect(unlockVaultKeys(tampered, TEST_PASSWORD)).rejects.toBeInstanceOf(SavrError)
    await expect(unlockVaultKeys(tampered, TEST_PASSWORD)).rejects.toMatchObject({
      code: 'authentication_failed'
    })
  })

  it('rejects a short password and invalid KDF ranges', async () => {
    await expect(
      createVaultKeySetup('short', { kdfIterations: TEST_KDF_ITERATIONS })
    ).rejects.toMatchObject({ code: 'weak_password' })
    await expect(createVaultKeySetup(TEST_PASSWORD, { kdfIterations: 100 })).rejects.toMatchObject({
      code: 'invalid_root'
    })
    await expect(
      createVaultKeySetup(TEST_PASSWORD, { kdfIterations: 99_000_000 })
    ).rejects.toMatchObject({ code: 'invalid_root' })
  })

  it('changes the password by re-wrapping the same master key', async () => {
    const setup = await createVaultKeySetup(TEST_PASSWORD, {
      kdfIterations: TEST_KDF_ITERATIONS
    })
    const root = await sealVaultRoot(setup, INDEX_ID)
    const nextPassword = 'a new, longer passphrase'
    const rewrapped = await rewrapVaultRoot(root, setup.keys, nextPassword, {
      kdfIterations: TEST_KDF_ITERATIONS
    })
    const nextKeys = await unlockVaultKeys(rewrapped, nextPassword)

    expect(nextKeys.masterRaw).toEqual(setup.keys.masterRaw)
    await expect(unlockVaultKeys(rewrapped, TEST_PASSWORD)).rejects.toMatchObject({
      code: 'wrong_password'
    })
    expect(rewrapped.wrappedKey.ciphertext).not.toBe(root.wrappedKey.ciphertext)
  })

  it('identifies, encrypts, compresses, and authenticates objects', async () => {
    const setup = await createVaultKeySetup(TEST_PASSWORD, {
      kdfIterations: TEST_KDF_ITERATIONS
    })
    const data = randomBytes(200_000, 42)
    const encoded = await encodeObject(data, setup.keys)
    const again = await encodeObject(data, setup.keys)

    expect(encoded.id).toBe(await computeObjectId(data, setup.keys))
    expect(encoded.id).toMatch(/^[0-9a-f]{64}$/)
    expect(again.id).toBe(encoded.id)
    expect(again.bytes).not.toEqual(encoded.bytes)
    expect(encoded.rawSize).toBe(data.length)
    expect(encoded.storedSize).toBe(encoded.bytes.length)
    expect(await decodeObject(encoded.id, encoded.bytes, setup.keys)).toEqual(data)

    const repeated = new Uint8Array(200_000).fill(7)
    const compressed = await encodeObject(repeated, setup.keys)
    expect(compressed.compression).toBe('gzip')
    expect(compressed.storedSize).toBeLessThan(compressed.rawSize)
    expect(await decodeObject(compressed.id, compressed.bytes, setup.keys)).toEqual(repeated)
  })

  it('rejects corrupted objects and mismatched identifiers', async () => {
    const setup = await createVaultKeySetup(TEST_PASSWORD, {
      kdfIterations: TEST_KDF_ITERATIONS
    })
    const data = randomBytes(4096)
    const encoded = await encodeObject(data, setup.keys)
    const corrupted = encoded.bytes.slice()
    corrupted[encoded.bytes.length - 4]! ^= 0xff

    await expect(decodeObject(encoded.id, corrupted, setup.keys)).rejects.toMatchObject({
      code: 'corrupt_object'
    })
    await expect(decodeObject('f'.repeat(64), encoded.bytes, setup.keys)).rejects.toBeInstanceOf(
      SavrError
    )
  })

  it('rejects malformed vault metadata', () => {
    expect(() => parseVaultRoot('not json')).toThrowError(SavrError)
    expect(() => parseVaultRoot({ format: 'other' })).toThrowError(SavrError)
    expect(() =>
      parseVaultRoot({
        format: 'savr-vault',
        version: 99
      })
    ).toThrowError(SavrError)
  })
})
