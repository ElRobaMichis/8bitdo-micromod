/**
 * Checks the browser build against the real 8BitDo 1.05.
 *
 * Runs only after `python tools/micromod.py package` has put the official firmware and a
 * release in build/ (the release workflow does this before publishing). The firmware
 * itself is never committed.
 */

import { describe, expect, it } from 'vitest'
import { buildImage, equalBytes, parseManifest, sha256 } from './image'
import { DAT_HEADER_SIZE, decrypt, encrypt } from './yichip'

// Node's fs, loaded without adding Node's types to the browser project.
const fs: {
  existsSync(path: URL): boolean
  readdirSync(path: URL): string[]
  readFileSync(path: URL): Uint8Array
} = await import(/* @vite-ignore */ `node:${'fs'}`)

const build = new URL('../../../build/', import.meta.url)
const stockDat = new URL('stock_micro_v1.05.dat', build)
const releaseDir = new URL('release/', build)
const manifestName = fs.existsSync(releaseDir) ? fs.readdirSync(releaseDir).find((f) => /^micromod-.+\.json$/.test(f)) : undefined
const read = (path: URL) => new Uint8Array(fs.readFileSync(path))

describe.skipIf(!fs.existsSync(stockDat) || !manifestName)('the real official 1.05', () => {
  it('rebuilds the packaged MicroMod image byte for byte', async () => {
    const json = JSON.parse(new TextDecoder().decode(read(new URL(manifestName!, releaseDir))))
    const release = parseManifest(json, '')
    const payload = read(stockDat).subarray(DAT_HEADER_SIZE)
    const stock = decrypt(payload).subarray(0, release.base.size)
    expect(await sha256(stock)).toBe(release.base.sha256)
    // Encrypting the official firmware again gives back 8BitDo's own file, so a restore is exact.
    expect(equalBytes(encrypt(stock), payload)).toBe(true)

    const engine = read(new URL(json.engine.file, releaseDir))
    const image = await buildImage(stock, engine, release)
    expect(equalBytes(image, read(new URL(`micromod-${release.version}.bin`, build)))).toBe(true)
  })
})
