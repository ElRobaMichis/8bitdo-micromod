import { useCallback, useLayoutEffect, useSyncExternalStore } from 'react'
import { useStore } from '../state/store'

/** Page colour of each theme, for the browser's own bars (keep in sync with global.css). */
const PAGE = { light: '#f2f2ef', dark: '#121211' } as const

/** Whether a media query matches right now, kept up to date. */
export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query)
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false)
}

/** The theme on screen: the one picked, or the computer's when set to automatic. */
export function useResolvedTheme(): 'light' | 'dark' {
  const theme = useStore((x) => x.theme)
  const systemDark = useMedia('(prefers-color-scheme: dark)')
  return theme === 'system' ? (systemDark ? 'dark' : 'light') : theme
}

/** Puts the theme on <html>. Every colour swaps at once instead of each element fading at its own speed. */
export function useApplyTheme() {
  const resolved = useResolvedTheme()
  useLayoutEffect(() => {
    const root = document.documentElement
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', PAGE[resolved])
    if (root.dataset.theme === resolved) return
    root.dataset.themeSwitch = ''
    root.dataset.theme = resolved
    void getComputedStyle(document.body).backgroundColor
    window.setTimeout(() => delete root.dataset.themeSwitch, 1)
  }, [resolved])
}
