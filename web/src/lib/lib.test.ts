import { describe, expect, it } from 'vitest'
import { applyPaletteCode, decode, encode, slotWarnings, toggleModifier } from './actions'
import { crc16Modbus } from './crc16'
import { kineticState, kineticTick, toPxPerSecond } from './kinetic'
import { codeToName, KEYCODES, nameToCode } from './keycodes'
import { decodeMacro, encodeMacro, stepId, totalBytes, unsupportedChars } from './macro'
import { PRESETS, presetRecord } from './presets'
import { exportProfile, importProfile } from './profile'
import { diffRanges, emptyExtraLayers, emptyRecord, isCustomEnabled, materializeFactory, readSlot, resolveSlot, writeExtraSlot, writeSlot } from './record'
import { viaHandle } from '../transport/sim'
import { buildPacket } from '../transport/ble'

describe('crc16', () => {
  it('matches live hardware vectors (docs/Protocol.md)', () => {
    expect(crc16Modbus([0x68, 0, 0, 0])).toBe(0x441c)
    expect(crc16Modbus(new Array(45).fill(0))).toBe(0xcf30)
    expect(crc16Modbus([0, 0, 0, 0])).toBe(0x2400)
    expect(crc16Modbus([0])).toBe(0x40bf)
  })
})

describe('keycodes', () => {
  it('every canonical name round-trips through the CLI parser', () => {
    for (const k of KEYCODES) {
      expect(nameToCode(codeToName(k.code)), k.name).toBe(k.code)
    }
  })
  it('accepts CLI aliases used by presets.rs', () => {
    expect(nameToCode('Play/Pause')).toBe(0xc2)
    expect(nameToCode('AC Home')).toBe(0xd4)
    expect(nameToCode('mo(1)')).toBe(0xf0)
    expect(nameToCode('0x80')).toBe(0x80)
  })
})

describe('record', () => {
  it('materializes factory defaults before the first edit', () => {
    const rec = emptyRecord()
    expect(isCustomEnabled(rec)).toBe(false)
    expect(resolveSlot(rec, 0, 0).keys[0]).toBe(0x0a) // A → G
    const edited = writeSlot(rec, 0, 0, [0x2c, 0, 0, 0])
    expect(isCustomEnabled(edited)).toBe(true)
    expect(readSlot(edited, 0, 0)).toEqual([0x2c, 0, 0, 0])
    expect(readSlot(edited, 0, 1)).toEqual([0x0d, 0, 0, 0]) // B keeps J
    expect(materializeFactory(edited)).toBe(edited)
  })
  it('layers 1, 2, and 3 fall through when empty and override when bound', () => {
    let rec = writeSlot(emptyRecord(), 0, 0, [0x04, 0, 0, 0])
    let extra = emptyExtraLayers()
    expect(resolveSlot(rec, 1, 0, extra)).toEqual({ keys: [0x04, 0, 0, 0], source: 'fallthrough' })
    expect(resolveSlot(rec, 2, 0, extra)).toEqual({ keys: [0x04, 0, 0, 0], source: 'fallthrough' })
    expect(resolveSlot(rec, 3, 0, extra)).toEqual({ keys: [0x04, 0, 0, 0], source: 'fallthrough' })
    rec = writeSlot(rec, 1, 0, [0x05, 0, 0, 0])
    expect(resolveSlot(rec, 1, 0, extra).source).toBe('layer1')
    extra = writeExtraSlot(extra, 2, 0, [0xd5, 0, 0, 0])
    extra = writeExtraSlot(extra, 3, 0, [0xe0, 0xe1, 0xe2, 0x68])
    expect(resolveSlot(rec, 2, 0, extra)).toEqual({ keys: [0xd5, 0, 0, 0], source: 'layer2' })
    expect(resolveSlot(rec, 3, 0, extra)).toEqual({ keys: [0xe0, 0xe1, 0xe2, 0x68], source: 'layer3' })
    expect(resolveSlot(rec, 3, 4, extra).source).toBe('fallthrough')
  })
  it('diffRanges coalesces nearby bytes and respects chunk size', () => {
    const a = new Uint8Array(180)
    const b = a.slice()
    b[10] = 1
    b[12] = 1
    b[100] = 1
    expect(diffRanges(a, b)).toEqual([
      { offset: 10, length: 3 },
      { offset: 100, length: 1 },
    ])
  })
})

describe('actions', () => {
  it('decodes constructors and round-trips', () => {
    const slots: number[][] = [[0xf3, 0xc2, 0xb5, 0xce], [0xf7, 0xe0, 0x29, 0], [0xf2, 0x2c, 0, 0], [0xe0, 0x1d, 0, 0], [0xc6, 0, 0, 0]]
    for (const s of slots) expect(encode(decode(s))).toEqual(s)
    expect(decode([0xf3, 1, 2, 3]).kind).toBe('tapDance')
  })
  it('implements 1-click replacement semantics', () => {
    expect(applyPaletteCode([0x0c, 0, 0, 0], 0xc4)).toEqual([0xc4, 0, 0, 0]) // I + macro → macro
    expect(applyPaletteCode([0x0c, 0, 0, 0], 0x05)).toEqual([0x05, 0, 0, 0]) // I + B → B
    expect(applyPaletteCode([0xe0, 0, 0, 0], 0x1d)).toEqual([0xe0, 0x1d, 0, 0]) // Ctrl + Z → chord
    expect(applyPaletteCode([0xe0, 0x1d, 0, 0], 0x06)).toEqual([0x06, 0, 0, 0]) // full chord + C → replace
    expect(toggleModifier([0x1d, 0, 0, 0], 0xe1)).toEqual([0xe1, 0x1d, 0, 0])
  })
  it('warns about layer keys on layer 1', () => {
    expect(slotWarnings([0xf0, 0, 0, 0], { layer: 1, slot: 0 }).length).toBe(1)
    expect(slotWarnings([0xf6, 0, 0, 0], { layer: 1, slot: 0 }).length).toBe(0)
  })
})

describe('macros', () => {
  const steps = [
    { id: stepId(), t: 'tap' as const, mods: 0x08, key: 0 },
    { id: stepId(), t: 'delay' as const, ms: 450 },
    { id: stepId(), t: 'text' as const, text: 'notepad' },
    { id: stepId(), t: 'tap' as const, mods: 0, key: 0x28 },
  ]
  it('encodes the example in docs/Keycodes.md byte-for-byte', () => {
    const { bytes, used } = encodeMacro(steps)
    expect([...bytes.slice(0, used + 1)]).toEqual([0x03, 0x08, 0x00, 0x02, 0xc2, 0x01, 0x01, 0x07, 110, 111, 116, 101, 112, 97, 100, 0x03, 0x00, 0x28, 0x00])
    expect(totalBytes(steps)).toBe(used)
  })
  it('decodes what it encodes and splits long text at 60 chars', () => {
    const long = [{ id: stepId(), t: 'text' as const, text: 'x'.repeat(100) }]
    const { bytes, used } = encodeMacro(long)
    expect(used).toBe(104)
    const back = decodeMacro(bytes)
    expect(back.steps).toHaveLength(1)
    expect(back.steps[0]).toMatchObject({ t: 'text', text: 'x'.repeat(100) })
  })
  it('flags characters the US-ANSI firmware table cannot type', () => {
    expect(unsupportedChars('mañana €')).toEqual(['ñ', '€'])
  })
})

describe('profile JSON (CLI compatible)', () => {
  it('round-trips every built-in preset', () => {
    for (const p of PRESETS) {
      const rec = presetRecord(p)
      const json = exportProfile(p.name, rec)
      const back = importProfile(JSON.parse(JSON.stringify(json)))
      expect(back.errors).toEqual([])
      expect([...back.record]).toEqual([...rec])
    }
  })
  it('keeps positional zeros of tap-dance arguments as "None"', () => {
    const rec = writeSlot(emptyRecord(), 0, 0, [0xf3, 0x2c, 0x00, 0xe1])
    const json = exportProfile('t', rec)
    expect(json.buttons.A).toEqual(['TapDance', 'Space', 'None', 'LShift'])
  })
})

describe('simulated VIA firmware', () => {
  it('SET_BTN enables flags and READ returns the bytes', () => {
    const rec = new Uint8Array(180)
    const macros = Array.from({ length: 8 }, () => new Uint8Array(128))
    const req = new Uint8Array(32)
    req.set([0x05, 1, 3, 0, 0xc4, 0, 0, 0])
    expect(viaHandle(req, rec, macros).reply?.[3]).toBe(0)
    expect(isCustomEnabled(rec)).toBe(true)
    expect(readSlot(rec, 1, 3)).toEqual([0xc4, 0, 0, 0])
    const r = new Uint8Array(32)
    r.set([0x01])
    const info = viaHandle(r, rec, macros).reply!
    expect([...info.slice(0, 5)]).toEqual([1, 0x4d, 0x4d, 1, 4])
    expect([...info.slice(8, 11)]).toEqual([1, 86, 0x0d])
  })
})

describe('kinetic mouse', () => {
  it('ramps to the normal top speed and glides to a stop', () => {
    const st = kineticState()
    let t = 1000
    for (let i = 0; i < 40; i++) kineticTick(st, (t += 10), { up: false, down: false, left: false, right: true, mode: 'normal' })
    expect(Math.round(toPxPerSecond(st.vx))).toBe(1094)
    for (let i = 0; i < 20; i++) kineticTick(st, (t += 10), { up: false, down: false, left: false, right: false, mode: 'normal' })
    expect(st.vx).toBe(0)
  })
})

describe('BLE framing', () => {
  it('matches the CLI packet layout', () => {
    const pkt = buildPacket(0x0002, 0, 45, 180, 45)
    expect([...pkt]).toEqual([0x04, 0x02, 0x00, 0x00, 0x00, 45, 0, 0, 0, 180, 0, 0, 0, 45, 0, 0, 0])
  })
})
