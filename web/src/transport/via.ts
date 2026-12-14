/**
 * Wireless Live VIA client (UsagePage 0xFF60, Report ID 0x05, 32-byte reports).
 * One command in flight at a time; every request waits for its matching reply.
 */

import { MACRO_SLOT_SIZE } from '../lib/macro'
import { EXTRA_LAYER_SIZE, RECORD_SIZE, type EditableLayer } from '../lib/record'
import { TransportError, type DeviceInfo, type Progress, type Transport, type TransportKind } from './types'

export const VIA_REPORT_ID = 0x05
export const VIA_FILTER: HIDDeviceFilter = { usagePage: 0xff60, usage: 0x61 }

export const CMD = {
  INFO: 0x01,
  READ: 0x02,
  WRITE: 0x03,
  COMMIT: 0x04,
  SET_BTN: 0x05,
  MACRO_READ: 0x06,
  MACRO_WRITE: 0x07,
  MACRO_COMMIT: 0x08,
  EXTRA_READ: 0x09,
  EXTRA_WRITE: 0x0a,
  EXTRA_COMMIT: 0x0b,
} as const

const CHUNK = 24

/** The subset of `HIDDevice` the client needs — implemented by real devices and the simulator. */
export interface HidLike {
  readonly opened: boolean
  readonly productName: string
  open(): Promise<void>
  close(): Promise<void>
  sendReport(reportId: number, data: BufferSource): Promise<void>
  addEventListener(type: 'inputreport', listener: (e: HIDInputReportEvent) => void): void
  removeEventListener(type: 'inputreport', listener: (e: HIDInputReportEvent) => void): void
}

interface Pending {
  match: (d: Uint8Array) => boolean
  resolve: (d: Uint8Array) => void
}

export class ViaTransport implements Transport {
  readonly kind: TransportKind
  readonly live = true
  readonly supportsMacros = true
  private chain: Promise<unknown> = Promise.resolve()
  private pending: Pending | null = null
  private disconnectCbs = new Set<() => void>()
  private dev: HidLike
  private detachHid?: () => void

  constructor(dev: HidLike, kind: TransportKind = 'via') {
    this.dev = dev
    this.kind = kind
    dev.addEventListener('inputreport', this.onReport)
    if (kind === 'via' && 'hid' in navigator) {
      const onDisc = (e: HIDConnectionEvent) => {
        if ((e.device as unknown) === (dev as unknown)) this.emitDisconnect()
      }
      navigator.hid.addEventListener('disconnect', onDisc)
      this.detachHid = () => navigator.hid.removeEventListener('disconnect', onDisc)
    }
  }

  static async request(): Promise<ViaTransport> {
    if (!('hid' in navigator)) throw new TransportError('unsupported', 'WebHID is not available in this browser')
    const devices = await navigator.hid.requestDevice({ filters: [VIA_FILTER] })
    if (!devices.length) throw new TransportError('cancelled', 'No device selected')
    return ViaTransport.open(devices[0])
  }

  /** Previously-granted devices can reconnect without the chooser. */
  static async granted(): Promise<HIDDevice[]> {
    if (!('hid' in navigator)) return []
    const all = await navigator.hid.getDevices()
    return all.filter((d) => d.collections.some((c) => c.usagePage === 0xff60))
  }

  static async open(device: HIDDevice): Promise<ViaTransport> {
    if (!device.opened) await device.open()
    return new ViaTransport(device)
  }

  private onReport = (e: HIDInputReportEvent) => {
    if (e.reportId !== VIA_REPORT_ID) return
    const d = new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength)
    const p = this.pending
    if (p && p.match(d)) {
      this.pending = null
      p.resolve(new Uint8Array(d))
    }
  }

  private emitDisconnect() {
    for (const cb of this.disconnectCbs) cb()
  }

  onDisconnect(cb: () => void) {
    this.disconnectCbs.add(cb)
    return () => this.disconnectCbs.delete(cb)
  }

  /** Serialize requests; retry once on timeout (all VIA commands are idempotent). */
  private request(payload: number[], match: (d: Uint8Array) => boolean, timeoutMs = 1500): Promise<Uint8Array> {
    const run = async () => {
      let lastErr: unknown
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          return await this.once(payload, match, timeoutMs)
        } catch (err) {
          lastErr = err
          if (!(err instanceof TransportError) || err.code !== 'timeout') throw err
        }
      }
      throw lastErr
    }
    const next = this.chain.then(run, run)
    this.chain = next.catch(() => undefined)
    return next
  }

  private once(payload: number[], match: (d: Uint8Array) => boolean, timeoutMs: number): Promise<Uint8Array> {
    return new Promise<Uint8Array>((resolve, reject) => {
      const buf = new Uint8Array(32)
      buf.set(payload.slice(0, 32))
      const timer = setTimeout(() => {
        if (this.pending?.resolve === done) this.pending = null
        reject(new TransportError('timeout', `No reply to VIA command 0x${payload[0].toString(16)}`))
      }, timeoutMs)
      const done = (d: Uint8Array) => {
        clearTimeout(timer)
        resolve(d)
      }
      this.pending = { match, resolve: done }
      this.dev.sendReport(VIA_REPORT_ID, buf).catch((err) => {
        clearTimeout(timer)
        this.pending = null
        reject(new TransportError('device', err instanceof Error ? err.message : String(err)))
      })
    })
  }

  async info(): Promise<DeviceInfo> {
    const d = await this.request([CMD.INFO], (r) => r[0] === CMD.INFO)
    const micromod = d[1] === 0x4d && d[2] === 0x4d
    const flags = d[10] ?? 0
    const btSlot = (flags & 0x04) !== 0 && d[8] >= 1 && d[8] <= 4 ? d[8] : null
    const batteryPct = (flags & 0x01) !== 0 && d[9] >= 1 && d[9] <= 100 ? d[9] : null
    const charging = (flags & 0x02) !== 0
    const supports4Layers = (flags & 0x08) !== 0
    return {
      kind: this.kind,
      productName: this.dev.productName || '8BitDo Micro',
      firmwareLabel: micromod ? `MicroMod ${d[3]}.${d[4]}` : 'Unknown firmware',
      micromod,
      macroSlots: d[7] || 8,
      btSlot,
      batteryPct,
      charging,
      supports4Layers,
    }
  }

  async readRecord(onProgress?: (p: Progress) => void): Promise<Uint8Array> {
    const out = new Uint8Array(RECORD_SIZE)
    const total = Math.ceil(RECORD_SIZE / CHUNK)
    for (let i = 0, off = 0; off < RECORD_SIZE; i++, off += CHUNK) {
      const len = Math.min(CHUNK, RECORD_SIZE - off)
      const d = await this.request([CMD.READ, off, len], (r) => r[0] === CMD.READ && r[1] === off)
      if (d[3] === 0xff) throw new TransportError('protocol', `READ rejected at offset ${off}`)
      out.set(d.subarray(4, 4 + Math.min(d[2], len)), off)
      onProgress?.({ phase: 'config', done: i + 1, total })
    }
    return out
  }

  async writeRange(offset: number, bytes: Uint8Array): Promise<void> {
    for (let i = 0; i < bytes.length; i += CHUNK) {
      const off = offset + i
      const chunk = bytes.subarray(i, Math.min(i + CHUNK, bytes.length))
      const d = await this.request([CMD.WRITE, off, chunk.length, 0, ...chunk], (r) => r[0] === CMD.WRITE && r[1] === off)
      if (d[3] === 0xff) throw new TransportError('protocol', `WRITE rejected at offset ${off}`)
    }
  }

  async setButton(layer: EditableLayer, slot: number, keys: readonly number[]): Promise<void> {
    const d = await this.request(
      [CMD.SET_BTN, layer, slot, 0, keys[0] ?? 0, keys[1] ?? 0, keys[2] ?? 0, keys[3] ?? 0],
      (r) => r[0] === CMD.SET_BTN && r[1] === layer && r[2] === slot,
    )
    if (d[3] === 0xff) throw new TransportError('protocol', `SET_BTN rejected for slot ${slot}`)
  }

  async commit(): Promise<void> {
    await this.request([CMD.COMMIT], (r) => r[0] === CMD.COMMIT, 4000)
  }

  async readMacro(id: number): Promise<Uint8Array> {
    const out = new Uint8Array(MACRO_SLOT_SIZE)
    for (let off = 0; off < MACRO_SLOT_SIZE; off += CHUNK) {
      const len = Math.min(CHUNK, MACRO_SLOT_SIZE - off)
      const d = await this.request([CMD.MACRO_READ, id, off, len], (r) => r[0] === CMD.MACRO_READ && r[1] === id && r[2] === off)
      out.set(d.subarray(4, 4 + Math.min(d[3], len)), off)
    }
    return out
  }

  async writeMacroRange(id: number, offset: number, bytes: Uint8Array): Promise<void> {
    for (let i = 0; i < bytes.length; i += CHUNK) {
      const off = offset + i
      const chunk = bytes.subarray(i, Math.min(i + CHUNK, bytes.length))
      const d = await this.request(
        [CMD.MACRO_WRITE, id, off, chunk.length, ...chunk],
        (r) => r[0] === CMD.MACRO_WRITE && r[1] === id && r[2] === off,
      )
      if (d[3] === 0xff) throw new TransportError('protocol', `MACRO_WRITE rejected for M${id}`)
    }
  }

  async commitMacros(): Promise<void> {
    await this.request([CMD.MACRO_COMMIT], (r) => r[0] === CMD.MACRO_COMMIT, 5000)
  }

  async readExtraLayer(idx: 0 | 1): Promise<Uint8Array> {
    const out = new Uint8Array(EXTRA_LAYER_SIZE)
    for (let off = 0; off < EXTRA_LAYER_SIZE; off += CHUNK) {
      const len = Math.min(CHUNK, EXTRA_LAYER_SIZE - off)
      const d = await this.request([CMD.EXTRA_READ, idx, off, len], (r) => r[0] === CMD.EXTRA_READ && r[1] === idx && r[2] === off)
      out.set(d.subarray(4, 4 + Math.min(d[3], len)), off)
    }
    return out
  }

  async writeExtraLayerRange(idx: 0 | 1, offset: number, bytes: Uint8Array): Promise<void> {
    for (let i = 0; i < bytes.length; i += CHUNK) {
      const off = offset + i
      const chunk = bytes.subarray(i, Math.min(i + CHUNK, bytes.length))
      const d = await this.request(
        [CMD.EXTRA_WRITE, idx, off, chunk.length, ...chunk],
        (r) => r[0] === CMD.EXTRA_WRITE && r[1] === idx && r[2] === off,
      )
      if (d[3] === 0xff) throw new TransportError('protocol', `EXTRA_WRITE rejected for L${idx + 2}`)
    }
  }

  async commitExtraLayers(): Promise<void> {
    await this.request([CMD.EXTRA_COMMIT], (r) => r[0] === CMD.EXTRA_COMMIT, 4000)
  }

  async close(): Promise<void> {
    this.dev.removeEventListener('inputreport', this.onReport)
    this.detachHid?.()
    try {
      if (this.dev.opened) await this.dev.close()
    } catch {
      /* already gone */
    }
  }
}
