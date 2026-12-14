/**
 * Keeping the official firmware read from the controller.
 *
 * An interrupted install leaves the controller without a firmware the installer can
 * recognise. The copy kept here, saved the last time the controller was read, is what
 * lets the next attempt finish the job. It is the user's own firmware, it never leaves
 * their computer, and it is checked against the release's hash before it is used.
 */

import { sha256, type Base } from './image'

export interface StockMemory {
  save(base: Base, stock: Uint8Array): void
  /** The saved copy of `base`, or null if there is none or it fails its hash. */
  load(base: Base): Promise<Uint8Array | null>
}

const KEY = 'micromod.stock.v1'

/** Keeps the copy in this browser's local storage. */
export const browserMemory: StockMemory = {
  save(base, stock) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ sha256: base.sha256, data: toBase64(stock) }))
    } catch {
      // Storage is full or disabled. Installing still works; only resuming an interrupted install doesn't.
    }
  },

  async load(base) {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { sha256?: unknown; data?: unknown } | null
      if (saved?.sha256 !== base.sha256 || typeof saved.data !== 'string') return null
      const stock = fromBase64(saved.data)
      return stock.length === base.size && (await sha256(stock)) === base.sha256 ? stock : null
    } catch {
      return null
    }
  },
}

function toBase64(bytes: Uint8Array): string {
  let text = ''
  // In slices, because spreading the whole firmware into one call overflows the stack in some browsers.
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

function fromBase64(text: string): Uint8Array {
  const raw = atob(text)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}
