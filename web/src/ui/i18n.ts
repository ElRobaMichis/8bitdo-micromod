import { useMemo } from 'react'
import type { Bi } from '../lib/keycodes'
import { useStore, type Lang } from '../state/store'

export interface Translator {
  (en: string, es: string): string
  lang: Lang
  bi: (b: Bi | undefined) => string
}

/** Bilingual copy lives next to the component that uses it: `t('Save', 'Guardar')`. */
export function useT(): Translator {
  const lang = useStore((s) => s.lang)
  return useMemo(() => {
    const t = ((en: string, es: string) => (lang === 'es' ? es : en)) as Translator
    t.lang = lang
    t.bi = (b) => (b ? b[lang] : '')
    return t
  }, [lang])
}
