import { useCallback } from 'react'
import { useI18n } from '@/i18n'
import { errorTextKey } from '@/lib/errorText'

export function useErrorText(): (error: unknown) => string {
  const { t } = useI18n()
  return useCallback((error: unknown) => t(errorTextKey(error)), [t])
}
