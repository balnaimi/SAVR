export const SAVR_ERROR_CODES = [
  'aborted',
  'authentication_failed',
  'browser_storage_unavailable',
  'corrupt_object',
  'empty_selection',
  'file_changed',
  'folder_picker_unavailable',
  'folder_not_empty',
  'invalid_index',
  'invalid_label',
  'invalid_manifest',
  'invalid_pattern',
  'invalid_root',
  'invalid_vault',
  'missing_object',
  'not_a_vault',
  'object_id_mismatch',
  'path_unsafe',
  'snapshot_not_found',
  'unsupported_compression',
  'unsupported_kdf',
  'unsupported_object',
  'unsupported_vault_version',
  'vault_exists',
  'vault_changed',
  'vault_not_saved',
  'weak_password',
  'wrong_password',
  'zip_too_large',
  'io_error',
  'scan_failed',
  'no_sources',
  'unsupported_feature',
  'unknown'
] as const

export type SavrErrorCode = (typeof SAVR_ERROR_CODES)[number]

export class SavrError extends Error {
  readonly code: SavrErrorCode
  readonly details?: string

  constructor(code: SavrErrorCode, message: string, details?: string) {
    super(message)
    this.name = 'SavrError'
    this.code = code
    this.details = details
  }
}

export function isAbortError(error: unknown): boolean {
  if (error instanceof SavrError && error.code === 'aborted') return true
  return error instanceof DOMException
    ? error.name === 'AbortError'
    : typeof error === 'object' &&
        error !== null &&
        'name' in error &&
        (error as { name?: unknown }).name === 'AbortError'
}

export function toSavrError(error: unknown, fallbackCode: SavrErrorCode = 'unknown'): SavrError {
  if (error instanceof SavrError) return error
  if (isAbortError(error)) return new SavrError('aborted', 'The operation was cancelled.')
  const message = error instanceof Error ? error.message : String(error)
  return new SavrError(fallbackCode, message || 'Unexpected error.')
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new SavrError('aborted', 'The operation was cancelled.')
}
