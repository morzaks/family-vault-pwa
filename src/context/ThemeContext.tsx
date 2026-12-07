import { useLayoutEffect, useState, type ReactNode } from 'react'
import { ThemeContext, type ThemePreference } from './theme-context'

function readThemePreference(): ThemePreference {
  try {
    const storedTheme = window.localStorage.getItem('vault-theme')
    if (storedTheme === 'dark' || storedTheme === 'light' || storedTheme === 'system') {
      return storedTheme
    }
  } catch (error) {
    console.warn('Unable to read the saved theme preference.', error)
  }
  return 'system'
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemePreference>(readThemePreference)

  useLayoutEffect(() => {
    const root = document.documentElement
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')
    const applyTheme = () => {
      const isDark = theme === 'dark' || (theme === 'system' && systemTheme.matches)
      root.classList.toggle('dark', isDark)
      root.style.colorScheme = isDark ? 'dark' : 'light'
    }

    applyTheme()
    if (theme !== 'system') return
    systemTheme.addEventListener('change', applyTheme)
    return () => systemTheme.removeEventListener('change', applyTheme)
  }, [theme])

  useLayoutEffect(() => {
    try {
      window.localStorage.setItem('vault-theme', theme)
    } catch (error) {
      console.warn('Unable to save the theme preference.', error)
    }
  }, [theme])

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>
}
