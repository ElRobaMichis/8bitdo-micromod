import type { EditableLayer } from '../lib/record'

export type TransportKind = 'via' | 'ble' | 'demo'

export interface DeviceInfo {
  kind: TransportKind
  productName: string
  /** Human label, e.g. "MicroMod 1.0" or "Firmware 1.05". */
  firmwareLabel: string
  /** `true` when the controller answered the MicroMod VIA handshake; `null` when unknown (BLE). */
  micromod: boolean | null
  macroSlots: number
  /** Active Multi-Host Bluetooth slot (1–4) when reported by Live VIA. */
  btSlot?: number | null
  /** Live battery percentage (1–100) when reported by Live VIA. */
  batteryPct?: number | null
  /** Whether USB charging is active. */
  charging?: boolean
}

export type SyncPhase = 'handshake' | 'config' | 'macros' | 'write' | 'commit'

export interface Progress {
  phase: SyncPhase
  done: number
  total: number
}

export interface Transport {
  readonly kind: TransportKind
  /** Edits land in the controller's RAM instantly (Live VIA / demo). */
  readonly live: boolean
  readonly supportsMacros: boolean

  info(): Promise<DeviceInfo>
  readRecord(onProgress?: (p: Progress) => void): Promise<Uint8Array>

  // Live VIA operations
  writeRange?(offset: number, bytes: Uint8Array): Promise<void>
  setButton?(layer: EditableLayer, slot: number, keys: readonly number[]): Promise<void>
  commit?(): Promise<void>
  readMacro?(id: number): Promise<Uint8Array>
  writeMacroRange?(id: number, offset: number, bytes: Uint8Array): Promise<void>
  commitMacros?(): Promise<void>

  // Stock BLE: whole-record write + save
  writeRecordAndSave?(rec: Uint8Array, onProgress?: (p: Progress) => void): Promise<void>

  close(): Promise<void>
  onDisconnect(cb: () => void): () => void
}

export class TransportError extends Error {
  readonly code: 'timeout' | 'unsupported' | 'device' | 'cancelled' | 'protocol'
  constructor(code: TransportError['code'], message: string) {
    super(message)
    this.code = code
  }
}
