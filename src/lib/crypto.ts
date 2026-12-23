import {
  concatBytes,
  fromBase64,
  isHexId,
  isProbablyBase64,
  readUint32,
  toBase64,
  toHex,
  utf8Encode,
  writeUint32
} from './encoding'
import { SavrError } from './errors'
import {
  DEFAULT_KDF_ITERATIONS,
  MAX_KDF_ITERATIONS,
  MAX_OBJECT_RAW_BYTES,
  MIN_KDF_ITERATIONS,
  MIN_PASSWORD_LENGTH,
  VAULT_FORMAT,
  VAULT_VERSION,
  type KdfParams,
  type Bytes,
  type VaultRoot,
  type WrappedKey
} from './types'

export interface VaultKeys {
  encryptionKey: CryptoKey
  idKey: CryptoKey
  authKey: CryptoKey
  masterRaw: Bytes
}

export interface VaultKeySetup {
  vaultId: string
  createdAt: string
  kdf: KdfParams
  wrappedKey: WrappedKey
  keys: VaultKeys
}

const OBJECT_MAGIC = utf8Encode('SAV1')
const OBJECT_HEADER_BYTES = 24
const OBJECT_NONCE_BYTES = 12
const OBJECT_TAG_BYTES = 16
const GZIP_FLAG = 1

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

export function validateKdf(kdf: unknown): KdfParams {
  if (!isRecord(kdf)) throw new SavrError('invalid_root', 'The vault KDF metadata is invalid.')
  if (kdf.algorithm !== 'PBKDF2-SHA256') {
    throw new SavrError('unsupported_kdf', 'This vault uses an unsupported KDF.')
  }
  if (
    typeof kdf.iterations !== 'number' ||
    !Number.isInteger(kdf.iterations) ||
    kdf.iterations < MIN_KDF_ITERATIONS ||
    kdf.iterations > MAX_KDF_ITERATIONS
  ) {
    throw new SavrError('invalid_root', 'The vault KDF parameters are outside the accepted range.')
  }
  if (typeof kdf.salt !== 'string' || !isProbablyBase64(kdf.salt)) {
    throw new SavrError('invalid_root', 'The vault salt is invalid.')
  }
  const salt = fromBase64(kdf.salt)
  if (salt.length !== 32) throw new SavrError('invalid_root', 'The vault salt has an invalid size.')
  return { algorithm: kdf.algorithm, iterations: kdf.iterations, salt: kdf.salt }
}

function validateWrappedKey(wrappedKey: unknown): WrappedKey {
  if (!isRecord(wrappedKey) || wrappedKey.algorithm !== 'AES-GCM') {
    throw new SavrError('invalid_root', 'The wrapped vault key is invalid.')
  }
  if (
    typeof wrappedKey.iv !== 'string' ||
    !isProbablyBase64(wrappedKey.iv) ||
    typeof wrappedKey.ciphertext !== 'string' ||
    !isProbablyBase64(wrappedKey.ciphertext)
  ) {
    throw new SavrError('invalid_root', 'The wrapped vault key is invalid.')
  }
  const iv = fromBase64(wrappedKey.iv)
  const ciphertext = fromBase64(wrappedKey.ciphertext)
  if (iv.length !== OBJECT_NONCE_BYTES || ciphertext.length !== 32 + OBJECT_TAG_BYTES) {
    throw new SavrError('invalid_root', 'The wrapped vault key has an invalid size.')
  }
  return { algorithm: wrappedKey.algorithm, iv: wrappedKey.iv, ciphertext: wrappedKey.ciphertext }
}

export function parseVaultRoot(value: string | unknown): VaultRoot {
  let candidate: unknown = value
  if (typeof value === 'string') {
    try {
      candidate = JSON.parse(value) as unknown
    } catch {
      throw new SavrError('invalid_root', 'The vault metadata is not valid JSON.')
    }
  }
  if (!isRecord(candidate)) throw new SavrError('invalid_root', 'The vault metadata is missing.')
  if (candidate.format !== VAULT_FORMAT) {
    throw new SavrError('not_a_vault', 'This file is not a SAVR vault metadata file.')
  }
  if (candidate.version !== VAULT_VERSION) {
    throw new SavrError(
      'unsupported_vault_version',
      'This vault was created by a newer version of SAVR.'
    )
  }
  if (
    !isNonEmptyString(candidate.id) ||
    !isIsoDate(candidate.createdAt) ||
    !isIsoDate(candidate.updatedAt) ||
    !isNonEmptyString(candidate.indexId) ||
    !isHexId(candidate.indexId) ||
    typeof candidate.mac !== 'string' ||
    !isProbablyBase64(candidate.mac)
  ) {
    throw new SavrError('invalid_root', 'The vault metadata is incomplete.')
  }
  const mac = fromBase64(candidate.mac)
  if (mac.length !== 32) throw new SavrError('invalid_root', 'The vault MAC has an invalid size.')

  return {
    format: VAULT_FORMAT,
    version: VAULT_VERSION,
    id: candidate.id,
    createdAt: candidate.createdAt,
    updatedAt: candidate.updatedAt,
    kdf: validateKdf(candidate.kdf),
    wrappedKey: validateWrappedKey(candidate.wrappedKey),
    indexId: candidate.indexId,
    mac: candidate.mac
  }
}

function rootMacPayload(root: Omit<VaultRoot, 'mac'>): string {
  return JSON.stringify({
    format: root.format,
    version: root.version,
    id: root.id,
    createdAt: root.createdAt,
    updatedAt: root.updatedAt,
    kdf: {
      algorithm: root.kdf.algorithm,
      iterations: root.kdf.iterations,
      salt: root.kdf.salt
    },
    wrappedKey: {
      algorithm: root.wrappedKey.algorithm,
      iv: root.wrappedKey.iv,
      ciphertext: root.wrappedKey.ciphertext
    },
    indexId: root.indexId
  })
}

async function deriveVaultKeys(masterRaw: Bytes, vaultId: string): Promise<VaultKeys> {
  const baseKey = await crypto.subtle.importKey('raw', masterRaw, 'HKDF', false, ['deriveKey'])
  const salt = utf8Encode(`savr:vault:v1:${vaultId}`)
  const encryptionKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt,
      info: utf8Encode('savr:encryption:v1')
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
  const idKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt,
      info: utf8Encode('savr:object-id:v1')
    },
    baseKey,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign']
  )
  const authKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt,
      info: utf8Encode('savr:root-authentication:v1')
    },
    baseKey,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign', 'verify']
  )
  return { encryptionKey, idKey, authKey, masterRaw }
}

async function deriveKek(password: string, kdf: KdfParams): Promise<CryptoKey> {
  const passwordKey = await crypto.subtle.importKey(
    'raw',
    utf8Encode(password.normalize('NFKC')),
    'PBKDF2',
    false,
    ['deriveKey']
  )
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: fromBase64(kdf.salt),
      iterations: kdf.iterations,
      hash: 'SHA-256'
    },
    passwordKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

async function wrapMasterKey(
  masterRaw: Bytes,
  kek: CryptoKey,
  vaultId: string
): Promise<WrappedKey> {
  const iv = crypto.getRandomValues(new Uint8Array(OBJECT_NONCE_BYTES))
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: utf8Encode(`savr:key-wrap:v1:${vaultId}`)
    },
    kek,
    masterRaw
  )
  return {
    algorithm: 'AES-GCM',
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(ciphertext))
  }
}

async function unwrapMasterKey(
  wrappedKey: WrappedKey,
  kek: CryptoKey,
  vaultId: string
): Promise<Bytes> {
  try {
    const plaintext = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: fromBase64(wrappedKey.iv),
        additionalData: utf8Encode(`savr:key-wrap:v1:${vaultId}`)
      },
      kek,
      fromBase64(wrappedKey.ciphertext)
    )
    const masterRaw = new Uint8Array(plaintext)
    if (masterRaw.length !== 32) throw new Error('Unexpected master key size.')
    return masterRaw
  } catch {
    throw new SavrError('wrong_password', 'The password is incorrect.')
  }
}

async function signRoot(root: Omit<VaultRoot, 'mac'>, authKey: CryptoKey): Promise<string> {
  const signature = await crypto.subtle.sign('HMAC', authKey, utf8Encode(rootMacPayload(root)))
  return toBase64(new Uint8Array(signature))
}

export async function verifyRootMac(root: VaultRoot, authKey: CryptoKey): Promise<boolean> {
  const { mac, ...unsigned } = root
  return crypto.subtle.verify(
    'HMAC',
    authKey,
    fromBase64(mac),
    utf8Encode(rootMacPayload(unsigned))
  )
}

export async function createVaultKeySetup(
  password: string,
  options: { kdfIterations?: number; createdAt?: string } = {}
): Promise<VaultKeySetup> {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new SavrError(
      'weak_password',
      `The password must be at least ${MIN_PASSWORD_LENGTH} characters.`
    )
  }
  const kdfIterations = options.kdfIterations ?? DEFAULT_KDF_ITERATIONS
  if (
    !Number.isInteger(kdfIterations) ||
    kdfIterations < MIN_KDF_ITERATIONS ||
    kdfIterations > MAX_KDF_ITERATIONS
  ) {
    throw new SavrError('invalid_root', 'The KDF iteration count is outside the accepted range.')
  }
  const vaultId = crypto.randomUUID()
  const salt = crypto.getRandomValues(new Uint8Array(32))
  const kdf: KdfParams = {
    algorithm: 'PBKDF2-SHA256',
    iterations: kdfIterations,
    salt: toBase64(salt)
  }
  const masterRaw = crypto.getRandomValues(new Uint8Array(32))
  const kek = await deriveKek(password, kdf)
  const wrappedKey = await wrapMasterKey(masterRaw, kek, vaultId)
  const keys = await deriveVaultKeys(masterRaw, vaultId)
  return {
    vaultId,
    createdAt: options.createdAt ?? new Date().toISOString(),
    kdf,
    wrappedKey,
    keys
  }
}

export async function sealVaultRoot(
  setup: VaultKeySetup,
  indexId: string,
  updatedAt = new Date().toISOString()
): Promise<VaultRoot> {
  const unsigned: Omit<VaultRoot, 'mac'> = {
    format: VAULT_FORMAT,
    version: VAULT_VERSION,
    id: setup.vaultId,
    createdAt: setup.createdAt,
    updatedAt,
    kdf: setup.kdf,
    wrappedKey: setup.wrappedKey,
    indexId
  }
  const mac = await signRoot(unsigned, setup.keys.authKey)
  return { ...unsigned, mac }
}

export async function updateVaultRoot(
  root: VaultRoot,
  keys: VaultKeys,
  indexId: string,
  updatedAt = new Date().toISOString()
): Promise<VaultRoot> {
  const unsigned: Omit<VaultRoot, 'mac'> = {
    format: root.format,
    version: root.version,
    id: root.id,
    createdAt: root.createdAt,
    updatedAt,
    kdf: root.kdf,
    wrappedKey: root.wrappedKey,
    indexId
  }
  const mac = await signRoot(unsigned, keys.authKey)
  return { ...unsigned, mac }
}

export async function unlockVaultKeys(root: VaultRoot, password: string): Promise<VaultKeys> {
  const kek = await deriveKek(password, root.kdf)
  const masterRaw = await unwrapMasterKey(root.wrappedKey, kek, root.id)
  const keys = await deriveVaultKeys(masterRaw, root.id)
  const macValid = await verifyRootMac(root, keys.authKey)
  if (!macValid) {
    throw new SavrError('authentication_failed', 'The vault metadata failed authentication.')
  }
  return keys
}

export async function rewrapVaultRoot(
  root: VaultRoot,
  keys: VaultKeys,
  newPassword: string,
  options: { kdfIterations?: number; updatedAt?: string } = {}
): Promise<VaultRoot> {
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    throw new SavrError(
      'weak_password',
      `The password must be at least ${MIN_PASSWORD_LENGTH} characters.`
    )
  }
  const kdfIterations = options.kdfIterations ?? root.kdf.iterations
  if (
    !Number.isInteger(kdfIterations) ||
    kdfIterations < MIN_KDF_ITERATIONS ||
    kdfIterations > MAX_KDF_ITERATIONS
  ) {
    throw new SavrError('invalid_root', 'The KDF iteration count is outside the accepted range.')
  }
  const salt = crypto.getRandomValues(new Uint8Array(32))
  const kdf: KdfParams = {
    algorithm: 'PBKDF2-SHA256',
    iterations: kdfIterations,
    salt: toBase64(salt)
  }
  const kek = await deriveKek(newPassword, kdf)
  const wrappedKey = await wrapMasterKey(keys.masterRaw, kek, root.id)
  const unsigned: Omit<VaultRoot, 'mac'> = {
    format: root.format,
    version: root.version,
    id: root.id,
    createdAt: root.createdAt,
    updatedAt: options.updatedAt ?? new Date().toISOString(),
    kdf,
    wrappedKey,
    indexId: root.indexId
  }
  const mac = await signRoot(unsigned, keys.authKey)
  return { ...unsigned, mac }
}

export async function computeObjectId(
  data: Bytes,
  keys: Pick<VaultKeys, 'idKey'>
): Promise<string> {
  const signature = await crypto.subtle.sign('HMAC', keys.idKey, data)
  return toHex(new Uint8Array(signature))
}

async function gzipBytes(data: Bytes): Promise<Bytes> {
  const compressedStream = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream('gzip'))
  return new Uint8Array(await new Response(compressedStream).arrayBuffer())
}

async function gunzipBytes(data: Bytes, expectedSize: number): Promise<Bytes> {
  const reader = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'))
    .getReader()
  const chunks: Bytes[] = []
  let total = 0
  try {
    for (;;) {
      const result = await reader.read()
      if (result.done) break
      const chunk = new Uint8Array(result.value)
      total += chunk.length
      if (total > expectedSize || total > MAX_OBJECT_RAW_BYTES) {
        await reader.cancel()
        throw new SavrError('corrupt_object', 'The decompressed object exceeds its declared size.')
      }
      chunks.push(chunk)
    }
  } finally {
    reader.releaseLock()
  }
  return concatBytes(chunks)
}

function objectAdditionalData(headerPrefix: Bytes, objectId: string): Bytes {
  return concatBytes([headerPrefix, utf8Encode(objectId)])
}

export async function encodeObject(
  data: Bytes,
  keys: Pick<VaultKeys, 'encryptionKey' | 'idKey'>
): Promise<{
  id: string
  bytes: Bytes
  rawSize: number
  storedSize: number
  compression: 'none' | 'gzip'
}> {
  if (data.length > MAX_OBJECT_RAW_BYTES) {
    throw new SavrError('unsupported_object', 'The object is too large to store safely.')
  }
  const id = await computeObjectId(data, keys)

  let compression: 'none' | 'gzip' = 'none'
  let payload = data
  if (data.length >= 64) {
    try {
      const compressed = await gzipBytes(data)
      if (compressed.length < data.length) {
        payload = compressed
        compression = 'gzip'
      }
    } catch {
      compression = 'none'
      payload = data
    }
  }

  const header = new Uint8Array(OBJECT_HEADER_BYTES)
  header.set(OBJECT_MAGIC, 0)
  header[4] = compression === 'gzip' ? GZIP_FLAG : 0
  writeUint32(data.length, header, 8)
  const nonce = crypto.getRandomValues(new Uint8Array(OBJECT_NONCE_BYTES))
  header.set(nonce, 12)

  const ciphertext = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: nonce,
      additionalData: objectAdditionalData(header.subarray(0, 12), id)
    },
    keys.encryptionKey,
    payload
  )
  const bytes = concatBytes([header, new Uint8Array(ciphertext)])
  return { id, bytes, rawSize: data.length, storedSize: bytes.length, compression }
}

export async function decodeObject(
  id: string,
  bytes: Bytes,
  keys: Pick<VaultKeys, 'encryptionKey' | 'idKey'>
): Promise<Bytes> {
  if (bytes.length < OBJECT_HEADER_BYTES + OBJECT_TAG_BYTES) {
    throw new SavrError('corrupt_object', `Object ${id.slice(0, 12)} is too short.`)
  }
  for (let index = 0; index < OBJECT_MAGIC.length; index += 1) {
    if (bytes[index] !== OBJECT_MAGIC[index]) {
      throw new SavrError('unsupported_object', `Object ${id.slice(0, 12)} has an unknown format.`)
    }
  }
  const compressionFlag = bytes[4]
  if (compressionFlag !== 0 && compressionFlag !== GZIP_FLAG) {
    throw new SavrError(
      'unsupported_compression',
      `Object ${id.slice(0, 12)} uses an unknown compression flag.`
    )
  }
  if (bytes[5] !== 0 || bytes[6] !== 0 || bytes[7] !== 0) {
    throw new SavrError('corrupt_object', `Object ${id.slice(0, 12)} has reserved header data set.`)
  }
  const rawSize = readUint32(bytes, 8)
  if (rawSize > MAX_OBJECT_RAW_BYTES) {
    throw new SavrError('corrupt_object', `Object ${id.slice(0, 12)} declares an unsafe size.`)
  }
  const nonce = bytes.subarray(12, OBJECT_HEADER_BYTES)
  let plaintext: Bytes
  try {
    const decrypted = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: nonce,
        additionalData: objectAdditionalData(bytes.subarray(0, 12), id)
      },
      keys.encryptionKey,
      bytes.subarray(OBJECT_HEADER_BYTES)
    )
    plaintext = new Uint8Array(decrypted)
  } catch {
    throw new SavrError('corrupt_object', `Object ${id.slice(0, 12)} could not be decrypted.`)
  }

  let raw: Bytes
  if (compressionFlag === GZIP_FLAG) {
    try {
      raw = await gunzipBytes(plaintext, rawSize)
    } catch (error) {
      if (error instanceof SavrError) throw error
      throw new SavrError('corrupt_object', `Object ${id.slice(0, 12)} could not be decompressed.`)
    }
  } else {
    raw = plaintext
  }
  if (raw.length !== rawSize) {
    throw new SavrError('corrupt_object', `Object ${id.slice(0, 12)} has an unexpected size.`)
  }
  const actualId = await computeObjectId(raw, keys)
  if (actualId !== id) {
    throw new SavrError(
      'object_id_mismatch',
      `Object ${id.slice(0, 12)} does not match its content ID.`
    )
  }
  return raw
}
