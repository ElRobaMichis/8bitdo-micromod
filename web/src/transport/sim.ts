/**
 * A virtual 8BitDo Micro running MicroMod 1.0.
 *
 * It speaks the exact Live VIA protocol (a TypeScript port of `via_handle_packet_full`
 * in engine.rs), has volatile "RAM" and a persistent "flash" in localStorage — so the demo
 * behaves like the real thing: live edits vanish on power-cycle unless you save them.
 */

import { MACRO_COUNT, MACRO_SLOT_SIZE } from '../lib/macro'
import { EXTRA_LAYER_COUNT, EXTRA_LAYER_SIZE, FLAG_BYTES, RECORD_SIZE, emptyExtraLayers, type ExtraLayers } from '../lib/record'
import { fromHex, toHex } from '../lib/profile'
import type { HidLike } from './via'

const FLASH_KEY = 'micromod.demo.flash.v1'
const MACRO_MAGIC = 0x4d414331

export interface SimFlash {
  record: Uint8Array
  macros: Uint8Array[]
  extra?: ExtraLayers
}

export function viaHandle(
  req: Uint8Array,
  record: Uint8Array,
  macros: Uint8Array[],
  extra: ExtraLayers = emptyExtraLayers(),
): { reply: Uint8Array | null; saveRecord: boolean; saveMacros: boolean; saveExtra: boolean } {
  const cmd = req[0]
  const rep = new Uint8Array(32)
  rep[0] = cmd
  switch (cmd) {
    case 0x01:
      rep[1] = 0x4d
      rep[2] = 0x4d
      rep[3] = 1
      rep[4] = 4
      rep[5] = record[0x03]
      rep[6] = record[0x58]
      rep[7] = MACRO_COUNT
      rep[8] = 1 // Demo active BT slot: BT 1
      rep[9] = 86 // Demo battery percentage
      rep[10] = 0x01 | 0x04 | 0x08 // BATTERY_VALID | SLOT_VALID | 4LAYERS
      return { reply: rep, saveRecord: false, saveMacros: false, saveExtra: false }
    case 0x02: {
      const off = req[1]
      const len = Math.min(req[2], 24)
      if (off >= RECORD_SIZE) {
        rep[3] = 0xff
        return { reply: rep, saveRecord: false, saveMacros: false, saveExtra: false }
      }
      const actual = Math.min(len, RECORD_SIZE - off)
      rep[1] = off
      rep[2] = actual
      rep.set(record.subarray(off, off + actual), 4)
      return { reply: rep, saveRecord: false, saveMacros: false, saveExtra: false }
    }
    case 0x03: {
      const off = req[1]
      const len = Math.min(req[2], 24)
      if (off >= RECORD_SIZE) {
        rep[3] = 0xff
        return { reply: rep, saveRecord: false, saveMacros: false, saveExtra: false }
      }
      const actual = Math.min(len, RECORD_SIZE - off)
      record.set(req.subarray(4, 4 + actual), off)
      rep[1] = off
      rep[2] = actual
      return { reply: rep, saveRecord: false, saveMacros: false, saveExtra: false }
    }
    case 0x04:
      return { reply: rep, saveRecord: true, saveMacros: false, saveExtra: false }
    case 0x05: {
      const layer = req[1]
      const slot = req[2]
      if (slot >= 20 || layer > 3) {
        rep[3] = 0xff
        return { reply: rep, saveRecord: false, saveMacros: false, saveExtra: false }
      }
      if (layer >= 2) {
        extra[layer - 2].set(req.subarray(4, 8), slot * 4)
      } else {
        for (let k = 0; k < 4; k++) {
          record[0x04 + k] = FLAG_BYTES[k]
          record[0x08 + k] = FLAG_BYTES[k]
          if (layer === 1) {
            record[0x5c + k] = FLAG_BYTES[k]
            record[0x60 + k] = FLAG_BYTES[k]
          }
        }
        const base = layer === 1 ? 0x64 + slot * 4 : 0x0c + slot * 4
        record.set(req.subarray(4, 8), base)
      }
      rep[1] = layer
      rep[2] = slot
      return { reply: rep, saveRecord: false, saveMacros: false, saveExtra: false }
    }
    case 0x06: {
      const id = req[1]
      const off = req[2]
      const len = Math.min(req[3], 24)
      if (id >= MACRO_COUNT || off >= MACRO_SLOT_SIZE) {
        rep[3] = 0xff
        return { reply: rep, saveRecord: false, saveMacros: false, saveExtra: false }
      }
      const actual = Math.min(len, MACRO_SLOT_SIZE - off)
      rep[1] = id
      rep[2] = off
      rep[3] = actual
      rep.set(macros[id].subarray(off, off + actual), 4)
      return { reply: rep, saveRecord: false, saveMacros: false, saveExtra: false }
    }
    case 0x07: {
      const id = req[1]
      const off = req[2]
      const len = Math.min(req[3], 24)
      if (id >= MACRO_COUNT || off >= MACRO_SLOT_SIZE) {
        rep[3] = 0xff
        return { reply: rep, saveRecord: false, saveMacros: false, saveExtra: false }
      }
      const actual = Math.min(len, MACRO_SLOT_SIZE - off)
      macros[id].set(req.subarray(4, 4 + actual), off)
      rep[1] = id
      rep[2] = off
      return { reply: rep, saveRecord: false, saveMacros: false, saveExtra: false }
    }
    case 0x08:
      return { reply: rep, saveRecord: false, saveMacros: true, saveExtra: false }
    case 0x09: {
      const idx = req[1]
      const off = req[2]
      const len = Math.min(req[3], 24)
      if (idx >= EXTRA_LAYER_COUNT || off >= EXTRA_LAYER_SIZE) {
        rep[3] = 0xff
        return { reply: rep, saveRecord: false, saveMacros: false, saveExtra: false }
      }
      const actual = Math.min(len, EXTRA_LAYER_SIZE - off)
      rep[1] = idx
      rep[2] = off
      rep[3] = actual
      rep.set(extra[idx].subarray(off, off + actual), 4)
      return { reply: rep, saveRecord: false, saveMacros: false, saveExtra: false }
    }
    case 0x0a: {
      const idx = req[1]
      const off = req[2]
      const len = Math.min(req[3], 24)
      if (idx >= EXTRA_LAYER_COUNT || off >= EXTRA_LAYER_SIZE) {
        rep[3] = 0xff
        return { reply: rep, saveRecord: false, saveMacros: false, saveExtra: false }
      }
      const actual = Math.min(len, EXTRA_LAYER_SIZE - off)
      extra[idx].set(req.subarray(4, 4 + actual), off)
      rep[1] = idx
      rep[2] = off
      return { reply: rep, saveRecord: false, saveMacros: false, saveExtra: false }
    }
    case 0x0b:
      return { reply: rep, saveRecord: false, saveMacros: false, saveExtra: true }
    default:
      return { reply: null, saveRecord: false, saveMacros: false, saveExtra: false }
  }
}

function loadFlash(seed: () => SimFlash): SimFlash {
  try {
    const raw = localStorage.getItem(FLASH_KEY)
    if (raw) {
      const j = JSON.parse(raw) as { record: string; macros: string[]; extra?: string[]; magic?: number }
      const record = new Uint8Array(RECORD_SIZE)
      record.set(fromHex(j.record).slice(0, RECORD_SIZE))
      const macros = Array.from({ length: MACRO_COUNT }, (_, i) => {
        const m = new Uint8Array(MACRO_SLOT_SIZE)
        if (j.macros?.[i]) m.set(fromHex(j.macros[i]).slice(0, MACRO_SLOT_SIZE))
        return m
      })
      const extra = emptyExtraLayers()
      if (j.extra?.[0]) extra[0].set(fromHex(j.extra[0]).slice(0, EXTRA_LAYER_SIZE))
      if (j.extra?.[1]) extra[1].set(fromHex(j.extra[1]).slice(0, EXTRA_LAYER_SIZE))
      return { record, macros, extra }
    }
  } catch {
    /* corrupted storage → reseed */
  }
  return seed()
}

function storeFlash(f: SimFlash) {
  try {
    const ex = f.extra ?? emptyExtraLayers()
    localStorage.setItem(FLASH_KEY, JSON.stringify({ magic: MACRO_MAGIC, record: toHex(f.record), macros: f.macros.map(toHex), extra: ex.map(toHex) }))
  } catch {
    /* storage full / disabled: demo still works in memory */
  }
}

export function resetDemoFlash() {
  localStorage.removeItem(FLASH_KEY)
}

export class SimulatedMicro implements HidLike {
  readonly productName = 'Virtual Micro (demo)'
  opened = false
  private listeners = new Set<(e: HIDInputReportEvent) => void>()
  private flash: SimFlash
  private ram: SimFlash

  constructor(seed: () => SimFlash) {
    const loaded = loadFlash(seed)
    const ex = loaded.extra ?? emptyExtraLayers()
    this.flash = { record: loaded.record, macros: loaded.macros, extra: [ex[0].slice(), ex[1].slice()] }
    this.ram = { record: this.flash.record.slice(), macros: this.flash.macros.map((m) => m.slice()), extra: [ex[0].slice(), ex[1].slice()] }
  }

  async open() {
    this.opened = true
  }
  async close() {
    this.opened = false
  }

  addEventListener(_t: 'inputreport', l: (e: HIDInputReportEvent) => void) {
    this.listeners.add(l)
  }
  removeEventListener(_t: 'inputreport', l: (e: HIDInputReportEvent) => void) {
    this.listeners.delete(l)
  }

  async sendReport(reportId: number, data: BufferSource): Promise<void> {
    if (!this.opened) throw new Error('Device is not open')
    if (reportId !== 0x05) return
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data instanceof ArrayBuffer ? data : (data as ArrayBufferView).buffer)
    const req = new Uint8Array(32)
    req.set(bytes.subarray(0, 32))
    const { reply, saveRecord, saveMacros, saveExtra } = viaHandle(req, this.ram.record, this.ram.macros, this.ram.extra)
    // Flash writes are slower on the real hardware.
    const latency = saveMacros ? 120 : saveRecord || saveExtra ? 60 : 4 + Math.random() * 9
    if (saveRecord) this.flash.record = this.ram.record.slice()
    if (saveMacros) this.flash.macros = this.ram.macros.map((m) => m.slice())
    if (saveExtra && this.ram.extra) this.flash.extra = [this.ram.extra[0].slice(), this.ram.extra[1].slice()]
    if (saveRecord || saveMacros || saveExtra) storeFlash(this.flash)
    if (!reply) return
    setTimeout(() => {
      const ev = { reportId: 0x05, data: new DataView(reply.buffer), device: this } as unknown as HIDInputReportEvent
      for (const l of this.listeners) l(ev)
    }, latency)
  }
}
