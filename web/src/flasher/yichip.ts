/**
 * The cipher the Yichip YC3121 bootloader expects for firmware writes.
 *
 * A straight port of `tools/micromod.py`, which adapts 8CryptDo (MIT, AeroModes; see THIRD_PARTY_NOTICES.md).
 * Firmware is sent to the bootloader encrypted; reading flash back returns plain bytes.
 * `yichip.test.ts` checks this file against vectors produced by the Python tool.
 */

/** Words per cipher block. Each block restarts the chaining. */
const BLOCK_WORDS = 128
/** Images are padded with 0xFF to a whole number of blocks. */
export const BLOCK_BYTES = BLOCK_WORDS * 4
/** `<IIII12s`: version, address, payload length, product id, 12 zero bytes. */
export const DAT_HEADER_SIZE = 28

const SEED_TABLE = new Uint16Array([
  0xf428, 0x50c3, 0x3071, 0x722a, 0x848d, 0x0dd7, 0x5b3e, 0x56ef, 0x3ad3, 0x510a, 0x0147, 0x417a,
  0x886c, 0x12ae, 0x3c9c, 0x5dd3, 0x2d6e, 0x615b, 0xd68b, 0x5bcc, 0xd3e3, 0x2d48, 0xc15b, 0xa342,
  0x5e54, 0x4d90, 0xaf30, 0x7a74, 0x05a8, 0x5e0b, 0x53b4, 0xc56a, 0xdb56, 0x6f88, 0x367e, 0x3814,
  0x4e53, 0x184e, 0x2227, 0x0024, 0x7705, 0x4fd0, 0x42ae, 0x71c5, 0x5004, 0xbff0, 0x1e71, 0x3330,
  0xf02a, 0x470b, 0x4142, 0x2ea0, 0x56ec, 0x424f, 0x7982, 0x1361, 0xd7c3, 0x0dc8, 0x1552, 0x5537,
  0xa2b9, 0x4e96, 0x7243, 0xa00a, 0xc620, 0xed93, 0xe24f, 0x82dc, 0x0be4, 0x240b, 0x7118, 0xdd34,
  0xf0d2, 0xe406, 0x7f07, 0xf800, 0x327b, 0xdb9c, 0x547a, 0xfcc2, 0x8835, 0x539a, 0x320d, 0xf492,
  0xe6ec, 0x26bc, 0x6fc3, 0xa9c8, 0x00e9, 0xc11b, 0xd224, 0x199a, 0x2484, 0x1f47, 0xce36, 0x2f14,
  0x9972, 0x6801, 0x6c86, 0x5c33, 0x8274, 0x0e1f, 0xf5f6, 0x885f, 0x02b3, 0x9605, 0x39bc, 0xdbbd,
  0x9e2d, 0xed7d, 0x5968, 0xe436, 0xa8dd, 0x1981, 0x5b9a, 0x93f4, 0x91d5, 0x4cbe, 0x5cfc, 0x8fc3,
  0x1484, 0x101c, 0x4251, 0x17bf, 0xfb91, 0xf156, 0x0b4a, 0x2205, 0x949f, 0x1e4e, 0xc9f0, 0xb66c,
  0xaccf, 0x5c44, 0xe3bb, 0x5bfd, 0xf3ec, 0xa47c, 0x6bc8, 0x46b3, 0xb5cd, 0xd223, 0x7022, 0x046f,
  0xb7c8, 0x0b51, 0xd416, 0x5041, 0x95d1, 0xb7f0, 0x456f, 0xec16, 0xe119, 0x8bd4, 0x43ad, 0xc04f,
  0x16b2, 0x802d, 0xd7e2, 0x16ac, 0x833f, 0x1660, 0x993e, 0xd4f4, 0x9ac7, 0xe9a1, 0x12a5, 0x0504,
  0x931e, 0xecc2, 0x157d, 0xe013, 0x8562, 0x8693, 0x9237, 0xd7f7, 0xc59d, 0xeac2, 0x7cd0, 0xba88,
  0x5bd1, 0x09b5, 0x9c15, 0xacc0, 0xaa02, 0x0fde, 0x434d, 0xe9e5, 0x8be7, 0x601e, 0x8b55, 0x2e39,
  0x1c1d, 0x0cdc, 0x1e81, 0xe405, 0x82af, 0xf6c2, 0x53e9, 0x3e0a, 0x09dd, 0x173e, 0xa207, 0xd23d,
  0x5ddf, 0x182e, 0x1a62, 0xc02e, 0xedb9, 0x0d6a, 0x6687, 0x37b4, 0x1edc, 0xeacd, 0xc515, 0x495b,
  0x39b2, 0x9972, 0x9e49, 0xac4e, 0xd364, 0x96b7, 0xbbb5, 0x412e, 0x8bb7, 0xa647, 0x3a9c, 0x93cf,
  0x0ad3, 0x388c, 0x9c1c, 0x8268, 0x0bcd, 0xc814, 0x6521, 0x608a, 0x7120, 0xdbca, 0xd2d0, 0xfa37,
  0xc9a5, 0x56c8, 0x2066, 0xf8c9, 0x1872, 0x352b, 0x1908, 0x991e, 0xa478, 0x45a3, 0x0e8c, 0x2486,
  0xe293, 0x8d55, 0x2912, 0x2129,
])

const INDEX_XOR = [
  [0x00, 0x82, 0x83, 0x81, 0x03, 0x81, 0x83, 0x81],
  [0x86, 0x83, 0x81, 0x82, 0x03, 0x05, 0x82, 0x82],
]

function rotr(x: number, r: number): number {
  r &= 31
  return r ? ((x >>> r) | (x << (32 - r))) >>> 0 : x >>> 0
}

function keystream(block: number, pos: number): number {
  const base = (Math.imul(block, 0x01200210) + (block >>> 8)) >>> 0
  const counter = (base + Math.imul(pos, 0xee97fafa)) >>> 0
  const e = (block + (block >>> 8)) & 0xff
  const si1 = e ^ INDEX_XOR[e >>> 7][e & 7]
  const e2 = e ^ 0xf9
  const si2 = e2 ^ INDEX_XOR[e2 >>> 7][e2 & 7]
  const key = ((SEED_TABLE[si1] << 16) | SEED_TABLE[si2]) >>> 0
  return (counter ^ rotr(key, 16 * pos)) >>> 0
}

const words = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

/** Pads a plain image with 0xFF to a whole number of cipher blocks. */
export function padImage(plain: Uint8Array): Uint8Array {
  const size = Math.ceil(plain.length / BLOCK_BYTES) * BLOCK_BYTES
  const out = new Uint8Array(size).fill(0xff)
  out.set(plain)
  return out
}

/** Encrypts a plain image (padded first) into the payload the bootloader accepts. */
export function encrypt(plain: Uint8Array): Uint8Array {
  const padded = padImage(plain)
  const src = words(padded)
  const out = new Uint8Array(padded.length)
  const dst = words(out)
  for (let i = 0; i < padded.length / 4; i++) {
    const pos = i % BLOCK_WORDS
    let word = src.getUint32(i * 4, true) ^ keystream(Math.floor(i / BLOCK_WORDS), pos)
    if (pos !== 0) word ^= rotr(dst.getUint32((i - 1) * 4, true), 18)
    dst.setUint32(i * 4, word >>> 0, true)
  }
  return out
}

/**
 * Decrypts one 32-bit word of a payload. `previous` is the encrypted word before it,
 * which the chaining needs everywhere except at the start of a block.
 */
export function decryptWord(index: number, word: number, previous: number): number {
  const pos = index % BLOCK_WORDS
  const unchained = pos === 0 ? word : word ^ rotr(previous, 18)
  return (unchained ^ keystream(Math.floor(index / BLOCK_WORDS), pos)) >>> 0
}

/** Decrypts a whole payload (without the .dat header). */
export function decrypt(payload: Uint8Array): Uint8Array {
  const src = words(payload)
  const out = new Uint8Array(payload.length)
  const dst = words(out)
  for (let i = 0; i < payload.length / 4; i++) {
    const previous = i > 0 ? src.getUint32((i - 1) * 4, true) : 0
    dst.setUint32(i * 4, decryptWord(i, src.getUint32(i * 4, true), previous), true)
  }
  return out
}

/** A complete `.dat` file, byte for byte what `tools/micromod.py build` writes. */
export function toDat(plain: Uint8Array, header: { version: number; address: number; productId: number }): Uint8Array {
  const payload = encrypt(plain)
  const out = new Uint8Array(DAT_HEADER_SIZE + payload.length)
  const view = words(out)
  view.setUint32(0, header.version, true)
  view.setUint32(4, header.address, true)
  view.setUint32(8, payload.length, true)
  view.setUint32(12, header.productId, true)
  out.set(payload, DAT_HEADER_SIZE)
  return out
}
