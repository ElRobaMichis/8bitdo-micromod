/**
 * Semantic view over a 4-byte button slot.
 * Mirrors how `step_with_macros` (engine.rs) interprets `keys[0..4]`.
 */

import {
  codeCategory,
  codeLabel,
  isEmittable,
  isMacro,
  isModifier,
  isMouse,
  keyDef,
  type Bi,
  type Category,
  type OsFlavor,
} from './keycodes'
import type { Slot4 } from './record'

export type LayerCode = 0xee | 0xef | 0xf0 | 0xf1 | 0xf4 | 0xf5 | 0xf6 | 0xf9
export type PowerCode = 0xfa | 0xfb | 0xfc | 0xfd | 0xfe | 0xff

export type Action =
  | { kind: 'none' }
  | { kind: 'keys'; codes: number[] }
  | { kind: 'macro'; id: number }
  | { kind: 'layer'; code: LayerCode }
  | { kind: 'power'; code: PowerCode }
  | { kind: 'layerTap'; tap: number; tapMod: number }
  | { kind: 'tapDance'; tap1: number; tap2: number; hold: number }
  | { kind: 'modTap'; mod: number; tap: number }
  | { kind: 'oneShotMod'; mod: number }

export type ConstructorKind = 'layerTap' | 'tapDance' | 'modTap' | 'oneShotMod'

export const CONSTRUCTOR_OPCODE: Record<ConstructorKind, number> = {
  layerTap: 0xf2,
  tapDance: 0xf3,
  modTap: 0xf7,
  oneShotMod: 0xf8,
}

export function decode(s: readonly number[]): Action {
  const [k0, k1, k2, k3] = s
  if (s.every((b) => b === 0)) return { kind: 'none' }
  switch (k0) {
    case 0xf2: return { kind: 'layerTap', tap: k1, tapMod: k2 }
    case 0xf3: return { kind: 'tapDance', tap1: k1, tap2: k2, hold: k3 }
    case 0xf7: return { kind: 'modTap', mod: k1, tap: k2 }
    case 0xf8: return { kind: 'oneShotMod', mod: k1 }
    case 0xee: case 0xef: case 0xf0: case 0xf1: case 0xf4: case 0xf5: case 0xf6: case 0xf9:
      return { kind: 'layer', code: k0 as LayerCode }
    case 0xfa: case 0xfb: case 0xfc: case 0xfd: case 0xfe: case 0xff:
      return { kind: 'power', code: k0 as PowerCode }
  }
  if (isMacro(k0)) return { kind: 'macro', id: k0 - 0xc4 }
  return { kind: 'keys', codes: s.filter((b) => b !== 0) }
}

export function encode(a: Action): Slot4 {
  switch (a.kind) {
    case 'none': return [0, 0, 0, 0]
    case 'keys': {
      const c = a.codes.slice(0, 4)
      return [c[0] ?? 0, c[1] ?? 0, c[2] ?? 0, c[3] ?? 0]
    }
    case 'macro': return [0xc4 + a.id, 0, 0, 0]
    case 'layer': return [a.code, 0, 0, 0]
    case 'power': return [a.code, 0, 0, 0]
    case 'layerTap': return [0xf2, a.tap, a.tapMod, 0]
    case 'tapDance': return [0xf3, a.tap1, a.tap2, a.hold]
    case 'modTap': return [0xf7, a.mod, a.tap, 0]
    case 'oneShotMod': return [0xf8, a.mod, 0, 0]
  }
}

/** Sort a chord the way people read shortcuts: Ctrl, Shift, Alt, Win, then the rest. */
export function sortChord(codes: number[]): number[] {
  const mods = codes.filter(isModifier).sort((a, b) => modRank(a) - modRank(b))
  const rest = codes.filter((c) => !isModifier(c))
  return [...mods, ...rest]
}
function modRank(c: number) {
  const base = (c - 0xe0) % 4 // ctrl, shift, alt, gui
  return base * 2 + (c >= 0xe4 ? 1 : 0)
}

/** Primary category of an action (drives color + glyph). */
export function actionCategory(a: Action): Category | 'none' {
  switch (a.kind) {
    case 'none': return 'none'
    case 'macro': return 'macro'
    case 'layer': case 'layerTap': return 'layer'
    case 'power': case 'tapDance': case 'modTap': case 'oneShotMod': return 'power'
    case 'keys': {
      const nonMod = a.codes.filter((c) => !isModifier(c))
      if (nonMod.length === 0) return 'modifier'
      const cats = nonMod.map(codeCategory)
      if (cats.includes('mouse')) return 'mouse'
      if (cats.includes('media')) return 'media'
      if (cats.includes('system')) return 'system'
      if (cats.includes('power')) return 'power' // Grave Esc
      return a.codes.some(isModifier) ? 'modifier' : 'key'
    }
  }
}

export interface ArgSpec {
  index: 1 | 2 | 3
  role: 'tap' | 'tap2' | 'hold' | 'mod' | 'tapMod'
  label: Bi
  hint: Bi
  /** Which codes are accepted in this argument. */
  accepts: 'emittable' | 'modifier' | 'modifierOrNone'
  optional?: boolean
}

export const CONSTRUCTOR_ARGS: Record<ConstructorKind, ArgSpec[]> = {
  tapDance: [
    { index: 1, role: 'tap', label: { en: 'Tap', es: 'Un toque' }, hint: { en: 'Single tap', es: 'Toque simple' }, accepts: 'emittable' },
    { index: 2, role: 'tap2', label: { en: 'Double tap', es: 'Doble toque' }, hint: { en: 'Two quick taps (optional)', es: 'Dos toques rápidos (opcional)' }, accepts: 'emittable', optional: true },
    { index: 3, role: 'hold', label: { en: 'Hold', es: 'Mantener' }, hint: { en: 'Held for 240 ms+ (optional)', es: 'Mantenido 240 ms o más (opcional)' }, accepts: 'emittable', optional: true },
  ],
  modTap: [
    { index: 1, role: 'mod', label: { en: 'Hold', es: 'Mantener' }, hint: { en: 'Modifier while held', es: 'Modificador al mantener' }, accepts: 'modifier' },
    { index: 2, role: 'tap', label: { en: 'Tap', es: 'Toque' }, hint: { en: 'Key on a quick tap', es: 'Tecla con un toque rápido' }, accepts: 'emittable' },
  ],
  layerTap: [
    { index: 1, role: 'tap', label: { en: 'Tap', es: 'Toque' }, hint: { en: 'Key on a quick tap', es: 'Tecla con un toque rápido' }, accepts: 'emittable' },
    { index: 2, role: 'tapMod', label: { en: 'Tap modifier', es: 'Modificador del toque' }, hint: { en: 'Optional, e.g. Ctrl for Ctrl+key', es: 'Opcional, p. ej. Ctrl para Ctrl+tecla' }, accepts: 'modifierOrNone', optional: true },
  ],
  oneShotMod: [
    { index: 1, role: 'mod', label: { en: 'Modifier', es: 'Modificador' }, hint: { en: 'Applied to the next key', es: 'Se aplica a la siguiente tecla' }, accepts: 'modifier' },
  ],
}

export function argAccepts(spec: ArgSpec, code: number): boolean {
  if (spec.accepts === 'modifier') return isModifier(code)
  if (spec.accepts === 'modifierOrNone') return code === 0 || isModifier(code)
  return isEmittable(code)
}

export function isConstructor(a: Action): a is Extract<Action, { kind: ConstructorKind }> {
  return a.kind === 'layerTap' || a.kind === 'tapDance' || a.kind === 'modTap' || a.kind === 'oneShotMod'
}

/** First empty required (or optional) argument index, for auto-targeting the next palette click. */
export function nextEmptyArg(slot: Slot4, kind: ConstructorKind): number | null {
  for (const spec of CONSTRUCTOR_ARGS[kind]) {
    if (slot[spec.index] === 0) return spec.index
  }
  return null
}

export function missingRequiredArgs(a: Action): ArgSpec[] {
  if (!isConstructor(a)) return []
  const slot = encode(a)
  return CONSTRUCTOR_ARGS[a.kind].filter((s) => !s.optional && slot[s.index] === 0)
}

// ---------------------------------------------------------------------------
// Human descriptions
// ---------------------------------------------------------------------------

export type Lang = 'en' | 'es'

export function chordText(codes: number[], os: OsFlavor): string {
  return sortChord(codes).map((c) => codeLabel(c, os)).join(' + ')
}

function longName(code: number, lang: Lang): string {
  const d = keyDef(code)
  return d ? d.long[lang] : `0x${code.toString(16).toUpperCase()}`
}

/** One-line summary, e.g. "Ctrl + Z" or "Tap: Play/Pause · 2×: Next · Hold: Mute". */
export function summarize(a: Action, os: OsFlavor, lang: Lang, macroName?: (id: number) => string | undefined): string {
  const L = (c: number) => (c ? codeLabel(c, os) : '—')
  switch (a.kind) {
    case 'none': return lang === 'es' ? 'Sin asignar' : 'Unassigned'
    case 'keys': return chordText(a.codes, os)
    case 'macro': {
      const n = macroName?.(a.id)
      return n ? `M${a.id} · ${n}` : `M${a.id}`
    }
    case 'layer': return keyDef(a.code)!.label
    case 'power': return keyDef(a.code)!.label
    case 'layerTap': return `${a.tapMod ? L(a.tapMod) + ' + ' : ''}${L(a.tap)} / ${lang === 'es' ? 'capa 1' : 'layer 1'}`
    case 'tapDance':
      return [L(a.tap1), a.tap2 ? L(a.tap2) : null, a.hold ? L(a.hold) : null].filter(Boolean).join(' · ')
    case 'modTap': return `${L(a.tap)} / ${L(a.mod)}`
    case 'oneShotMod': return `${lang === 'es' ? 'Una vez' : 'Once'}: ${L(a.mod)}`
  }
}

/** Plain-language sentence explaining what the button will do. */
export function explain(a: Action, os: OsFlavor, lang: Lang, ctx: { layer: number; macroName?: string } = { layer: 0 }): string {
  const es = lang === 'es'
  const L = (c: number) => codeLabel(c, os)
  switch (a.kind) {
    case 'none':
      return ctx.layer === 1
        ? es ? 'Transparente: usa lo que este botón hace en la capa base.' : 'Transparent: uses whatever this button does on the base layer.'
        : es ? 'No envía nada.' : 'Sends nothing.'
    case 'keys': {
      const mods = a.codes.filter(isModifier)
      const rest = a.codes.filter((c) => !isModifier(c))
      if (rest.length === 0) {
        return es
          ? `Mantiene ${chordText(mods, os)} mientras lo pulsas.`
          : `Holds ${chordText(mods, os)} for as long as you press it.`
      }
      if (rest.every(isMouse)) {
        const what = rest.map((c) => longName(c, lang).toLowerCase()).join(es ? ' y ' : ' and ')
        return es ? `Ratón: ${what}. Solo funciona por Bluetooth.` : `Mouse: ${what}. Works over Bluetooth.`
      }
      if (rest.length === 1 && mods.length === 0) {
        const d = keyDef(rest[0])
        if (d?.cat === 'media' || d?.cat === 'system') return d.long[lang] + '.'
        if (d?.desc) return d.desc[lang]
        return es ? `Escribe ${L(rest[0])}.` : `Types ${L(rest[0])}.`
      }
      return es ? `Pulsa ${chordText(a.codes, os)} a la vez.` : `Presses ${chordText(a.codes, os)} together.`
    }
    case 'macro':
      return es
        ? `Ejecuta la macro M${a.id}${ctx.macroName ? ` «${ctx.macroName}»` : ''} guardada en el mando.`
        : `Runs macro M${a.id}${ctx.macroName ? ` “${ctx.macroName}”` : ''} stored on the controller.`
    case 'layer':
    case 'power':
      return keyDef(a.code)?.desc?.[lang] ?? ''
    case 'layerTap':
      return es
        ? `Toque rápido: ${a.tap ? (a.tapMod ? `${L(a.tapMod)} + ` : '') + L(a.tap) : '—'}. Mantener: capa 1.`
        : `Quick tap: ${a.tap ? (a.tapMod ? `${L(a.tapMod)} + ` : '') + L(a.tap) : '—'}. Hold: layer 1.`
    case 'tapDance': {
      const parts = [
        `${es ? '1 toque' : '1 tap'}: ${a.tap1 ? L(a.tap1) : '—'}`,
        a.tap2 ? `${es ? '2 toques' : '2 taps'}: ${L(a.tap2)}` : null,
        a.hold ? `${es ? 'mantener' : 'hold'}: ${L(a.hold)}` : null,
      ].filter(Boolean)
      return parts.join(' · ') + '.'
    }
    case 'modTap':
      return es
        ? `Toque: ${a.tap ? L(a.tap) : '—'}. Mantener: ${a.mod ? L(a.mod) : '—'} (para combinar con otros botones).`
        : `Tap: ${a.tap ? L(a.tap) : '—'}. Hold: ${a.mod ? L(a.mod) : '—'} (to combine with other buttons).`
    case 'oneShotMod':
      return es
        ? `La próxima tecla saldrá con ${a.mod ? L(a.mod) : '—'}. Dos toques lo dejan fijo.`
        : `Your next key gets ${a.mod ? L(a.mod) : '—'}. Double-tap to lock it.`
  }
}

/**
 * 1-click replacement semantics (see the configurator guidelines in docs/Development.md):
 * replace the slot cleanly, except when the slot is a modifier-only chord (append to build a
 * shortcut) or a constructor waiting for arguments (handled by the arg-target flow).
 */
export function applyPaletteCode(current: Slot4, code: number): Slot4 {
  const cur = decode(current)
  const def = keyDef(code)
  const plain = def && (def.cat === 'key' || def.cat === 'modifier' || def.cat === 'media' || def.cat === 'system' || def.cat === 'mouse' || code === 0xc3)
  if (cur.kind === 'keys' && plain) {
    const modsOnly = cur.codes.every(isModifier)
    const allMouse = cur.codes.every(isMouse) && isMouse(code)
    if ((modsOnly || allMouse) && !cur.codes.includes(code) && cur.codes.length < 4) {
      return encode({ kind: 'keys', codes: sortChord([...cur.codes, code]) })
    }
  }
  if (code >= 0xc4 && code <= 0xcb) return encode({ kind: 'macro', id: code - 0xc4 })
  switch (code) {
    case 0xf2: return encode({ kind: 'layerTap', tap: 0, tapMod: 0 })
    case 0xf3: return encode({ kind: 'tapDance', tap1: 0, tap2: 0, hold: 0 })
    case 0xf7: return encode({ kind: 'modTap', mod: 0, tap: 0 })
    case 0xf8: return encode({ kind: 'oneShotMod', mod: 0 })
  }
  return [code, 0, 0, 0]
}

/** Toggle a modifier on a key / chord action (used by the inspector's modifier switches). */
export function toggleModifier(current: Slot4, mod: number): Slot4 {
  const a = decode(current)
  if (a.kind === 'none') return [mod, 0, 0, 0]
  if (a.kind !== 'keys') return current
  const has = a.codes.includes(mod)
  const next = has ? a.codes.filter((c) => c !== mod) : [...a.codes, mod]
  if (next.length > 4) return current
  return encode({ kind: 'keys', codes: sortChord(next) })
}

export interface Warning {
  level: 'info' | 'warn'
  text: Bi
}

/** Context-aware validation of a slot (firmware quirks surfaced as plain language). */
export function slotWarnings(s: Slot4, ctx: { layer: number; slot: number; baseIsLayerKey?: boolean }): Warning[] {
  const a = decode(s)
  const out: Warning[] = []
  if (ctx.layer === 1 && (a.kind === 'layer' && a.code !== 0xf6 || a.kind === 'layerTap' || (a.kind === 'power' && a.code === 0xff))) {
    out.push({
      level: 'warn',
      text: {
        en: 'Layer switches and Swap Hands are only read from the base layer. On layer 1 this button will do nothing.',
        es: 'Los cambios de capa e Intercambiar manos solo se leen en la capa base. En la capa 1 este botón no hará nada.',
      },
    })
  }
  if (ctx.layer === 1 && ctx.baseIsLayerKey) {
    out.push({
      level: 'info',
      text: {
        en: 'On the base layer this button is your elevator to layer 1, so whatever you put here is never reached.',
        es: 'En la capa base este botón es tu ascensor a la capa 1, así que lo que pongas aquí nunca se alcanza.',
      },
    })
  }
  if (ctx.slot === 13 && a.kind === 'keys' && a.codes.length > 2) {
    out.push({
      level: 'warn',
      text: {
        en: 'The ♥ button fires on a short tap (< 350 ms) and only sends its first two codes.',
        es: 'El botón ♥ se dispara con un toque corto (< 350 ms) y solo envía sus dos primeros códigos.',
      },
    })
  } else if (ctx.slot === 13 && a.kind !== 'none') {
    out.push({
      level: 'info',
      text: {
        en: '♥ is also the power button: only quick taps (< 350 ms) send this; holding it powers the controller off.',
        es: '♥ también es el botón de encendido: solo los toques rápidos (< 350 ms) envían esto; mantenerlo apaga el mando.',
      },
    })
  }
  if (a.kind === 'keys' && a.codes.some(isMouse)) {
    out.push({
      level: 'info',
      text: {
        en: 'Mouse reports are sent over Bluetooth only (not over the USB cable).',
        es: 'El ratón solo se envía por Bluetooth (no por el cable USB).',
      },
    })
  }
  for (const m of missingRequiredArgs(a)) {
    out.push({
      level: 'warn',
      text: {
        en: `Missing “${m.label.en}”. Pick a key in the palette.`,
        es: `Falta «${m.label.es}». Elige una tecla en la paleta.`,
      },
    })
  }
  return out
}
