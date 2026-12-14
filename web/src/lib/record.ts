/**
 * `record_micro` — the 180-byte K-Mode configuration block (see docs/Protocol.md §4 and §8).
 *
 *   0x03        disable_sleep
 *   0x04..0x0B  flag + map_flag (0x20200911 LE) — custom layer 0 enabled
 *   0x0C..0x5B  layer 0: 20 slots × 4 bytes
 *   0x58        stealth_led (reuses unused slot 19, byte 0)
 *   0x5C..0x63  layer 1 flags
 *   0x64..0xB3  layer 1: 20 slots × 4 bytes (all-zero slot = transparent)
 */

import { BUTTONS, BUTTON_BY_SLOT } from './buttons'

export const RECORD_SIZE = 180
export const FLAG_BYTES = [0x11, 0x09, 0x20, 0x20] as const
export const OFF_DISABLE_SLEEP = 0x03
export const OFF_FLAG = 0x04
export const OFF_MAP_FLAG = 0x08
export const OFF_LAYER0 = 0x0c
export const OFF_STEALTH = 0x58
export const OFF_L1_FLAG = 0x5c
export const OFF_LAYER1 = 0x64

export type Slot4 = [number, number, number, number]
export type LayerIndex = 0 | 1 | 2 | 3
export type EditableLayer = LayerIndex
export type ExtraLayers = [Uint8Array, Uint8Array]

export const EXTRA_LAYER_SIZE = 80
export const EXTRA_LAYER_COUNT = 2

export function emptyExtraLayers(): ExtraLayers {
  return [new Uint8Array(EXTRA_LAYER_SIZE), new Uint8Array(EXTRA_LAYER_SIZE)]
}

export function readExtraSlot(extra: ExtraLayers, layer: 2 | 3, slot: number): Slot4 {
  const buf = extra[layer - 2]
  const o = slot * 4
  return [buf[o], buf[o + 1], buf[o + 2], buf[o + 3]]
}

export function writeExtraSlot(extra: ExtraLayers, layer: 2 | 3, slot: number, keys: readonly number[]): ExtraLayers {
  const next: ExtraLayers = [extra[0].slice(), extra[1].slice()]
  const buf = next[layer - 2]
  const o = slot * 4
  for (let i = 0; i < 4; i++) buf[o + i] = keys[i] ?? 0
  return next
}

export function emptyRecord(): Uint8Array {
  return new Uint8Array(RECORD_SIZE)
}

export function slotOffset(layer: 0 | 1, slot: number): number {
  return (layer === 1 ? OFF_LAYER1 : OFF_LAYER0) + slot * 4
}

function hasFlag(rec: Uint8Array, off: number): boolean {
  return FLAG_BYTES.every((b, i) => rec[off + i] === b)
}
function writeFlag(rec: Uint8Array, off: number) {
  FLAG_BYTES.forEach((b, i) => (rec[off + i] = b))
}

export function isCustomEnabled(rec: Uint8Array): boolean {
  return hasFlag(rec, OFF_FLAG)
}
export function isLayer1Enabled(rec: Uint8Array): boolean {
  return hasFlag(rec, OFF_L1_FLAG)
}

export function readSlot(rec: Uint8Array, layer: 0 | 1, slot: number): Slot4 {
  const o = slotOffset(layer, slot)
  return [rec[o], rec[o + 1], rec[o + 2], rec[o + 3]]
}

export function isZero(s: readonly number[]): boolean {
  return s.every((b) => b === 0)
}

export function sameSlot(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i])
}

/**
 * When the controller is still on the factory map (flag not set), the firmware ignores
 * the slot bytes and uses its built-in table. Before the first edit we copy that table
 * into layer 0 and set the flags, so the rest of the buttons keep their defaults.
 */
export function materializeFactory(rec: Uint8Array): Uint8Array {
  if (isCustomEnabled(rec)) return rec
  const out = rec.slice()
  writeFlag(out, OFF_FLAG)
  writeFlag(out, OFF_MAP_FLAG)
  for (const b of BUTTONS) {
    const o = slotOffset(0, b.slot)
    out[o] = b.factory
    out[o + 1] = 0
    out[o + 2] = 0
    out[o + 3] = 0
  }
  return out
}

/** Mirrors firmware `VIA_CMD_SET_BTN` semantics for Layer 0 & 1 (flags are always (re)written). */
export function writeSlot(rec: Uint8Array, layer: 0 | 1, slot: number, keys: readonly number[]): Uint8Array {
  const out = materializeFactory(rec).slice()
  writeFlag(out, OFF_FLAG)
  writeFlag(out, OFF_MAP_FLAG)
  if (layer === 1) {
    writeFlag(out, OFF_L1_FLAG)
    writeFlag(out, OFF_L1_FLAG + 4)
  }
  const o = slotOffset(layer, slot)
  for (let i = 0; i < 4; i++) out[o + i] = keys[i] ?? 0
  return out
}

export function getDisableSleep(rec: Uint8Array): boolean {
  return rec[OFF_DISABLE_SLEEP] !== 0
}
export function getStealthLed(rec: Uint8Array): boolean {
  return rec[OFF_STEALTH] !== 0
}
export function setByte(rec: Uint8Array, off: number, value: number): Uint8Array {
  const out = rec.slice()
  out[off] = value & 0xff
  return out
}

// ---------------------------------------------------------------------------
// Built-in layers (engine.rs `builtin_mouse_layer_slot`, `builtin_smarthome_layer_slot`)
// ---------------------------------------------------------------------------

export function builtinMouseSlot(slot: number): Slot4 {
  switch (slot) {
    case 14: return [0xd0, 0, 0, 0]
    case 15: return [0xd1, 0, 0, 0]
    case 16: return [0xd2, 0, 0, 0]
    case 17: return [0xd3, 0, 0, 0]
    case 0: return [0xd5, 0, 0, 0]
    case 1: return [0xd6, 0, 0, 0]
    case 2: return [0xd8, 0, 0, 0]
    case 3: return [0xd9, 0, 0, 0]
    case 4: return [0xd5, 0, 0, 0]
    case 5: return [0xd6, 0, 0, 0]
    case 6: return [0xdc, 0, 0, 0]
    case 7: return [0xdd, 0, 0, 0]
    case 10: return [0xda, 0, 0, 0]
    case 11: return [0xdb, 0, 0, 0]
    case 12: return [0xd7, 0, 0, 0]
    default: return [0, 0, 0, 0]
  }
}

/** Smart-home triggers: Ctrl+Shift+Alt+F13..F20 (caught by `smarthome/bridge.py`). */
export const SMART_HOME_SLOTS: readonly { slot: number; fkey: number }[] = [
  { slot: 0, fkey: 0x68 },
  { slot: 1, fkey: 0x69 },
  { slot: 2, fkey: 0x6a },
  { slot: 3, fkey: 0x6b },
  { slot: 14, fkey: 0x6c },
  { slot: 15, fkey: 0x6d },
  { slot: 16, fkey: 0x6e },
  { slot: 17, fkey: 0x6f },
]

export function builtinSmartHomeSlot(slot: number): Slot4 {
  const hit = SMART_HOME_SLOTS.find((s) => s.slot === slot)
  return hit ? [0xe0, 0xe1, 0xe2, hit.fkey] : [0, 0, 0, 0]
}

export type SlotSource = 'layer0' | 'layer1' | 'layer2' | 'layer3' | 'fallthrough' | 'builtin' | 'factory'

export interface ResolvedSlot {
  keys: Slot4
  source: SlotSource
}

/** Exactly mirrors `read_slot_keys_with_extra` in engine.rs, plus where the value came from. */
export function resolveSlot(rec: Uint8Array, layer: LayerIndex, slot: number, extra?: ExtraLayers | null): ResolvedSlot {
  if ((layer === 2 || layer === 3) && extra) {
    const k = readExtraSlot(extra, layer, slot)
    if (!isZero(k)) return { keys: k, source: layer === 2 ? 'layer2' : 'layer3' }
  }
  if (!isCustomEnabled(rec)) {
    const b = BUTTON_BY_SLOT[slot]
    return { keys: [b?.factory ?? 0, 0, 0, 0], source: layer === 0 ? 'factory' : 'fallthrough' }
  }
  if (layer === 1 && isLayer1Enabled(rec)) {
    const k = readSlot(rec, 1, slot)
    if (!isZero(k)) return { keys: k, source: 'layer1' }
  }
  return { keys: readSlot(rec, 0, slot), source: layer === 0 ? 'layer0' : 'fallthrough' }
}

/** Factory default record (custom map disabled). */
export function factoryRecord(): Uint8Array {
  return emptyRecord()
}

/** Byte-level description of the 180-byte map, used by the memory map view. */
export type RegionKind = 'reserved' | 'sleep' | 'flag' | 'layer0' | 'unused' | 'stealth' | 'l1flag' | 'layer1'

export function regionOf(offset: number): { kind: RegionKind; slot?: number; layer?: 0 | 1 } {
  if (offset < 3) return { kind: 'reserved' }
  if (offset === OFF_DISABLE_SLEEP) return { kind: 'sleep' }
  if (offset < OFF_LAYER0) return { kind: 'flag' }
  if (offset === OFF_STEALTH) return { kind: 'stealth' }
  if (offset < OFF_L1_FLAG) {
    const slot = Math.floor((offset - OFF_LAYER0) / 4)
    return BUTTON_BY_SLOT[slot] ? { kind: 'layer0', slot, layer: 0 } : { kind: 'unused', slot, layer: 0 }
  }
  if (offset < OFF_LAYER1) return { kind: 'l1flag' }
  const slot = Math.floor((offset - OFF_LAYER1) / 4)
  return BUTTON_BY_SLOT[slot] ? { kind: 'layer1', slot, layer: 1 } : { kind: 'unused', slot, layer: 1 }
}

export function diffRanges(a: Uint8Array, b: Uint8Array, maxLen = 24, mergeGap = 2): { offset: number; length: number }[] {
  const out: { offset: number; length: number }[] = []
  let i = 0
  const n = Math.min(a.length, b.length)
  while (i < n) {
    if (a[i] === b[i]) {
      i++
      continue
    }
    const start = i
    let end = i
    let j = i + 1
    while (j < n && j - start < maxLen) {
      if (a[j] !== b[j]) end = j
      else if (j - end > mergeGap) break
      j++
    }
    out.push({ offset: start, length: end - start + 1 })
    i = end + 1
  }
  return out
}

export function equalBytes(a: Uint8Array | null | undefined, b: Uint8Array | null | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}
