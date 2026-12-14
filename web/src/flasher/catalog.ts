/**
 * The firmware versions the installer can offer.
 *
 * The site publishes every GitHub release under `firmware/` (see .github/workflows/pages.yml):
 * `firmware/index.json` lists them with their manifests, next to each release's engine.
 */

import { FlashError } from './bootloader'
import { parseManifest, sha256, type Release } from './image'

export interface Catalog {
  /** Newest first. */
  releases: Release[]
  /** Downloads a release's engine and checks its hash. */
  engine(release: Release): Promise<Uint8Array>
}

interface IndexEntry {
  tag: string
  manifest: unknown
  engine: string
}

interface IndexFile {
  schema: number
  repository: string | null
  releases: IndexEntry[]
}

/** Compares dotted versions numerically ("3.10.0" sorts after "3.9.1"). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.-]/).map((x) => parseInt(x, 10) || 0)
  const pb = b.split(/[.-]/).map((x) => parseInt(x, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d) return d
  }
  return 0
}

/** Fetches the published releases. A site without any yet gives an empty list. */
export async function loadCatalog(root = `${import.meta.env.BASE_URL}firmware/`): Promise<Catalog> {
  let index: IndexFile
  try {
    const res = await fetch(`${root}index.json`, { cache: 'no-cache' })
    if (res.status === 404) return { releases: [], engine: () => Promise.reject(new FlashError('no-releases')) }
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    index = (await res.json()) as IndexFile
  } catch (err) {
    throw new FlashError('download', err instanceof Error ? err.message : String(err))
  }
  if (index.schema !== 1) throw new FlashError('download', 'Unsupported firmware index')

  const releases = index.releases
    .map((r) => {
      const notes = index.repository ? `https://github.com/${index.repository}/releases/tag/${r.tag}` : null
      return parseManifest(r.manifest, new URL(r.engine, new URL(root, location.href)).href, notes)
    })
    .sort((a, b) => compareVersions(b.version, a.version))

  return {
    releases,
    async engine(release) {
      let bytes: Uint8Array
      try {
        const res = await fetch(release.engine.url)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        bytes = new Uint8Array(await res.arrayBuffer())
      } catch (err) {
        throw new FlashError('download', err instanceof Error ? err.message : String(err))
      }
      if (bytes.length !== release.engine.size || (await sha256(bytes)) !== release.engine.sha256) {
        throw new FlashError('download', `The MicroMod ${release.version} engine failed its checksum`)
      }
      return bytes
    },
  }
}
