/**
 * A pretend controller in bootloader mode, for the demo and the tests.
 *
 * It answers the same requests as the real bootloader, decrypts writes with the real
 * cipher and keeps a copy of flash, so an install runs end to end against it.
 */

import { crc16Modbus } from '../lib/crc16'
import { FlashError, MICRO_PRODUCT_ID, type BootLink } from './bootloader'
import { APP_ADDRESS } from './image'
import { decryptWord } from './yichip'

const FLASH_START = 0x01017000
const FLASH_END = 0x01080000
const VERSION_ADDRESS = 0x01017040

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export interface SimulatorOptions {
  /** Firmware the pretend controller starts with, placed at the application address. */
  firmware: Uint8Array
  reportedVersion?: number
  /** Flash speed, to make the demo feel like the real thing. 0 answers at once. */
  bytesPerSecond?: number
}

export class SimulatedBootLink implements BootLink {
  readonly simulated = true
  readonly flash = new Uint8Array(FLASH_END - FLASH_START).fill(0xff)
  /** Encrypted words as received: decrypting a word needs the one before it. */
  private readonly cipher = new Uint8Array(FLASH_END - FLASH_START)
  private replies: Uint8Array[] = []
  private readonly bytesPerSecond: number
  private owedMs = 0

  constructor(options: SimulatorOptions) {
    this.flash.set(options.firmware, APP_ADDRESS - FLASH_START)
    this.view(this.flash).setUint32(VERSION_ADDRESS - FLASH_START, options.reportedVersion ?? 105, true)
    this.bytesPerSecond = options.bytesPerSecond ?? 0
  }

  /** The version number the bootloader would report. */
  get reportedVersion(): number {
    return this.view(this.flash).getUint32(VERSION_ADDRESS - FLASH_START, true)
  }

  /** Flash contents at an address. */
  peek(address: number, size: number): Uint8Array {
    return this.flash.slice(address - FLASH_START, address - FLASH_START + size)
  }

  private view(bytes: Uint8Array) {
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  }

  private spend(ms: number) {
    if (this.bytesPerSecond) this.owedMs += ms
  }

  async send(report: Uint8Array): Promise<void> {
    const v = this.view(report)
    const command = v.getUint16(1, true)
    const length = v.getUint16(5, true)
    const crc = v.getUint16(7, true)
    const total = v.getUint32(9, true)
    const address = v.getUint32(13, true)
    const at = address - FLASH_START
    const inFlash = (size: number) => address >= FLASH_START && address + size <= FLASH_END

    switch (command) {
      case 0x0008:
        return this.reply(0, command, new Uint8Array([MICRO_PRODUCT_ID & 0xff, MICRO_PRODUCT_ID >> 8]))
      case 0x0004:
        if (!inFlash(total)) return this.reply(1, command)
        this.flash.fill(0xff, at, at + total)
        this.cipher.fill(0, at, at + total)
        this.spend(Math.min(600, total / 200))
        return this.reply(0, command)
      case 0x0003:
      case 0x0002: {
        const data = report.slice(17, 17 + length)
        if (!inFlash(length) || crc16Modbus(data) !== crc) return this.reply(1, command)
        if (command === 0x0002) {
          this.flash.set(data, at)
        } else {
          this.cipher.set(data, at)
          const words = this.view(this.cipher)
          const plain = this.view(this.flash)
          for (let k = 0; k < length; k += 4) {
            const index = (address + k - APP_ADDRESS) / 4
            const previous = at + k >= 4 ? words.getUint32(at + k - 4, true) : 0
            plain.setUint32(at + k, decryptWord(index, words.getUint32(at + k, true), previous), true)
          }
          this.spend((length / this.bytesPerSecond) * 1000)
        }
        return this.reply(0, command)
      }
      case 0x0005:
        if (!inFlash(length)) return this.reply(1, command)
        this.spend((length / this.bytesPerSecond) * 1000)
        return this.reply(0, command, this.flash.slice(at, at + length))
      case 0x0007:
        return this.reply(0, command)
      default:
        return this.reply(1, command)
    }
  }

  private reply(status: number, command: number, data = new Uint8Array(0)) {
    const out = new Uint8Array(64)
    const v = this.view(out)
    out[0] = 0x05
    v.setUint16(2, status, true)
    v.setUint16(4, command, true)
    v.setUint16(6, data.length, true)
    out.set(data, 18)
    this.replies.push(out)
  }

  async receive(timeoutMs: number): Promise<Uint8Array> {
    if (this.owedMs >= 16) {
      const wait = this.owedMs
      this.owedMs = 0
      await sleep(wait)
    }
    const next = this.replies.shift()
    if (next) return next
    await sleep(timeoutMs)
    throw new FlashError('timeout')
  }

  async close(): Promise<void> {}
}
