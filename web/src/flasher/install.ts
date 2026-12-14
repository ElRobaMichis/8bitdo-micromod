/**
 * Reading a controller and installing firmware on it.
 *
 * Nothing is erased until the firmware on the controller has been read and recognised
 * and the new image has been built and checked. If an install stops halfway, the
 * bootloader is untouched and the official firmware kept from the first read (see
 * `memory.ts`) lets the installer run again and finish.
 */

import { Bootloader, FlashError, MICRO_PRODUCT_ID } from './bootloader'
import type { Catalog } from './catalog'
import { APP_ADDRESS, buildImage, equalBytes, recoverStock, sha256, type Base, type Release } from './image'
import type { StockMemory } from './memory'
import { encrypt, padImage } from './yichip'

export type Phase = 'read' | 'prepare' | 'erase' | 'write' | 'verify' | 'finish'

export interface Step {
  phase: Phase
  done: number
  total: number
}

export type OnStep = (step: Step) => void

/** What the controller runs. `unfinished`: nothing recognisable, as after an interrupted install. */
export type Installed = { kind: 'stock' } | { kind: 'micromod'; version: string | null } | { kind: 'unfinished' }

export interface Inspection {
  /** The official firmware, recovered from the controller and checked against its hash. */
  stock: Uint8Array
  base: Base
  installed: Installed
  /** The releases that apply to this controller's firmware, newest first. */
  releases: Release[]
}

/** What to install: a MicroMod release, or 8BitDo's own firmware back. */
export type Target = Release | 'stock'

/**
 * Reads the controller and works out which firmware it runs. With a `memory`, the
 * official firmware is saved whenever it is recovered, and used when nothing is.
 */
export async function inspect(boot: Bootloader, catalog: Catalog, onStep: OnStep, memory?: StockMemory): Promise<Inspection> {
  if (!catalog.releases.length) throw new FlashError('no-releases')
  const id = await boot.identify()
  if (id !== null && id !== MICRO_PRODUCT_ID) throw new FlashError('not-micro', `Product id 0x${id.toString(16)}`)

  const bases = [...new Map(catalog.releases.map((r) => [r.base.sha256, r.base])).values()]
  const engineEnd = (r: Release) => r.engine.address - APP_ADDRESS + r.engine.size
  // The engine is linked right after the official app, so one read covers both.
  const size = Math.max(...bases.map((b) => b.size), ...catalog.releases.map(engineEnd))
  const dump = await boot.read(APP_ADDRESS, size, (done, total) => onStep({ phase: 'read', done, total }))

  for (const base of bases) {
    const releases = catalog.releases.filter((r) => r.base.sha256 === base.sha256)
    const stock = await recoverStock(dump, base, releases)
    if (!stock) continue
    memory?.save(base, stock)
    if (equalBytes(dump.subarray(0, base.size), stock)) return { stock, base, releases, installed: { kind: 'stock' } }

    let version: string | null = null
    for (const r of releases) {
      const at = r.engine.address - APP_ADDRESS
      if ((await sha256(dump.subarray(at, at + r.engine.size))) === r.engine.sha256) {
        version = r.version
        break
      }
    }
    return { stock, base, releases, installed: { kind: 'micromod', version } }
  }

  for (const base of bases) {
    const stock = await memory?.load(base)
    if (stock) return { stock, base, releases: catalog.releases.filter((r) => r.base.sha256 === base.sha256), installed: { kind: 'unfinished' } }
  }
  throw new FlashError('unknown-firmware')
}

/** Erases the app, writes the new one, reads it all back and restarts the controller. */
export async function install(boot: Bootloader, controller: Inspection, target: Target, catalog: Catalog, onStep: OnStep): Promise<void> {
  onStep({ phase: 'prepare', done: 0, total: 1 })
  let image = controller.stock
  let reportedVersion = controller.base.reportedVersion
  if (target !== 'stock') {
    const engine = await catalog.engine(target)
    try {
      image = await buildImage(controller.stock, engine, target)
    } catch (err) {
      throw new FlashError('build', err instanceof Error ? err.message : String(err))
    }
    reportedVersion = target.image.reportedVersion
  }
  const plain = padImage(image)
  const payload = encrypt(plain)

  onStep({ phase: 'erase', done: 0, total: 1 })
  await boot.erase(APP_ADDRESS, payload.length)
  await boot.write(APP_ADDRESS, payload, (done, total) => onStep({ phase: 'write', done, total }))
  const written = await boot.read(APP_ADDRESS, plain.length, (done, total) => onStep({ phase: 'verify', done, total }))
  if (!equalBytes(written, plain)) throw new FlashError('verify')

  onStep({ phase: 'finish', done: 0, total: 1 })
  await boot.setVersion(reportedVersion)
  await boot.reset()
}
