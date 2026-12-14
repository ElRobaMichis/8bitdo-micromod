/**
 * Profile JSON — 100% compatible with the Rust CLI `MicroProfile`
 * (`cargo run -- read -o p.json` / `cargo run -- write -i p.json`).
 * Extra fields (`macros`, `micromod_ui`) are ignored by the CLI's serde.
 */

import { BUTTONS, type ButtonId } from './buttons'
import { codeToName, nameToCode } from './keycodes'
import {
  FLAG_BYTES,
  OFF_DISABLE_SLEEP,
  OFF_FLAG,
  OFF_L1_FLAG,
  OFF_MAP_FLAG,
  OFF_STEALTH,
  RECORD_SIZE,
  isCustomEnabled,
  isLayer1Enabled,
  isZero,
  readSlot,
  slotOffset,
} from './record'
import { MACRO_COUNT, MACRO_SLOT_SIZE } from './macro'

export interface MicroProfileJson {
  name: string
  disable_sleep: boolean
  stealth_led?: boolean
  custom_enabled: boolean
  buttons: Partial<Record<ButtonId, string[]>>
  layer1?: Partial<Record<ButtonId, string[]>>
  macros?: { name?: string; hex: string }[]
  micromod_ui?: { version: 1; exported_at: string }
}

function slotToNames(s: readonly number[]): string[] {
  let last = -1
  s.forEach((b, i) => {
    if (b !== 0) last = i
  })
  return s.slice(0, last + 1).map((b) => codeToName(b))
}

export function toHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}
export function fromHex(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-f]/gi, '')
  const out = new Uint8Array(Math.floor(clean.length / 2))
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  return out
}

export function exportProfile(
  name: string,
  rec: Uint8Array,
  macros?: Uint8Array[],
  macroNames?: string[],
): MicroProfileJson {
  const custom = isCustomEnabled(rec)
  const buttons: Partial<Record<ButtonId, string[]>> = {}
  const layer1: Partial<Record<ButtonId, string[]>> = {}
  for (const b of BUTTONS) {
    buttons[b.id] = custom ? slotToNames(readSlot(rec, 0, b.slot)) : [codeToName(b.factory)].filter((n) => n !== 'None')
    if (isLayer1Enabled(rec)) {
      const s = readSlot(rec, 1, b.slot)
      if (!isZero(s)) layer1[b.id] = slotToNames(s)
    }
  }
  const json: MicroProfileJson = {
    name,
    disable_sleep: rec[OFF_DISABLE_SLEEP] !== 0,
    stealth_led: rec[OFF_STEALTH] !== 0,
    custom_enabled: custom,
    buttons,
    layer1,
  }
  if (macros) {
    json.macros = macros.map((m, i) => ({ name: macroNames?.[i] || undefined, hex: toHex(trimMacro(m)) }))
  }
  json.micromod_ui = { version: 1, exported_at: new Date().toISOString() }
  return json
}

function trimMacro(m: Uint8Array): Uint8Array {
  let end = 0
  while (end < m.length && m[end] !== 0) {
    const op = m[end]
    if (op === 1) end += 2 + m[end + 1]
    else if (op === 2 || op === 3) end += 3
    else break
  }
  return m.slice(0, Math.min(end + 1, m.length))
}

export interface ImportResult {
  name: string
  record: Uint8Array
  macros?: Uint8Array[]
  macroNames?: string[]
  errors: string[]
}

export function importProfile(input: unknown): ImportResult {
  const errors: string[] = []
  if (!input || typeof input !== 'object') throw new Error('Not a JSON object')
  const p = input as Partial<MicroProfileJson>
  if (typeof p.buttons !== 'object' || p.buttons === null) throw new Error('Missing "buttons" map — is this a MicroMod / 8BitDo Micro profile?')
  const rec = new Uint8Array(RECORD_SIZE)
  rec[OFF_DISABLE_SLEEP] = p.disable_sleep ? 1 : 0
  const custom = p.custom_enabled !== false
  if (custom) {
    FLAG_BYTES.forEach((b, i) => {
      rec[OFF_FLAG + i] = b
      rec[OFF_MAP_FLAG + i] = b
    })
    const write = (layer: 0 | 1, map: Partial<Record<string, string[]>>) => {
      for (const [btnName, names] of Object.entries(map)) {
        const btn = BUTTONS.find((b) => b.id.toLowerCase() === btnName.toLowerCase())
        if (!btn) {
          errors.push(`Unknown button "${btnName}"`)
          continue
        }
        if (!Array.isArray(names)) continue
        if (names.length > 4) errors.push(`${btn.id}: ${names.length} keys (max 4), extra ignored`)
        const base = slotOffset(layer, btn.slot)
        names.slice(0, 4).forEach((n, i) => {
          const code = nameToCode(String(n))
          if (code === undefined) errors.push(`${btn.id}: unknown key "${n}"`)
          else rec[base + i] = code
        })
      }
    }
    write(0, p.buttons as Record<string, string[]>)
    if (p.layer1 && Object.keys(p.layer1).length > 0) {
      FLAG_BYTES.forEach((b, i) => {
        rec[OFF_L1_FLAG + i] = b
        rec[OFF_L1_FLAG + 4 + i] = b
      })
      write(1, p.layer1 as Record<string, string[]>)
    }
  }
  // stealth byte lives inside unused slot 19 — write it last so it always wins.
  rec[OFF_STEALTH] = p.stealth_led ? 1 : 0

  let macros: Uint8Array[] | undefined
  let macroNames: string[] | undefined
  if (Array.isArray(p.macros)) {
    macros = []
    macroNames = []
    for (let i = 0; i < MACRO_COUNT; i++) {
      const m = p.macros[i]
      const bytes = new Uint8Array(MACRO_SLOT_SIZE)
      if (m && typeof m.hex === 'string') bytes.set(fromHex(m.hex).slice(0, MACRO_SLOT_SIZE))
      macros.push(bytes)
      macroNames.push(m?.name ?? '')
    }
  }
  return { name: typeof p.name === 'string' ? p.name : 'Imported profile', record: rec, macros, macroNames, errors }
}
