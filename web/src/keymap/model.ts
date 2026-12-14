import { useMemo } from 'react'
import { BUTTONS, type ButtonId } from '../lib/buttons'
import { decode } from '../lib/actions'
import { readSlot, resolveSlot, sameSlot, isCustomEnabled, type LayerIndex, type Slot4, type SlotSource } from '../lib/record'
import { useStore } from '../state/store'

export interface ButtonState {
  id: ButtonId
  slot: number
  keys: Slot4
  source: SlotSource
  editable: boolean
  dirty: boolean
  /** Layer-0 key of this button is a layer switch (so its layer-1 slot is never read). */
  elevator: boolean
}

export const LAYER_META: Record<LayerIndex, { name: { en: string; es: string }; short: { en: string; es: string }; builtin: boolean }> = {
  0: { name: { en: 'Normal', es: 'Normal' }, short: { en: 'Normal', es: 'Normal' }, builtin: false },
  1: { name: { en: 'Fn', es: 'Fn' }, short: { en: 'Fn', es: 'Fn' }, builtin: false },
  2: { name: { en: 'Mouse', es: 'Ratón' }, short: { en: 'Mouse', es: 'Ratón' }, builtin: true },
  3: { name: { en: 'Smart home', es: 'Domótica' }, short: { en: 'Home', es: 'Domótica' }, builtin: true },
}

const ELEVATOR_CODES = new Set([0xf0, 0xf1, 0xf2])

export function computeStates(record: Uint8Array, flash: Uint8Array | null, layer: LayerIndex): Record<ButtonId, ButtonState> {
  const out = {} as Record<ButtonId, ButtonState>
  for (const b of BUTTONS) {
    const r = resolveSlot(record, layer, b.slot)
    const editable = layer === 0 || layer === 1
    let dirty = false
    if (flash && editable) {
      const cur = readSlot(record, layer as 0 | 1, b.slot)
      const was = readSlot(flash, layer as 0 | 1, b.slot)
      dirty = !sameSlot(cur, was) && (isCustomEnabled(record) || isCustomEnabled(flash))
    }
    const l0 = resolveSlot(record, 0, b.slot).keys
    out[b.id] = {
      id: b.id,
      slot: b.slot,
      keys: r.keys,
      source: r.source,
      editable,
      dirty,
      elevator: ELEVATOR_CODES.has(l0[0]),
    }
  }
  return out
}

export function useButtonStates(layer?: LayerIndex) {
  const record = useStore((s) => s.record)
  const flash = useStore((s) => s.deviceFlash)
  const cur = useStore((s) => s.layer)
  const L = layer ?? cur
  return useMemo(() => computeStates(record, flash, L), [record, flash, L])
}

export interface Reach {
  id: ButtonId
  how: 'hold' | 'toggle' | 'tap-hold' | 'next' | 'lock'
  layer: 1 | 2
}

/** Which base-layer buttons lead to which layer — the building's elevators. */
export function elevators(record: Uint8Array): Reach[] {
  const out: Reach[] = []
  for (const b of BUTTONS) {
    const a = decode(resolveSlot(record, 0, b.slot).keys)
    if (a.kind === 'layer') {
      if (a.code === 0xf0) out.push({ id: b.id, how: 'hold', layer: 1 })
      if (a.code === 0xf1) out.push({ id: b.id, how: 'toggle', layer: 1 })
      if (a.code === 0xf9) out.push({ id: b.id, how: 'next', layer: 1 })
      if (a.code === 0xf4) out.push({ id: b.id, how: 'hold', layer: 2 })
      if (a.code === 0xf5) out.push({ id: b.id, how: 'toggle', layer: 2 })
    } else if (a.kind === 'layerTap') {
      out.push({ id: b.id, how: 'tap-hold', layer: 1 })
    }
  }
  return out
}

export function layerStats(record: Uint8Array, layer: LayerIndex) {
  let mapped = 0
  let through = 0
  for (const b of BUTTONS) {
    const r = resolveSlot(record, layer, b.slot)
    if (r.source === 'fallthrough') through++
    else if (r.keys.some((k) => k !== 0)) mapped++
  }
  return { mapped, through }
}
