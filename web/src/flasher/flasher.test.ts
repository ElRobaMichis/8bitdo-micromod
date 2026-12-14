import { describe, expect, it } from 'vitest'
import { Bootloader, decodeReply, encodeRequest } from './bootloader'
import { compareVersions } from './catalog'
import { DEMO_MANIFEST, demoCatalog, syntheticEngine, syntheticStock } from './demo'
import { APP_ADDRESS, buildImage, equalBytes, parseManifest, recoverStock, sha256 } from './image'
import { inspect, install } from './install'
import type { StockMemory } from './memory'
import { SimulatedBootLink } from './simulator'
import { decrypt, encrypt, toDat } from './yichip'

// Expected values come from running tools/micromod.py on the same inputs.

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
const DAT_HEADER = { version: 105, address: 0x01018000, productId: 0x9020 }

describe('yichip cipher', () => {
  it('encrypts exactly like tools/micromod.py', async () => {
    const plain = new Uint8Array(1536).map((_, i) => (i * 37 + (i >> 8) * 11) & 0xff)
    const dat = toDat(plain, DAT_HEADER)
    expect(dat.length).toBe(1564)
    expect(hex(dat.subarray(0, 40))).toBe('690000000080010100060000209000000000000000000000000000005167629b9ed1cc363e77128a')
    expect(await sha256(dat)).toBe('89edd2eb0abf92ab3d4408f6f0c22dafb6ddf5fc7c549aad7ec53a65deb276c8')
  })

  it('decrypts what it encrypts', () => {
    const plain = new Uint8Array(2048).map((_, i) => (i * 131 + 7) & 0xff)
    expect(equalBytes(decrypt(encrypt(plain)), plain)).toBe(true)
  })
})

describe('image', () => {
  const release = parseManifest(DEMO_MANIFEST, 'demo:engine')

  it('builds the same image as tools/micromod.py', async () => {
    const stock = syntheticStock()
    expect(await sha256(stock)).toBe(DEMO_MANIFEST.base.sha256)
    const image = await buildImage(stock, syntheticEngine(), release)
    expect(image.length).toBe(82944)
    expect(await sha256(toDat(image, DAT_HEADER))).toBe('e091b9d19db2ed27e9de9fde25e38c6a91998f6dec68f8f0e7d6cd9113666817')
  })

  it('refuses an engine that does not belong to the release', async () => {
    const engine = syntheticEngine()
    engine[100] ^= 1
    await expect(buildImage(syntheticStock(), engine, release)).rejects.toThrow()
  })

  it('recovers the official firmware from a controller that runs MicroMod', async () => {
    const image = await buildImage(syntheticStock(), syntheticEngine(), release)
    const stock = await recoverStock(image, release.base, [release])
    expect(stock && equalBytes(stock, syntheticStock())).toBe(true)
  })

  it('does not mistake other firmware for the official one', async () => {
    const other = syntheticStock()
    other[1000] ^= 0xff
    expect(await recoverStock(other, release.base, [release])).toBeNull()
  })
})

describe('bootloader framing', () => {
  it('lays out requests like tools/micromod.py', () => {
    const write = encodeRequest({ command: 0x0003, data: new Uint8Array(32).map((_, i) => i), total: 0x16000, address: 0x01018020 })
    expect(hex(write)).toBe('050300000020006b570060010020800101000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f000000000000000000000000000000')
    const read = encodeRequest({ command: 0x0005, subcommand: 0x005b, length: 32, total: 32, address: 0x01018040 })
    expect(hex(read.subarray(0, 17))).toBe('0505005b00200000002000000040800101')
    const erase = encodeRequest({ command: 0x0004, crc: 0xffff, total: 0x16000, address: 0x01018000 })
    expect(hex(erase.subarray(0, 17))).toBe('05040000000000ffff0060010000800101')
  })

  it('reads replies two bytes in, with the payload at byte 18', () => {
    const report = new Uint8Array(64)
    report.set([0, 0, 0, 0, 8, 0, 2, 0], 0)
    report.set([0x20, 0x90], 18)
    expect(decodeReply(report)).toEqual({ status: 0, command: 8, data: new Uint8Array([0x20, 0x90]) })
  })
})

describe('install', () => {
  it('installs MicroMod, recognises it and puts the original back', async () => {
    const link = new SimulatedBootLink({ firmware: syntheticStock() })
    const boot = new Bootloader(link)
    const catalog = demoCatalog()
    const [release] = catalog.releases

    const before = await inspect(boot, catalog, () => undefined)
    expect(before.installed).toEqual({ kind: 'stock' })

    const phases = new Set<string>()
    await install(boot, before, release, catalog, (step) => phases.add(step.phase))
    expect([...phases]).toEqual(['prepare', 'erase', 'write', 'verify', 'finish'])
    const image = await buildImage(syntheticStock(), syntheticEngine(), release)
    expect(equalBytes(link.peek(APP_ADDRESS, image.length), image)).toBe(true)
    expect(link.reportedVersion).toBe(105)

    const after = await inspect(boot, catalog, () => undefined)
    expect(after.installed).toEqual({ kind: 'micromod', version: '1.0.0' })

    await install(boot, after, 'stock', catalog, () => undefined)
    expect(equalBytes(link.peek(APP_ADDRESS, 77824), syntheticStock())).toBe(true)
  })

  it('finishes an interrupted install from the firmware it kept', async () => {
    const saved = new Map<string, Uint8Array>()
    const memory: StockMemory = { save: (base, stock) => void saved.set(base.sha256, stock.slice()), load: async (base) => saved.get(base.sha256) ?? null }
    const catalog = demoCatalog()
    const [release] = catalog.releases
    await inspect(new Bootloader(new SimulatedBootLink({ firmware: syntheticStock() })), catalog, () => undefined, memory)

    const halfWritten = syntheticStock().fill(0xff, 30_000)
    const link = new SimulatedBootLink({ firmware: halfWritten })
    const boot = new Bootloader(link)
    await expect(inspect(boot, catalog, () => undefined)).rejects.toMatchObject({ code: 'unknown-firmware' })

    const resumed = await inspect(boot, catalog, () => undefined, memory)
    expect(resumed.installed).toEqual({ kind: 'unfinished' })
    await install(boot, resumed, release, catalog, () => undefined)
    const image = await buildImage(syntheticStock(), syntheticEngine(), release)
    expect(equalBytes(link.peek(APP_ADDRESS, image.length), image)).toBe(true)
  })

  it('leaves a controller with other firmware untouched', async () => {
    const other = syntheticStock()
    other[500] ^= 1
    const link = new SimulatedBootLink({ firmware: other })
    await expect(inspect(new Bootloader(link), demoCatalog(), () => undefined)).rejects.toMatchObject({ code: 'unknown-firmware' })
    expect(equalBytes(link.peek(APP_ADDRESS, other.length), other)).toBe(true)
  })
})

describe('catalog', () => {
  it('sorts versions numerically', () => {
    expect(['3.9.1', '3.10.0', '3.2.0'].sort(compareVersions)).toEqual(['3.2.0', '3.9.1', '3.10.0'])
  })
})
