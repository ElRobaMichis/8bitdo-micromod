/**
 * Builds the MicroMod image in the browser, the same way `tools/micromod.py build` does,
 * from the official firmware already on the controller plus MicroMod's own engine.
 *
 * Releases never contain 8BitDo's firmware. A release manifest only lists hashes of the
 * official image and the few bytes MicroMod patches; the finished image is checked
 * against the hash the Python tool computed before anything is written.
 */

/** Where the application starts in flash. The bootloader sits below it. */
export const APP_ADDRESS = 0x01018000
/** Where the MicroMod engine is linked (`firmware/link.ld`), right after the official app. */
export const ENGINE_ADDRESS = 0x0102b000

export interface Patch {
  address: number
  original: Uint8Array
  patched: Uint8Array
}

/** The official firmware a release applies to. */
export interface Base {
  firmware: string
  address: number
  size: number
  sha256: string
  /** The number the bootloader's version slot holds for this firmware (105 = 1.05). */
  reportedVersion: number
}

export interface Release {
  version: string
  date: string
  prerelease: boolean
  notesUrl: string | null
  base: Base
  patches: Patch[]
  engine: { url: string; address: number; size: number; sha256: string }
  image: { size: number; sha256: string; reportedVersion: number }
}

/** The relocated Bluetooth SDP record that announces the mouse and VIA reports. */
const SDP = { address: 0x0102a13f, size: 508, insertAt: 337 }

/** 69-byte mouse (report 0x02) and 27-byte VIA raw HID (report 0x05) descriptors. */
const EXTRA_HID = fromHex(
  '05010902a10185020901a1000509190129051500250195057501810295017503810305010930093109381581257f750895038106050c0a38021581257f750895018106c0c0' +
    '0660ff0961a10185050962150026ff0095207508810209639102c0',
)

export function fromHex(hex: string): Uint8Array {
  if (hex.length % 2 || /[^0-9a-f]/i.test(hex)) throw new Error(`Not a hex string: ${hex.slice(0, 16)}`)
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

export async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/** Pads with 0xFF to a multiple of 512 bytes, like every region of the image. */
function pad512(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(Math.ceil(bytes.length / 512) * 512).fill(0xff)
  out.set(bytes)
  return out
}

/** Copies the official keyboard-mode SDP record and adds the mouse and VIA descriptors to it. */
export function buildSdpRecord(stock: Uint8Array): Uint8Array {
  const start = SDP.address - APP_ADDRESS
  const sdp = stock.slice(start, start + SDP.size)
  const at = (i: number, ...bytes: number[]) => bytes.every((b, k) => sdp[i + k] === b)
  if (!at(13, 0x36) || !at(204, 0x09, 0x02, 0x06) || !at(SDP.insertAt, 0x09, 0x02, 0x07)) {
    throw new Error('Unexpected keyboard-mode SDP record in the official firmware')
  }
  const grow = EXTRA_HID.length
  // Outer sequence length (big-endian u16 at +14), then the lengths that wrap the descriptor list.
  const outer = ((sdp[14] << 8) | sdp[15]) + grow
  sdp[14] = (outer >> 8) & 0xff
  sdp[15] = outer & 0xff
  for (const i of [208, 210, 214]) {
    if (sdp[i] + grow > 0xff) throw new Error('SDP length field overflow')
    sdp[i] += grow
  }
  return concat(sdp.subarray(0, SDP.insertAt), EXTRA_HID, sdp.subarray(SDP.insertAt))
}

/**
 * Official firmware + engine + SDP record, with the release's patches applied.
 * Throws unless the result is byte-for-byte the image the release was built and tested as.
 */
export async function buildImage(stock: Uint8Array, engine: Uint8Array, release: Release): Promise<Uint8Array> {
  const image = concat(stock, pad512(engine), pad512(buildSdpRecord(stock)))
  for (const p of release.patches) image.set(p.patched, p.address - APP_ADDRESS)
  if (image.length !== release.image.size || (await sha256(image)) !== release.image.sha256) {
    throw new Error(`The rebuilt MicroMod ${release.version} image does not match the release`)
  }
  return image
}

/**
 * Recovers the official firmware from what was read off a controller: as is, or with the
 * bytes any MicroMod release patched put back. Returns null when it is not that firmware.
 */
export async function recoverStock(dump: Uint8Array, base: Base, releases: Release[]): Promise<Uint8Array | null> {
  const app = dump.slice(0, base.size)
  if ((await sha256(app)) === base.sha256) return app
  for (const r of releases) for (const p of r.patches) app.set(p.original, p.address - base.address)
  return (await sha256(app)) === base.sha256 ? app : null
}

/** Reads a release manifest written by `tools/micromod.py package`. */
export function parseManifest(json: unknown, engineUrl: string, notesUrl: string | null = null): Release {
  const m = json as Record<string, any>
  if (!m || m.schema !== 1) throw new Error('Unsupported release manifest')
  const address = (s: string) => {
    if (!/^0x[0-9a-f]{8}$/i.test(s)) throw new Error(`Bad address in manifest: ${s}`)
    return parseInt(s, 16)
  }
  return {
    version: String(m.version),
    date: String(m.date),
    prerelease: String(m.version).includes('-'),
    notesUrl,
    base: {
      firmware: String(m.base.firmware),
      address: address(m.base.address),
      size: Number(m.base.size),
      sha256: String(m.base.sha256),
      reportedVersion: Number(m.base.reportedVersion),
    },
    patches: (m.patches as any[]).map((p) => ({ address: address(p.address), original: fromHex(p.original), patched: fromHex(p.patched) })),
    engine: { url: engineUrl, address: address(m.engine.address), size: Number(m.engine.size), sha256: String(m.engine.sha256) },
    image: { size: Number(m.image.size), sha256: String(m.image.sha256), reportedVersion: Number(m.image.reportedVersion) },
  }
}
