/**
 * Plain, short, bilingual names for what a button does — the words printed on the keys.
 */
import type { Action } from '../lib/actions'
import { decode } from '../lib/actions'
import { isModifier, keyDef, type OsFlavor } from '../lib/keycodes'
import type { Lang } from '../state/store'

const SHORT: Record<number, [string, string]> = {
  0xe9: ['Vol +', 'Vol +'],
  0xea: ['Vol −', 'Vol −'],
  0xce: ['Mute', 'Silencio'],
  0xc2: ['Play/Pause', 'Play/Pausa'],
  0xb5: ['Next', 'Siguiente'],
  0xb6: ['Previous', 'Anterior'],
  0xb7: ['Stop', 'Detener'],
  0xb8: ['Bright +', 'Brillo +'],
  0xb9: ['Bright −', 'Brillo −'],
  0xbd: ['Calculator', 'Calculadora'],
  0xbe: ['Files', 'Archivos'],
  0xbf: ['Browser', 'Navegador'],
  0xb1: ['Mail', 'Correo'],
  0xc0: ['Music', 'Música'],
  0xbb: ['Back', 'Atrás'],
  0xbc: ['Forward', 'Adelante'],
  0xba: ['Search', 'Buscar'],
  0xd4: ['Home page', 'Inicio'],
  0xb3: ['Sleep', 'Suspender'],
  0xd0: ['Cursor up', 'Cursor arriba'],
  0xd1: ['Cursor down', 'Cursor abajo'],
  0xd2: ['Cursor left', 'Cursor izq.'],
  0xd3: ['Cursor right', 'Cursor der.'],
  0xd5: ['Left click', 'Clic izq.'],
  0xd6: ['Right click', 'Clic der.'],
  0xd7: ['Middle click', 'Clic central'],
  0xd8: ['Scroll up', 'Rueda arriba'],
  0xd9: ['Scroll down', 'Rueda abajo'],
  0xda: ['Scroll left', 'Rueda izq.'],
  0xdb: ['Scroll right', 'Rueda der.'],
  0xdc: ['Slow mouse', 'Ratón lento'],
  0xdd: ['Fast mouse', 'Ratón rápido'],
  0xc3: ['Esc / `', 'Esc / `'],
  0xfa: ['Repeat', 'Repetir'],
  0xfb: ['Key lock', 'Bloquear tecla'],
  0xfe: ['Leader', 'Líder'],
  0xff: ['Swap hands', 'Cambiar manos'],
  0xfc: ['Record', 'Grabar'],
  0xfd: ['Play back', 'Reproducir'],
  0xf6: ['Lock layer', 'Fijar capa'],
}

/** Spanish keyboards print different words on some keys. */
const KEY_ES: Record<number, string> = {
  0x28: 'Intro',
  0x2a: 'Borrar',
  0x2c: 'Espacio',
  0x39: 'Bloq Mayús',
  0x46: 'Impr Pant',
  0x47: 'Bloq Despl',
  0x48: 'Pausa',
  0x49: 'Insert',
  0x4a: 'Inicio',
  0x4b: 'Re Pág',
  0x4c: 'Supr',
  0x4d: 'Fin',
  0x4e: 'Av Pág',
  0x53: 'Bloq Num',
  0x65: 'Menú',
  0xe1: 'Mayús',
  0xe5: 'Mayús der.',
  0xe4: 'Ctrl der.',
  0xe6: 'AltGr',
  0xe7: 'Win der.',
}
const KEY_EN: Record<number, string> = {
  0x2a: 'Backspace',
  0x39: 'Caps Lock',
  0x46: 'Print Screen',
  0x47: 'Scroll Lock',
  0x4b: 'Page Up',
  0x4e: 'Page Down',
  0x4c: 'Delete',
  0x49: 'Insert',
  0xe4: 'Right Ctrl',
  0xe5: 'Right Shift',
  0xe6: 'AltGr',
  0xe7: 'Right Win',
}

const MAC_MOD: Record<number, string> = { 0xe0: '⌃', 0xe1: '⇧', 0xe2: '⌥', 0xe3: '⌘', 0xe4: '⌃', 0xe5: '⇧', 0xe6: '⌥', 0xe7: '⌘' }
const WIN_MOD: Record<number, [string, string]> = {
  0xe0: ['Ctrl', 'Ctrl'],
  0xe1: ['Shift', 'Mayús'],
  0xe2: ['Alt', 'Alt'],
  0xe3: ['Win', 'Win'],
  0xe4: ['Ctrl', 'Ctrl'],
  0xe5: ['Shift', 'Mayús'],
  0xe6: ['AltGr', 'AltGr'],
  0xe7: ['Win', 'Win'],
}

export function modName(code: number, os: OsFlavor, lang: Lang): string {
  if (os === 'mac') {
    const names: Record<number, [string, string]> = {
      0xe0: ['Control', 'Control'],
      0xe1: ['Shift', 'Mayús'],
      0xe2: ['Option', 'Opción'],
      0xe3: ['Command', 'Comando'],
    }
    const n = names[code] ?? names[code - 4]
    return `${MAC_MOD[code]} ${n ? n[lang === 'es' ? 1 : 0] : ''}`.trim()
  }
  return WIN_MOD[code]?.[lang === 'es' ? 1 : 0] ?? keyDef(code)?.label ?? ''
}

/** Name of a single code as it should read on a key. */
export function codeName(code: number, lang: Lang, os: OsFlavor = 'win'): string {
  if (!code) return ''
  if (isModifier(code)) return os === 'mac' ? MAC_MOD[code] + (code >= 0xe4 ? ' der.' : '') : modName(code, os, lang)
  const s = SHORT[code]
  if (s) return s[lang === 'es' ? 1 : 0]
  const k = (lang === 'es' ? KEY_ES : KEY_EN)[code]
  if (k) return k
  if (code >= 0xc4 && code <= 0xcb) return `M${code - 0xc4}`
  return keyDef(code)?.label ?? `0x${code.toString(16).toUpperCase()}`
}

/** Compact chord: "Ctrl + Mayús + T" / "⌘⇧T". */
export function chordName(codes: number[], lang: Lang, os: OsFlavor): string {
  const mods = codes.filter(isModifier).sort((a, b) => a - b)
  const rest = codes.filter((c) => !isModifier(c))
  if (os === 'mac') return mods.map((m) => MAC_MOD[m]).join('') + rest.map((c) => codeName(c, lang, os)).join(' + ')
  return [...mods.map((m) => modName(m, os, lang)), ...rest.map((c) => codeName(c, lang, os))].join(' + ')
}

export interface Face {
  /** Small line above the main text (modifiers, "hold", …). */
  top?: string
  main: string
  /** Small line under the main text. */
  sub?: string
  glyph?: string
  /** How many extra actions hide behind this button (double tap, hold…). */
  extra?: number
}

/** What gets printed on a key, given its action. */
export function faceOf(slot: readonly number[], lang: Lang, os: OsFlavor, macroNames: string[] = []): Face {
  const es = lang === 'es'
  const a: Action = decode(slot)
  switch (a.kind) {
    case 'none':
      return { main: '' }
    case 'keys': {
      const mods = a.codes.filter(isModifier).sort((x, y) => x - y)
      const rest = a.codes.filter((c) => !isModifier(c))
      // Smart-home trigger: Ctrl+Shift+Alt+F13..F20
      if (mods.join() === '224,225,226' && rest.length === 1 && rest[0] >= 0x68 && rest[0] <= 0x6f) {
        return { main: codeName(rest[0], lang, os), sub: es ? 'domótica' : 'smart home', glyph: 'house' }
      }
      if (rest.length === 0) return { main: mods.map((m) => codeName(m, lang, os)).join(os === 'mac' ? '' : ' + ') }
      const glyph = rest.length === 1 && !mods.length ? keyDef(rest[0])?.glyph : undefined
      if (rest.every((c) => keyDef(c)?.cat === 'mouse') && rest.length > 1) {
        return { main: rest.map((c) => codeName(c, lang, os)).join(' + '), glyph: 'mouse' }
      }
      return {
        top: mods.length ? (os === 'mac' ? mods.map((m) => MAC_MOD[m]).join('') : mods.map((m) => modName(m, os, lang)).join(' ')) : undefined,
        main: rest.map((c) => codeName(c, lang, os)).join(' + '),
        glyph: glyph ?? undefined,
      }
    }
    case 'macro': {
      const name = macroNames[a.id]?.trim()
      return name ? { top: 'Macro', main: name, glyph: 'macro' } : { main: `Macro ${a.id}`, glyph: 'macro' }
    }
    case 'layer': {
      const map: Record<number, Face> = {
        0xf0: { top: es ? 'mantener' : 'hold', main: 'Fn', glyph: 'floor-hold' },
        0xf1: { top: es ? 'alternar' : 'toggle', main: 'Fn', glyph: 'floor-toggle' },
        0xf9: { top: es ? '1 vez' : 'once', main: 'Fn', glyph: 'floor-oneshot' },
        0xf4: { top: es ? 'mantener' : 'hold', main: es ? 'Ratón' : 'Mouse', glyph: 'floor-hold' },
        0xf5: { top: es ? 'alternar' : 'toggle', main: es ? 'Ratón' : 'Mouse', glyph: 'floor-toggle' },
        0xf6: { main: es ? 'Fijar capa' : 'Lock layer', glyph: 'floor-lock' },
      }
      return map[a.code]
    }
    case 'power':
      return { main: codeName(a.code, lang, os), glyph: keyDef(a.code)?.glyph }
    case 'layerTap':
      return {
        main: a.tap ? (a.tapMod ? chordName([a.tapMod, a.tap], lang, os) : codeName(a.tap, lang, os)) : '?',
        sub: es ? 'mantener: Fn' : 'hold: Fn',
        extra: 1,
      }
    case 'tapDance':
      return {
        main: a.tap1 ? codeName(a.tap1, lang, os) : '?',
        sub: [a.tap2 ? `2×: ${codeName(a.tap2, lang, os)}` : '', a.hold ? `${es ? 'mant.' : 'hold'}: ${codeName(a.hold, lang, os)}` : ''].filter(Boolean).join(' · ') || undefined,
        extra: (a.tap2 ? 1 : 0) + (a.hold ? 1 : 0),
      }
    case 'modTap':
      return { main: a.tap ? codeName(a.tap, lang, os) : '?', sub: `${es ? 'mant.' : 'hold'}: ${a.mod ? codeName(a.mod, lang, os) : '?'}`, extra: 1 }
    case 'oneShotMod':
      return { main: a.mod ? codeName(a.mod, lang, os) : '?', sub: es ? 'solo 1 vez' : 'one shot' }
  }
}
