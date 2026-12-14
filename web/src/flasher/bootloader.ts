/**
 * The 8BitDo Micro's USB bootloader: hold L + R while plugging in the cable and it shows up
 * as VID 0x2DC8 / PID 0x3208, talking in 64-byte HID reports.
 *
 * Every request gets one reply. The framing and the command sequence follow
 * `tools/micromod.py`, which was verified on real hardware (docs/Protocol.md §5).
 */

import { crc16Modbus } from '../lib/crc16'

export const BOOTLOADER_FILTER: HIDDeviceFilter = { vendorId: 0x2dc8, productId: 0x3208 }
/** What the bootloader reports for an 8BitDo Micro. */
export const MICRO_PRODUCT_ID = 0x9020
/** The bootloader reads the firmware version from here. */
const VERSION_ADDRESS = 0x01017040
/** Bytes per read or write. */
const CHUNK = 32

const CMD = {
  writeVersion: 0x0002,
  write: 0x0003,
  erase: 0x0004,
  read: 0x0005,
  reset: 0x0007,
  identify: 0x0008,
} as const
const READ_FLASH = 0x005b
/** Commands without a payload carry this instead of a CRC. */
const NO_CRC = 0xffff

export type FlashErrorCode =
  | 'unsupported'
  | 'cancelled'
  | 'disconnected'
  | 'timeout'
  | 'not-micro'
  | 'unknown-firmware'
  | 'no-releases'
  | 'download'
  | 'build'
  | 'erase'
  | 'write'
  | 'verify'
  | 'unknown'

export class FlashError extends Error {
  readonly code: FlashErrorCode
  constructor(code: FlashErrorCode, message: string = code) {
    super(message)
    this.code = code
  }
}

/** Moves raw 64-byte reports. Implemented by WebHID and by the simulator. */
export interface BootLink {
  readonly simulated: boolean
  send(report: Uint8Array): Promise<void>
  receive(timeoutMs: number): Promise<Uint8Array>
  close(): Promise<void>
}

export interface Request {
  command: number
  subcommand?: number
  data?: Uint8Array
  /** The length field. Defaults to the payload length; reads ask for 32 without sending any. */
  length?: number
  crc?: number
  total?: number
  address?: number
}

/** `0x05` + `<HHHHII` (command, subcommand, length, crc, total, address) + payload, zero-padded. */
export function encodeRequest(r: Request): Uint8Array {
  const data = r.data ?? new Uint8Array(0)
  const out = new Uint8Array(64)
  const v = new DataView(out.buffer)
  out[0] = 0x05
  v.setUint16(1, r.command, true)
  v.setUint16(3, r.subcommand ?? 0, true)
  v.setUint16(5, r.length ?? data.length, true)
  v.setUint16(7, r.crc ?? (data.length ? crc16Modbus(data) : 0), true)
  v.setUint32(9, r.total ?? 0, true)
  v.setUint32(13, r.address ?? 0, true)
  out.set(data, 17)
  return out
}

export interface Reply {
  status: number
  command: number
  data: Uint8Array
}

/** Replies carry the same header two bytes in, and their payload at byte 18. */
export function decodeReply(report: Uint8Array): Reply {
  const v = new DataView(report.buffer, report.byteOffset, report.byteLength)
  const length = v.getUint16(6, true)
  return { status: v.getUint16(2, true), command: v.getUint16(4, true), data: report.slice(18, 18 + length) }
}

export type OnProgress = (done: number, total: number) => void

export class Bootloader {
  readonly link: BootLink

  constructor(link: BootLink) {
    this.link = link
  }

  private async transfer(r: Request, timeoutMs = 2000): Promise<Reply> {
    await this.link.send(encodeRequest(r))
    return decodeReply(await this.link.receive(timeoutMs))
  }

  /** The product id the bootloader reports, or null if it does not say. */
  async identify(): Promise<number | null> {
    const reply = await this.transfer({ command: CMD.identify, crc: NO_CRC })
    return reply.data.length >= 2 ? reply.data[0] | (reply.data[1] << 8) : null
  }

  /** Reads flash. The bootloader returns plain bytes, already decrypted. */
  async read(address: number, size: number, onProgress?: OnProgress): Promise<Uint8Array> {
    const out = new Uint8Array(size)
    for (let at = 0; at < size; at += CHUNK) {
      const reply = await this.transfer({ command: CMD.read, subcommand: READ_FLASH, length: CHUNK, total: CHUNK, address: address + at })
      if (reply.data.length < Math.min(CHUNK, size - at)) throw new FlashError('verify', `Short read at 0x${(address + at).toString(16)}`)
      out.set(reply.data.subarray(0, Math.min(CHUNK, size - at)), at)
      onProgress?.(Math.min(at + CHUNK, size), size)
    }
    return out
  }

  async erase(address: number, size: number): Promise<void> {
    const reply = await this.transfer({ command: CMD.erase, crc: NO_CRC, total: size, address }, 5000)
    if (reply.status !== 0 || reply.command !== CMD.erase) throw new FlashError('erase')
  }

  /** Writes an encrypted payload in 32-byte chunks. */
  async write(address: number, payload: Uint8Array, onProgress?: OnProgress): Promise<void> {
    for (let at = 0; at < payload.length; at += CHUNK) {
      const data = payload.subarray(at, at + CHUNK)
      const reply = await this.transfer({ command: CMD.write, data, total: payload.length, address: address + at })
      if (reply.status !== 0 || reply.command !== CMD.write) throw new FlashError('write', `Write failed at 0x${(address + at).toString(16)}`)
      onProgress?.(Math.min(at + CHUNK, payload.length), payload.length)
    }
  }

  /** Records the firmware version. The bootloader ignores it unless the slot is erased first. */
  async setVersion(version: number): Promise<void> {
    await this.transfer({ command: CMD.erase, crc: NO_CRC, total: 0x20, address: VERSION_ADDRESS }, 3000)
    const data = new Uint8Array(4)
    new DataView(data.buffer).setUint32(0, version, true)
    await this.transfer({ command: CMD.writeVersion, data, total: 4, address: VERSION_ADDRESS })
  }

  /** Restarts into the new firmware. The controller may drop off before it answers. */
  async reset(): Promise<void> {
    try {
      await this.transfer({ command: CMD.reset, crc: NO_CRC }, 1000)
    } catch {
      // Expected: the USB device goes away as the controller restarts.
    }
  }

  close(): Promise<void> {
    return this.link.close()
  }
}

/** A controller in bootloader mode, over WebHID. */
export class HidBootLink implements BootLink {
  readonly simulated = false
  private readonly device: HIDDevice
  private inbox: Uint8Array[] = []
  private waiter: { resolve: (r: Uint8Array) => void; reject: (e: Error) => void } | null = null
  private gone = false

  private constructor(device: HIDDevice) {
    this.device = device
    device.addEventListener('inputreport', this.onReport)
    navigator.hid.addEventListener('disconnect', this.onDisconnect)
  }

  /** Shows the browser's device picker, filtered to the bootloader. */
  static async request(): Promise<HidBootLink> {
    if (!('hid' in navigator)) throw new FlashError('unsupported')
    const [device] = await navigator.hid.requestDevice({ filters: [BOOTLOADER_FILTER] })
    if (!device) throw new FlashError('cancelled')
    if (!device.opened) await device.open()
    return new HidBootLink(device)
  }

  private onReport = (e: HIDInputReportEvent) => {
    const report = new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength).slice()
    if (this.waiter) {
      this.waiter.resolve(report)
      this.waiter = null
    } else {
      this.inbox.push(report)
    }
  }

  private onDisconnect = (e: HIDConnectionEvent) => {
    if (e.device !== this.device) return
    this.gone = true
    this.waiter?.reject(new FlashError('disconnected'))
    this.waiter = null
  }

  async send(report: Uint8Array): Promise<void> {
    if (this.gone) throw new FlashError('disconnected')
    this.inbox = [] // a late reply to an earlier request must not answer this one
    await this.device.sendReport(0, report as Uint8Array<ArrayBuffer>)
  }

  receive(timeoutMs: number): Promise<Uint8Array> {
    const queued = this.inbox.shift()
    if (queued) return Promise.resolve(queued)
    if (this.gone) return Promise.reject(new FlashError('disconnected'))
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiter = null
        reject(new FlashError('timeout'))
      }, timeoutMs)
      this.waiter = {
        resolve: (r) => {
          clearTimeout(timer)
          resolve(r)
        },
        reject: (e) => {
          clearTimeout(timer)
          reject(e)
        },
      }
    })
  }

  async close(): Promise<void> {
    this.device.removeEventListener('inputreport', this.onReport)
    navigator.hid.removeEventListener('disconnect', this.onDisconnect)
    if (this.device.opened) await this.device.close().catch(() => undefined)
  }
}
