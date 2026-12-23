import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react'
import type { Language } from '@/lib/types'
import ar from './ar'
import en, { type Messages } from './en'

type NestedKeyOf<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${NestedKeyOf<T[K]>}`
}[keyof T & string]

export type TranslationKey = NestedKeyOf<Messages>
export type TranslationVars = Record<string, string | number>

const catalogs: Record<Language, Messages> = { en, ar }
const LANGUAGE_KEY = 'savr:language'

export function readStoredLanguage(): Language {
  if (typeof window === 'undefined') return 'en'
  try {
    return window.localStorage.getItem(LANGUAGE_KEY) === 'ar' ? 'ar' : 'en'
  } catch {
    return 'en'
  }
}

export function applyDocumentLanguage(language: Language): void {
  if (typeof document === 'undefined') return
  document.documentElement.lang = language
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'
}

export function persistLanguage(language: Language): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LANGUAGE_KEY, language)
  } catch {
    // Language preference is a convenience.
  }
}

function lookup(messages: Messages, key: string): string | undefined {
  let cursor: unknown = messages
  for (const part of key.split('.')) {
    if (typeof cursor !== 'object' || cursor === null || !(part in cursor)) return undefined
    cursor = (cursor as Record<string, unknown>)[part]
  }
  return typeof cursor === 'string' ? cursor : undefined
}

export function translate(
  language: Language,
  key: TranslationKey | string,
  vars?: TranslationVars
): string {
  const template = lookup(catalogs[language], key) ?? lookup(catalogs.en, key)
  if (template === undefined) return key
  if (!vars) return template
  return template.replace(/\{\{(\w+)\}\}/g, (match, name: string) => {
    const value = vars[name]
    return value === undefined ? match : String(value)
  })
}

interface I18nValue {
  language: Language
  setLanguage: (language: Language) => void
  t: (key: TranslationKey, vars?: TranslationVars) => string
}

const I18nContext = createContext<I18nValue | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(readStoredLanguage)

  useEffect(() => {
    applyDocumentLanguage(language)
  }, [language])

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next)
    persistLanguage(next)
    applyDocumentLanguage(next)
  }, [])

  const t = useCallback(
    (key: TranslationKey, vars?: TranslationVars) => translate(language, key, vars),
    [language]
  )

  const value = useMemo(() => ({ language, setLanguage, t }), [language, setLanguage, t])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext)
  if (!value) throw new Error('useI18n must be used inside I18nProvider.')
  return value
}

export { catalogs }
