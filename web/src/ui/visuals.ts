import type { Action } from '../lib/actions'
import { actionCategory } from '../lib/actions'
import { keyDef, isModifier, type Category } from '../lib/keycodes'
import type { GlyphName } from './glyphs'

export type VisualCat = Category | 'none' | 'home'

export function catColor(cat: VisualCat): string {
  return `var(--cat-${cat})`
}

export const CAT_LABEL: Record<VisualCat, { en: string; es: string }> = {
  key: { en: 'Key', es: 'Tecla' },
  modifier: { en: 'Shortcut', es: 'Atajo' },
  media: { en: 'Media', es: 'Multimedia' },
  system: { en: 'System', es: 'Sistema' },
  mouse: { en: 'Mouse', es: 'Ratón' },
  layer: { en: 'Layer', es: 'Capa' },
  power: { en: 'Power move', es: 'Acción QMK' },
  macro: { en: 'Macro', es: 'Macro' },
  home: { en: 'Smart home', es: 'Hogar' },
  none: { en: 'Empty', es: 'Vacío' },
}

/** Smart-home triggers (Ctrl+Shift+Alt+F13..F20) get their own color on every layer. */
export function isSmartHomeChord(a: Action): boolean {
  if (a.kind !== 'keys' || a.codes.length !== 4) return false
  const mods = a.codes.filter(isModifier).sort()
  const rest = a.codes.filter((c) => !isModifier(c))
  return mods.join() === [0xe0, 0xe1, 0xe2].join() && rest.length === 1 && rest[0] >= 0x68 && rest[0] <= 0x6f
}

export function visualCategory(a: Action): VisualCat {
  if (isSmartHomeChord(a)) return 'home'
  return actionCategory(a)
}

export function actionGlyph(a: Action): GlyphName | null {
  switch (a.kind) {
    case 'none':
      return null
    case 'macro':
      return 'macro'
    case 'layer':
    case 'power':
      return keyDef(a.code)?.glyph ?? null
    case 'layerTap':
      return 'floor-tap'
    case 'tapDance':
      return 'tapdance'
    case 'modTap':
      return 'modtap'
    case 'oneShotMod':
      return 'oneshot'
    case 'keys': {
      if (isSmartHomeChord(a)) return 'house'
      const g = a.codes.map((c) => keyDef(c)?.glyph).find(Boolean)
      return g ?? null
    }
  }
}
