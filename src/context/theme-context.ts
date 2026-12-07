import { createContext } from 'react'

export type ThemePreference = 'dark' | 'light' | 'system'

interface ThemeContextValue {
  theme: ThemePreference
  setTheme: (theme: ThemePreference) => void
}

export const ThemeContext = createContext<ThemeContextValue | null>(null)
