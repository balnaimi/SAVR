import type { TranslationKey } from '@/i18n'
import { isAbortError, SavrError } from './errors'

const DOM_ERROR_KEYS: Record<string, TranslationKey> = {
  AbortError: 'errors.aborted',
  NotAllowedError: 'errors.permission_denied',
  SecurityError: 'errors.security_error',
  QuotaExceededError: 'errors.quota_exceeded',
  NotFoundError: 'errors.not_found',
  TypeMismatchError: 'errors.not_found',
  InvalidStateError: 'errors.invalid_state',
  NotSupportedError: 'errors.unsupported_feature'
}

export function errorTextKey(error: unknown): TranslationKey {
  if (isAbortError(error)) return 'errors.aborted'
  if (error instanceof SavrError) return `errors.${error.code}` as TranslationKey
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? (error as { name?: unknown }).name
      : undefined
  if (typeof name === 'string' && name in DOM_ERROR_KEYS) return DOM_ERROR_KEYS[name]!
  return 'errors.unknown'
}
