/**
 * Editing verbs shared by the palette, the inspector and keyboard shortcuts.
 * Everything goes through `assignSlot`, so history, live sync and dirty tracking stay consistent.
 */
import { CONSTRUCTOR_ARGS, applyPaletteCode, argAccepts, decode, isConstructor, nextEmptyArg } from '../lib/actions'
import { BUTTON_BY_ID } from '../lib/buttons'
import { keyDef } from '../lib/keycodes'
import { readExtraSlot, readSlot, resolveSlot, type Slot4 } from '../lib/record'
import { assignSlot, toast, useStore } from '../state/store'

const tr = (en: string, es: string) => (useStore.getState().lang === 'es' ? es : en)

/** Raw bytes being edited for the selected button (factory-aware on layer 0). */
export function editSlot(): Slot4 | null {
  const { selected, layer, record, extraLayers } = useStore.getState()
  if (!selected) return null
  const slot = BUTTON_BY_ID[selected].slot
  if (layer >= 2) return readExtraSlot(extraLayers, layer as 2 | 3, slot)
  return layer === 1 ? readSlot(record, 1, slot) : resolveSlot(record, 0, slot).keys
}

export function assignSelected(keys: Slot4) {
  const { selected, layer } = useStore.getState()
  if (!selected) return
  assignSlot(layer, BUTTON_BY_ID[selected].slot, keys)
}

export type ApplyResult = 'ok' | 'no-selection' | 'builtin' | 'rejected' | 'base-only'

/** One palette click. Fills the targeted constructor argument, or applies 1-click replacement. */
export function applyCode(code: number): ApplyResult {
  const st = useStore.getState()
  if (!st.selected) {
    toast({ kind: 'info', title: tr('Pick a button first', 'Primero elige un botón'), body: tr('Click a button on the drawing, then choose what it does.', 'Haz clic en un botón del dibujo y luego elige qué hace.') }, 2600)
    return 'no-selection'
  }
  const cur = editSlot()!
  const a = decode(cur)
  if (st.argTarget != null && isConstructor(a)) {
    const spec = CONSTRUCTOR_ARGS[a.kind].find((x) => x.index === st.argTarget)
    if (!spec || !argAccepts(spec, code)) return 'rejected'
    const next = [...cur] as Slot4
    next[spec.index] = code
    assignSelected(next)
    const after = CONSTRUCTOR_ARGS[a.kind].find((x) => x.index > spec.index && next[x.index] === 0)
    useStore.setState({ argTarget: after ? after.index : null })
    return 'ok'
  }
  if (st.layer >= 1 && keyDef(code)?.baseOnly) return 'base-only'
  const next = applyPaletteCode(cur, code)
  assignSelected(next)
  const na = decode(next)
  useStore.setState({ argTarget: isConstructor(na) ? nextEmptyArg(next, na.kind) : null })
  return 'ok'
}

/** Clear the selected button: transparent on layer 1, "nothing" on layer 0. */
export function clearSelected() {
  assignSelected([0, 0, 0, 0])
  useStore.setState({ argTarget: null })
}
