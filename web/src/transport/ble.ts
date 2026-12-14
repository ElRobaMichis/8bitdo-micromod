/**
 * Stock 8BitDo BLE GATT configuration protocol (docs/Protocol.md §1–3).
 * Service 0xFF10 / characteristic 0xFF13 (WRITE | NOTIFY), 45-byte chunks, CRC-16/MODBUS.
 * Writes always replace the whole 180-byte record and commit to flash.
 */

import { crc16Modbus } from '../lib/crc16'
import { RECORD_SIZE } from '../lib/record'
import { TransportError, type DeviceInfo, type Progress, type Transport } from './types'

const SERVICES = [0xff10, 0xff20]
const CHARS: Record<number, number> = { 0xff10: 0xff13, 0xff20: 0xff23 }
const CHUNK = 45

const CMD_WRITE_CONFIG = 0x0001
const CMD_READ_CONFIG = 0x0002
const CMD_SAVE_CONFIG = 0x0006
const SUBCMD_SAVE = 0x005b
const CMD_READ_VERSION = 0x000b
const VERSION_OFFSET = 0x01017040

export function buildPacket(cmd: number, subcmd: number, chunkLen: number, totalLen: number, offset: number, payload: Uint8Array = new Uint8Array()): Uint8Array {
  const pkt = new Uint8Array(17 + payload.length)
  const v = new DataView(pkt.buffer)
  pkt[0] = 0x04
  v.setUint16(1, cmd, true)
  v.setUint16(3, subcmd, true)
  v.setUint16(5, chunkLen & 0xffff, true)
  v.setUint16(7, payload.length ? crc16Modbus(payload) : (chunkLen >>> 16) & 0xffff, true)
  v.setUint32(9, totalLen, true)
  v.setUint32(13, offset >>> 0, true)
  pkt.set(payload, 17)
  return pkt
}

export interface BleResponse {
  cmd: number
  chunkLen: number
  crc: number
  totalLen: number
  offset: number
  payload: Uint8Array
}

export function parseResponse(raw: Uint8Array): BleResponse {
  if (raw.length < 16) throw new TransportError('protocol', `Response too short (${raw.length} bytes)`)
  const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength)
  return {
    cmd: v.getUint16(2, true),
    chunkLen: v.getUint16(4, true),
    crc: v.getUint16(6, true),
    totalLen: v.getUint32(8, true),
    offset: v.getUint32(12, true),
    payload: raw.slice(16),
  }
}

export class BleTransport implements Transport {
  readonly kind = 'ble' as const
  readonly live = false
  readonly supportsMacros = false
  private waiter: ((d: Uint8Array) => void) | null = null
  private chain: Promise<unknown> = Promise.resolve()
  private disconnectCbs = new Set<() => void>()
  private device: BluetoothDevice
  private char: BluetoothRemoteGATTCharacteristic

  private constructor(device: BluetoothDevice, char: BluetoothRemoteGATTCharacteristic) {
    this.device = device
    this.char = char
    char.addEventListener('characteristicvaluechanged', this.onNotify)
    device.addEventListener('gattserverdisconnected', this.onGone)
  }

  static async request(): Promise<BleTransport> {
    if (!('bluetooth' in navigator)) throw new TransportError('unsupported', 'Web Bluetooth is not available in this browser')
    const device = await navigator.bluetooth.requestDevice({
      filters: [{ name: '80EL' }, { namePrefix: '8BitDo' }, { services: [0xff10] }],
      optionalServices: SERVICES,
    })
    if (!device.gatt) throw new TransportError('device', 'This device has no GATT server')
    const server = await device.gatt.connect()
    let char: BluetoothRemoteGATTCharacteristic | null = null
    for (const svc of SERVICES) {
      try {
        const service = await server.getPrimaryService(svc)
        char = await service.getCharacteristic(CHARS[svc])
        break
      } catch {
        /* try the next service */
      }
    }
    if (!char) {
      server.disconnect()
      throw new TransportError('device', 'Configuration characteristic 0xFF13 not found')
    }
    await char.startNotifications()
    return new BleTransport(device, char)
  }

  private onNotify = (e: Event) => {
    const value = (e.target as BluetoothRemoteGATTCharacteristic).value
    if (!value) return
    const bytes = new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength))
    const w = this.waiter
    this.waiter = null
    w?.(bytes)
  }

  private onGone = () => {
    for (const cb of this.disconnectCbs) cb()
  }

  onDisconnect(cb: () => void) {
    this.disconnectCbs.add(cb)
    return () => this.disconnectCbs.delete(cb)
  }

  private send(pkt: Uint8Array): Promise<BleResponse> {
    const run = () =>
      new Promise<BleResponse>((resolve, reject) => {
        const timer = setTimeout(() => {
          this.waiter = null
          reject(new TransportError('timeout', 'Timed out waiting for the Micro (BLE)'))
        }, 3000)
        this.waiter = (raw) => {
          clearTimeout(timer)
          try {
            const resp = parseResponse(raw)
            if (resp.payload.length && crc16Modbus(resp.payload) !== resp.crc) {
              reject(new TransportError('protocol', `CRC mismatch on cmd 0x${resp.cmd.toString(16)}`))
              return
            }
            resolve(resp)
          } catch (err) {
            reject(err)
          }
        }
        this.char.writeValueWithResponse(pkt as BufferSource).catch((err) => {
          clearTimeout(timer)
          this.waiter = null
          reject(new TransportError('device', err instanceof Error ? err.message : String(err)))
        })
      })
    const next = this.chain.then(run, run)
    this.chain = next.catch(() => undefined)
    return next
  }

  async info(): Promise<DeviceInfo> {
    const resp = await this.send(buildPacket(CMD_READ_VERSION, 0, 4, 4, VERSION_OFFSET))
    const p = resp.payload
    const ver = p.length >= 4 ? p[0] | (p[1] << 8) | (p[2] << 16) | (p[3] << 24) : 0
    return {
      kind: 'ble',
      productName: this.device.name || '8BitDo Micro',
      firmwareLabel: ver ? `Firmware ${Math.floor(ver / 100)}.${String(ver % 100).padStart(2, '0')}` : 'Firmware ?',
      micromod: null,
      macroSlots: 0,
    }
  }

  async readRecord(onProgress?: (p: Progress) => void): Promise<Uint8Array> {
    const out = new Uint8Array(RECORD_SIZE)
    let off = 0
    let i = 0
    const total = Math.ceil(RECORD_SIZE / CHUNK)
    while (off < RECORD_SIZE) {
      const want = Math.min(CHUNK, RECORD_SIZE - off)
      const resp = await this.send(buildPacket(CMD_READ_CONFIG, 0, want, RECORD_SIZE, off))
      if (!resp.payload.length) throw new TransportError('protocol', 'Empty payload while reading config')
      const n = Math.min(resp.payload.length, RECORD_SIZE - off)
      out.set(resp.payload.subarray(0, n), off)
      off += n
      onProgress?.({ phase: 'config', done: ++i, total })
    }
    return out
  }

  async writeRecordAndSave(rec: Uint8Array, onProgress?: (p: Progress) => void): Promise<void> {
    const total = Math.ceil(RECORD_SIZE / CHUNK) + 1
    let i = 0
    for (let off = 0; off < RECORD_SIZE; off += CHUNK) {
      const chunk = rec.slice(off, Math.min(off + CHUNK, RECORD_SIZE))
      await this.send(buildPacket(CMD_WRITE_CONFIG, 0, chunk.length, RECORD_SIZE, off, chunk))
      onProgress?.({ phase: 'write', done: ++i, total })
    }
    await this.send(buildPacket(CMD_SAVE_CONFIG, SUBCMD_SAVE, 0, 0, 0))
    onProgress?.({ phase: 'commit', done: total, total })
  }

  async close(): Promise<void> {
    this.char.removeEventListener('characteristicvaluechanged', this.onNotify)
    this.device.removeEventListener('gattserverdisconnected', this.onGone)
    try {
      this.device.gatt?.disconnect()
    } catch {
      /* ignore */
    }
  }
}
