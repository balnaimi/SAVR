import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react'
import type { ThemePreference } from '@/lib/types'

const THEME_KEY = 'savr:theme'
const ORDER: ThemePreference[] = ['system', 'light', 'dark']

interface ThemeValue {
  preference: ThemePreference
  resolved: 'light' | 'dark'
  setPreference: (preference: ThemePreference) => void
  cycle: () => void
}

const ThemeContext = createContext<ThemeValue | null>(null)

export function readThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system'
  try {
    const stored = window.localStorage.getItem(THEME_KEY)
    return stored === 'light' || stored === 'dark' ? stored : 'system'
  } catch {
    return 'system'
  }
}

export function resolveTheme(preference: ThemePreference, systemDark: boolean): 'light' | 'dark' {
  if (preference === 'system') return systemDark ? 'dark' : 'light'
  return preference
}

export function applyDocumentTheme(preference: ThemePreference, systemDark: boolean): void {
  if (typeof document === 'undefined') return
  const resolved = resolveTheme(preference, systemDark)
  document.documentElement.dataset.theme = resolved
  document.documentElement.style.colorScheme = resolved
}

function persistTheme(preference: ThemePreference): void {
  try {
    window.localStorage.setItem(THEME_KEY, preference)
  } catch {
    // Theme preference is a convenience.
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(readThemePreference)
  const [systemDark, setSystemDark] = useState(() =>
    typeof window === 'undefined'
      ? false
      : window.matchMedia('(prefers-color-scheme: dark)').matches
  )

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent): void => setSystemDark(event.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    applyDocumentTheme(preference, systemDark)
  }, [preference, systemDark])

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next)
    persistTheme(next)
  }, [])

  const cycle = useCallback(() => {
    setPreferenceState((current) => {
      const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length]!
      persistTheme(next)
      return next
    })
  }, [])

  const value = useMemo(
    () => ({
      preference,
      resolved: resolveTheme(preference, systemDark),
      setPreference,
      cycle
    }),
    [preference, systemDark, setPreference, cycle]
  )
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeValue {
  const value = useContext(ThemeContext)
  if (!value) throw new Error('useTheme must be used inside ThemeProvider.')
  return value
}
