/**
 * Physical buttons of the 8BitDo Micro and their `record_micro` slot indices.
 * Slot numbers, factory defaults and the Swap-Hands mirror table are taken verbatim
 * from `firmware/src/engine.rs` and `src/protocol.rs`.
 */

export type ButtonId =
  | 'A' | 'B' | 'X' | 'Y'
  | 'L' | 'R' | 'L2' | 'R2'
  | 'Minus' | 'Plus' | 'Star' | 'Heart'
  | 'Up' | 'Down' | 'Left' | 'Right'

export type ButtonGroup = 'shoulderL' | 'shoulderR' | 'dpad' | 'face' | 'center'

export interface PhysicalButton {
  /** Serialized name used by the Rust CLI profile JSON (`serde` enum variant). */
  id: ButtonId
  /** Index inside `record_micro` (`0x0C + slot * 4` for layer 0). */
  slot: number
  /** Legend printed on the device. */
  legend: string
  name: { en: string; es: string }
  group: ButtonGroup
  /** USB HID code used by stock firmware when no custom map is enabled. */
  factory: number
}

export const BUTTONS: readonly PhysicalButton[] = [
  { id: 'L2', slot: 6, legend: 'L2', name: { en: 'Left trigger L2', es: 'Gatillo L2' }, group: 'shoulderL', factory: 0x0f },
  { id: 'L', slot: 4, legend: 'L', name: { en: 'Left bumper L', es: 'Botón superior L' }, group: 'shoulderL', factory: 0x0e },
  { id: 'R2', slot: 7, legend: 'R2', name: { en: 'Right trigger R2', es: 'Gatillo R2' }, group: 'shoulderR', factory: 0x15 },
  { id: 'R', slot: 5, legend: 'R', name: { en: 'Right bumper R', es: 'Botón superior R' }, group: 'shoulderR', factory: 0x10 },
  { id: 'Up', slot: 14, legend: '▲', name: { en: 'D-pad up', es: 'Cruceta arriba' }, group: 'dpad', factory: 0x06 },
  { id: 'Left', slot: 16, legend: '◀', name: { en: 'D-pad left', es: 'Cruceta izquierda' }, group: 'dpad', factory: 0x08 },
  { id: 'Right', slot: 17, legend: '▶', name: { en: 'D-pad right', es: 'Cruceta derecha' }, group: 'dpad', factory: 0x09 },
  { id: 'Down', slot: 15, legend: '▼', name: { en: 'D-pad down', es: 'Cruceta abajo' }, group: 'dpad', factory: 0x07 },
  { id: 'X', slot: 2, legend: 'X', name: { en: 'Face button X', es: 'Botón X' }, group: 'face', factory: 0x0b },
  { id: 'Y', slot: 3, legend: 'Y', name: { en: 'Face button Y', es: 'Botón Y' }, group: 'face', factory: 0x0c },
  { id: 'A', slot: 0, legend: 'A', name: { en: 'Face button A', es: 'Botón A' }, group: 'face', factory: 0x0a },
  { id: 'B', slot: 1, legend: 'B', name: { en: 'Face button B', es: 'Botón B' }, group: 'face', factory: 0x0d },
  { id: 'Minus', slot: 10, legend: '−', name: { en: 'Minus (select)', es: 'Menos (select)' }, group: 'center', factory: 0x11 },
  { id: 'Plus', slot: 11, legend: '+', name: { en: 'Plus (start)', es: 'Más (start)' }, group: 'center', factory: 0x12 },
  { id: 'Star', slot: 12, legend: '★', name: { en: 'Star', es: 'Estrella' }, group: 'center', factory: 0x00 },
  { id: 'Heart', slot: 13, legend: '♥', name: { en: 'Heart (power)', es: 'Corazón (encendido)' }, group: 'center', factory: 0x16 },
]

export const BUTTON_BY_ID: Record<ButtonId, PhysicalButton> = Object.fromEntries(
  BUTTONS.map((b) => [b.id, b]),
) as Record<ButtonId, PhysicalButton>

export const BUTTON_BY_SLOT: Record<number, PhysicalButton> = Object.fromEntries(
  BUTTONS.map((b) => [b.slot, b]),
)

/** Slots that exist in `record_micro` but have no physical button on the Micro. */
export const UNUSED_SLOTS = [8, 9, 18, 19] as const

export const GROUP_ORDER: readonly ButtonGroup[] = ['shoulderL', 'dpad', 'shoulderR', 'face', 'center']

export const GROUP_LABEL: Record<ButtonGroup, { en: string; es: string }> = {
  shoulderL: { en: 'Left shoulder', es: 'Hombro izq.' },
  shoulderR: { en: 'Right shoulder', es: 'Hombro der.' },
  dpad: { en: 'D-pad', es: 'Cruceta' },
  face: { en: 'Face buttons', es: 'Botones' },
  center: { en: 'Center', es: 'Centro' },
}

export function buttonsInGroup(group: ButtonGroup): PhysicalButton[] {
  return BUTTONS.filter((b) => b.group === group)
}

/** Swap-Hands mirror table (`mirror_slot` in engine.rs). */
export function mirrorSlot(slot: number): number {
  switch (slot) {
    case 14: return 2
    case 2: return 14
    case 15: return 1
    case 1: return 15
    case 16: return 3
    case 3: return 16
    case 17: return 0
    case 0: return 17
    case 4: return 5
    case 5: return 4
    case 6: return 7
    case 7: return 6
    case 10: return 11
    case 11: return 10
    default: return slot
  }
}

/** Order used to walk buttons with the keyboard (spatial, left → right). */
export const SPATIAL_ORDER: readonly ButtonId[] = [
  'L2', 'L', 'Up', 'Left', 'Right', 'Down', 'Minus', 'Star', 'Plus', 'Heart', 'X', 'Y', 'A', 'B', 'R', 'R2',
]
