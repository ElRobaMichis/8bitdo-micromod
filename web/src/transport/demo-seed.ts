import { encodeMacro, stepId, MACRO_COUNT, MACRO_SLOT_SIZE, type MacroStep } from '../lib/macro'
import { PRESETS, presetRecord } from '../lib/presets'
import { writeSlot } from '../lib/record'
import type { SimFlash } from './sim'

type StepInput = MacroStep extends unknown ? (MacroStep extends infer T ? (T extends MacroStep ? Omit<T, 'id'> : never) : never) : never
const s = (step: StepInput): MacroStep => ({ id: stepId(), ...step }) as MacroStep

export const DEMO_MACROS: { name: string; steps: MacroStep[] }[] = [
  {
    name: 'Notepad hello',
    steps: [
      s({ t: 'tap', mods: 0x08, key: 0x00 }),
      s({ t: 'delay', ms: 450 }),
      s({ t: 'text', text: 'notepad' }),
      s({ t: 'tap', mods: 0x00, key: 0x28 }),
      s({ t: 'delay', ms: 700 }),
      s({ t: 'text', text: 'Hello from a tiny controller!' }),
    ],
  },
  {
    name: 'Snip region',
    steps: [s({ t: 'tap', mods: 0x0a, key: 0x16 })],
  },
  {
    name: 'Email sign-off',
    steps: [s({ t: 'text', text: 'Best regards,\nSent from my Micro' })],
  },
  {
    name: 'git status',
    steps: [s({ t: 'tap', mods: 0x01, key: 0x35 }), s({ t: 'delay', ms: 300 }), s({ t: 'text', text: 'git status\n' })],
  },
]

export const DEMO_MACRO_NAMES = Array.from({ length: MACRO_COUNT }, (_, i) => DEMO_MACROS[i]?.name ?? '')

export function demoSeed(): SimFlash {
  const base = PRESETS.find((p) => p.id === 'qmk-demo')!
  let rec = presetRecord(base)
  rec = writeSlot(rec, 0, 13, [0xc4, 0, 0, 0]) // ♥ → M0 Notepad hello
  rec = writeSlot(rec, 1, 13, [0xc5, 0, 0, 0]) // layer 1 ♥ → M1 Snip
  rec = writeSlot(rec, 1, 6, [0xe0, 0xe1, 0x17, 0]) // layer 1 L2 → Ctrl+Shift+T (unreachable: L2 is MO(1))
  const macros = Array.from({ length: MACRO_COUNT }, (_, i) =>
    DEMO_MACROS[i] ? encodeMacro(DEMO_MACROS[i].steps).bytes : new Uint8Array(MACRO_SLOT_SIZE),
  )
  return { record: rec, macros }
}
