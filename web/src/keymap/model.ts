import { useMemo } from 'react'
import { BUTTONS, type ButtonId } from '../lib/buttons'
import { decode } from '../lib/actions'
import { readExtraSlot, readSlot, resolveSlot, sameSlot, isCustomEnabled, type ExtraLayers, type LayerIndex, type Slot4, type SlotSource } from '../lib/record'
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
  1: { name: { en: 'Layer 1', es: 'Capa 1' }, short: { en: 'L1', es: 'C1' }, builtin: false },
  2: { name: { en: 'Layer 2', es: 'Capa 2' }, short: { en: 'L2', es: 'C2' }, builtin: false },
  3: { name: { en: 'Layer 3', es: 'Capa 3' }, short: { en: 'L3', es: 'C3' }, builtin: false },
}

const ELEVATOR_CODES = new Set([0xf0, 0xf1, 0xf2, 0xf4, 0xf5, 0xee, 0xef])

export function computeStates(
  record: Uint8Array,
  flash: Uint8Array | null,
  layer: LayerIndex,
  extra?: ExtraLayers | null,
  extraFlash?: ExtraLayers | null,
): Record<ButtonId, ButtonState> {
  const out = {} as Record<ButtonId, ButtonState>
  for (const b of BUTTONS) {
    const r = resolveSlot(record, layer, b.slot, extra)
    const editable = true
    let dirty = false
    if (layer <= 1 && flash) {
      const cur = readSlot(record, layer as 0 | 1, b.slot)
      const was = readSlot(flash, layer as 0 | 1, b.slot)
      dirty = !sameSlot(cur, was) && (isCustomEnabled(record) || isCustomEnabled(flash))
    } else if (layer >= 2 && extra && extraFlash) {
      const cur = readExtraSlot(extra, layer as 2 | 3, b.slot)
      const was = readExtraSlot(extraFlash, layer as 2 | 3, b.slot)
      dirty = !sameSlot(cur, was)
    }
    const l0 = resolveSlot(record, 0, b.slot, extra).keys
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
  const extra = useStore((s) => s.extraLayers)
  const extraFlash = useStore((s) => s.extraFlash)
  const cur = useStore((s) => s.layer)
  const L = layer ?? cur
  return useMemo(() => computeStates(record, flash, L, extra, extraFlash), [record, flash, L, extra, extraFlash])
}

export interface Reach {
  id: ButtonId
  how: 'hold' | 'toggle' | 'tap-hold' | 'next' | 'lock'
  layer: 1 | 2 | 3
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
      if (a.code === 0xee) out.push({ id: b.id, how: 'hold', layer: 3 })
      if (a.code === 0xef) out.push({ id: b.id, how: 'toggle', layer: 3 })
    } else if (a.kind === 'layerTap') {
      out.push({ id: b.id, how: 'tap-hold', layer: 1 })
    }
  }
  return out
}

export function layerStats(record: Uint8Array, layer: LayerIndex, extra?: ExtraLayers | null) {
  let mapped = 0
  let through = 0
  for (const b of BUTTONS) {
    const r = resolveSlot(record, layer, b.slot, extra)
    if (r.source === 'fallthrough') through++
    else if (r.keys.some((k) => k !== 0)) mapped++
  }
  return { mapped, through }
}
