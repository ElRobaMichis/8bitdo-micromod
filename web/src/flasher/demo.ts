/**
 * Stand-in firmware for the demo and the tests.
 *
 * The bytes are made up, except where MicroMod looks: the SDP record layout and the
 * instructions it patches match the official 1.05. `DEMO_MANIFEST` is what
 * `tools/micromod.py` produced for exactly these inputs, so the tests also prove that
 * the browser builds the same image as the Python tool.
 */

import type { Catalog } from './catalog'
import { APP_ADDRESS, parseManifest } from './image'

const STOCK_SIZE = 77824

/** A fake official firmware, 77,824 bytes like 1.05. */
export function syntheticStock(): Uint8Array {
  const out = new Uint8Array(STOCK_SIZE)
  for (let i = 0; i < out.length; i++) out[i] = (i * 73 + (i >> 7) * 19 + 11) & 0xff
  const put = (address: number, bytes: number[]) => out.set(bytes, address - APP_ADDRESS)
  const sdp = 0x0102a13f
  put(sdp + 13, [0x36, 0x01, 0xf0])
  put(sdp + 204, [0x09, 0x02, 0x06])
  put(sdp + 208, [0x80])
  put(sdp + 210, [0x70])
  put(sdp + 214, [0x60])
  put(sdp + 337, [0x09, 0x02, 0x07])
  put(0x0101fa2a, [0x0a, 0x22])
  put(0x01020448, [0xff, 0x21, 0xfd, 0x31])
  put(0x0101efaa, [0x06, 0x48, 0x00, 0x78])
  return out
}

/** A fake 4,000-byte engine. */
export function syntheticEngine(): Uint8Array {
  const out = new Uint8Array(4000)
  for (let i = 0; i < out.length; i++) out[i] = (i * 29 + 5) & 0xff
  return out
}

export const DEMO_MANIFEST = {
  schema: 1,
  version: '1.0.0',
  date: '2026-12-13',
  base: {
    firmware: '1.05',
    address: '0x01018000',
    size: 77824,
    sha256: '492289a2e0c8fcd796fcc11f33a837f09a89edcf03dc0f477f264b82ec1d8259',
    reportedVersion: 105,
  },
  patches: [
    { address: '0x0101EFAA', original: '06480078', patched: '0cf02df8' },
    { address: '0x0101F9F6', original: '3a83cc15', patched: '0bf005fb' },
    { address: '0x0101FA2A', original: '0a22', patched: '2246' },
    { address: '0x0101FB9C', original: 'dc256eb7', patched: '0bf032fa' },
    { address: '0x01020448', original: 'ff21fd31', patched: '97218900' },
    { address: '0x010205F8', original: '94dd266f', patched: '00c00201' },
    { address: '0x01023C96', original: 'cc155ea7', patched: '07f0b3f9' },
  ],
  engine: {
    file: 'micromod-1.0.0-engine.bin',
    address: '0x0102B000',
    size: 4000,
    sha256: 'a32d98925c7c83c8ddc22962f38ede9a7dc5ef8eec330a3cc2f05355c06625d9',
  },
  image: {
    size: 82944,
    sha256: 'a1fbbe0a2baac2e9e803a98f094067c27e1192875153dcd46165f55f9cfca4b9',
    reportedVersion: 105,
  },
}

/** The releases the demo offers, served from memory. */
export function demoCatalog(): Catalog {
  const release = parseManifest(DEMO_MANIFEST, 'demo:engine')
  return { releases: [release], engine: async () => syntheticEngine() }
}
