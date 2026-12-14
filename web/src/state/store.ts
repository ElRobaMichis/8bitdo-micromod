import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ButtonId } from '../lib/buttons'
import type { OsFlavor } from '../lib/keycodes'
import { MACRO_COUNT, MACRO_SLOT_SIZE } from '../lib/macro'
import {
  OFF_DISABLE_SLEEP,
  OFF_STEALTH,
  diffRanges,
  emptyExtraLayers,
  equalBytes,
  materializeFactory,
  setByte,
  writeExtraSlot,
  writeSlot,
  type EditableLayer,
  type ExtraLayers,
  type LayerIndex,
  type Slot4,
} from '../lib/record'
import { BleTransport } from '../transport/ble'
import { DEMO_MACRO_NAMES, demoSeed } from '../transport/demo-seed'
import { SimulatedMicro } from '../transport/sim'
import { TransportError, type DeviceInfo, type Progress, type Transport, type TransportKind } from '../transport/types'
import { ViaTransport } from '../transport/via'

export type View = 'keymap' | 'macros' | 'library' | 'device'
export type Lang = 'en' | 'es'
export type Shell = 'blue' | 'green' | 'pink' | 'graphite'
/** 'system' follows the computer's light or dark mode. */
export type Theme = 'system' | 'light' | 'dark'
export type PaletteTab = 'keys' | 'media' | 'mouse' | 'layers' | 'powers' | 'macros'
export type Status = 'idle' | 'connecting' | 'syncing' | 'ready' | 'lost' | 'saving'

export interface Toast {
  id: number
  kind: 'info' | 'success' | 'error' | 'live'
  title: string
  body?: string
}

interface Snapshot {
  record: Uint8Array
  extraLayers: ExtraLayers
  macros: Uint8Array[]
  key?: string
  at: number
}

export interface StoreState {
  // session
  transport: Transport | null
  info: DeviceInfo | null
  status: Status
  progress: Progress | null
  // data
  record: Uint8Array
  deviceRam: Uint8Array | null
  deviceFlash: Uint8Array | null
  extraLayers: ExtraLayers
  extraRam: ExtraLayers | null
  extraFlash: ExtraLayers | null
  macros: Uint8Array[]
  macroRam: Uint8Array[] | null
  macroFlash: Uint8Array[] | null
  macroNames: string[]
  inflight: number
  lastAckAt: number
  lastAckSlot: string | null
  flashedAt: number
  past: Snapshot[]
  future: Snapshot[]
  // ui
  view: View
  layer: LayerIndex
  selected: ButtonId | null
  hovered: ButtonId | null
  argTarget: number | null
  paletteTab: PaletteTab
  paletteOpen: boolean
  listen: boolean
  pressed: ButtonId[]
  selectedMacro: number
  os: OsFlavor
  lang: Lang
  shell: Shell
  theme: Theme
  toasts: Toast[]
  confirm: ConfirmRequest | null
  /** The firmware installer is open (also reachable as `#install`). */
  installer: boolean
}

export interface ConfirmRequest {
  title: string
  body: string
  confirmLabel: string
  tone?: 'danger' | 'brass'
  onConfirm: () => void
}

const emptyMacros = () => Array.from({ length: MACRO_COUNT }, () => new Uint8Array(MACRO_SLOT_SIZE))

const detectOs = (): OsFlavor => (/Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? 'mac' : 'win')
const detectLang = (): Lang => (navigator.language?.toLowerCase().startsWith('es') ? 'es' : 'en')

export const useStore = create<StoreState>()(
  persist(
    (): StoreState =>
      ({
        transport: null,
        info: null,
        status: 'idle',
        progress: null,
        record: new Uint8Array(180),
        deviceRam: null,
        deviceFlash: null,
        extraLayers: emptyExtraLayers(),
        extraRam: null,
        extraFlash: null,
        macros: emptyMacros(),
        macroRam: null,
        macroFlash: null,
        macroNames: Array(MACRO_COUNT).fill(''),
        inflight: 0,
        lastAckAt: 0,
        lastAckSlot: null,
        flashedAt: 0,
        past: [],
        future: [],
        view: 'keymap',
        layer: 0,
        selected: null,
        hovered: null,
        argTarget: null,
        paletteTab: 'keys',
        paletteOpen: true,
        listen: false,
        pressed: [],
        selectedMacro: 0,
        os: detectOs(),
        lang: detectLang(),
        shell: 'blue',
        theme: 'system',
        toasts: [],
        confirm: null,
        installer: typeof location !== 'undefined' && location.hash === '#install',
      }),
    {
      name: 'micromod.ui.v1',
      partialize: (s) => ({ os: s.os, lang: s.lang, shell: s.shell, theme: s.theme, paletteOpen: s.paletteOpen }),
    },
  ),
)

const get = useStore.getState
const set = useStore.setState

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------
let toastSeq = 0
export function toast(t: Omit<Toast, 'id'>, ttl = 3600) {
  const id = ++toastSeq
  set((s) => ({ toasts: [...s.toasts.slice(-3), { ...t, id }] }))
  setTimeout(() => dismissToast(id), ttl)
  return id
}
export function dismissToast(id: number) {
  set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }))
}

const tr = (en: string, es: string) => (get().lang === 'es' ? es : en)

// ---------------------------------------------------------------------------
// Macro names (UI metadata — the controller only stores bytes)
// ---------------------------------------------------------------------------
const namesKey = (kind: TransportKind) => `micromod.macroNames.${kind}`
function loadMacroNames(kind: TransportKind): string[] {
  try {
    const raw = localStorage.getItem(namesKey(kind))
    if (raw) {
      const arr = JSON.parse(raw) as string[]
      return Array.from({ length: MACRO_COUNT }, (_, i) => arr[i] ?? '')
    }
  } catch {
    /* ignore */
  }
  return kind === 'demo' ? [...DEMO_MACRO_NAMES] : Array(MACRO_COUNT).fill('')
}
export function setMacroName(id: number, name: string) {
  const names = get().macroNames.slice()
  names[id] = name.slice(0, 32)
  set({ macroNames: names })
  const kind = get().transport?.kind
  if (kind) localStorage.setItem(namesKey(kind), JSON.stringify(names))
}

// ---------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------
let detach: (() => void) | null = null

export async function connect(kind: TransportKind, device?: HIDDevice) {
  if (get().status === 'connecting' || get().status === 'syncing') return
  set({ status: 'connecting', progress: null })
  let transport: Transport
  try {
    if (kind === 'via') transport = device ? await ViaTransport.open(device) : await ViaTransport.request()
    else if (kind === 'ble') transport = await BleTransport.request()
    else {
      const sim = new SimulatedMicro(demoSeed)
      await sim.open()
      transport = new ViaTransport(sim, 'demo')
    }
  } catch (err) {
    set({ status: 'idle' })
    const cancelled = err instanceof DOMException && (err.name === 'NotFoundError' || err.name === 'AbortError')
    if (!cancelled && !(err instanceof TransportError && err.code === 'cancelled')) {
      toast({ kind: 'error', title: tr('Could not connect', 'No se pudo conectar'), body: err instanceof Error ? err.message : String(err) }, 6000)
    }
    return
  }

  try {
    set({ status: 'syncing', progress: { phase: 'handshake', done: 0, total: 1 } })
    const info = await transport.info()
    const rec = await transport.readRecord((p) => set({ progress: p }))
    let extraLayers = emptyExtraLayers()
    if (info.supports4Layers && transport.readExtraLayer) {
      extraLayers = [await transport.readExtraLayer(0), await transport.readExtraLayer(1)]
    }
    let macros: Uint8Array[] = emptyMacros()
    if (transport.supportsMacros && transport.readMacro) {
      macros = []
      for (let i = 0; i < MACRO_COUNT; i++) {
        macros.push(await transport.readMacro(i))
        set({ progress: { phase: 'macros', done: i + 1, total: MACRO_COUNT } })
      }
    }
    detach?.()
    detach = transport.onDisconnect(() => {
      if (get().transport === transport) {
        set({ status: 'lost' })
        toast({ kind: 'error', title: tr('Controller disconnected', 'Mando desconectado'), body: tr('Your edits are kept here. Reconnect to continue.', 'Tus cambios siguen aquí. Vuelve a conectar para continuar.') }, 6000)
      }
    })
    set({
      transport,
      info,
      status: 'ready',
      progress: null,
      record: rec.slice(),
      deviceRam: transport.live ? rec.slice() : null,
      deviceFlash: rec.slice(),
      extraLayers: [extraLayers[0].slice(), extraLayers[1].slice()],
      extraRam: info.supports4Layers ? [extraLayers[0].slice(), extraLayers[1].slice()] : null,
      extraFlash: info.supports4Layers ? [extraLayers[0].slice(), extraLayers[1].slice()] : null,
      macros: macros.map((m) => m.slice()),
      macroRam: transport.supportsMacros ? macros.map((m) => m.slice()) : null,
      macroFlash: transport.supportsMacros ? macros.map((m) => m.slice()) : null,
      macroNames: loadMacroNames(kind),
      past: [],
      future: [],
      selected: null,
      argTarget: null,
      layer: 0,
      view: 'keymap',
    })
    toast({
      kind: 'live',
      title: kind === 'demo' ? tr('Virtual Micro ready', 'Micro virtual listo') : tr('Connected', 'Conectado'),
      body: `${info.productName} · ${info.firmwareLabel}`,
    })
  } catch (err) {
    await transport.close().catch(() => undefined)
    set({ status: 'idle', progress: null })
    toast({ kind: 'error', title: tr('Couldn’t read the controller', 'No se pudo leer el mando'), body: err instanceof Error ? err.message : String(err) }, 7000)
  }
}

export async function disconnect() {
  const t = get().transport
  detach?.()
  detach = null
  set({ transport: null, info: null, status: 'idle', deviceRam: null, deviceFlash: null, extraLayers: emptyExtraLayers(), extraRam: null, extraFlash: null, macroRam: null, macroFlash: null, past: [], future: [], selected: null, listen: false })
  await t?.close().catch(() => undefined)
}

/** Re-read everything from the controller, discarding local edits. */
export async function reloadFromDevice() {
  const t = get().transport
  if (!t) return
  set({ status: 'syncing', progress: { phase: 'config', done: 0, total: 1 } })
  try {
    const info = await t.info()
    const rec = await t.readRecord((p) => set({ progress: p }))
    let extraLayers = emptyExtraLayers()
    if (info.supports4Layers && t.readExtraLayer) {
      extraLayers = [await t.readExtraLayer(0), await t.readExtraLayer(1)]
    }
    const macros = t.supportsMacros && t.readMacro ? await Promise.all(Array.from({ length: MACRO_COUNT }, (_, i) => t.readMacro!(i))) : get().macros
    set({
      info,
      record: rec.slice(),
      deviceRam: t.live ? rec.slice() : null,
      deviceFlash: rec.slice(),
      extraLayers: [extraLayers[0].slice(), extraLayers[1].slice()],
      extraRam: info.supports4Layers ? [extraLayers[0].slice(), extraLayers[1].slice()] : null,
      extraFlash: info.supports4Layers ? [extraLayers[0].slice(), extraLayers[1].slice()] : null,
      macros: macros.map((m) => m.slice()),
      macroRam: t.supportsMacros ? macros.map((m) => m.slice()) : null,
      macroFlash: t.supportsMacros ? macros.map((m) => m.slice()) : null,
      status: 'ready',
      progress: null,
      past: [],
      future: [],
    })
  } catch (err) {
    set({ status: 'ready', progress: null })
    toast({ kind: 'error', title: tr('Couldn’t read the controller again', 'No se pudo volver a leer el mando'), body: String(err) })
  }
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------
function snapshot(key?: string): Snapshot {
  const s = get()
  return { record: s.record, extraLayers: [s.extraLayers[0].slice(), s.extraLayers[1].slice()], macros: s.macros, key, at: Date.now() }
}

function pushHistory(key?: string) {
  const s = get()
  const last = s.past[s.past.length - 1]
  if (key && last?.key === key && Date.now() - last.at < 1200) {
    last.at = Date.now()
    return
  }
  set({ past: [...s.past.slice(-99), snapshot(key)], future: [] })
}

export function undo() {
  const s = get()
  const prev = s.past[s.past.length - 1]
  if (!prev) return
  set({ past: s.past.slice(0, -1), future: [snapshot(), ...s.future], record: prev.record, extraLayers: prev.extraLayers, macros: prev.macros })
  scheduleSync()
}

export function redo() {
  const s = get()
  const next = s.future[0]
  if (!next) return
  set({ future: s.future.slice(1), past: [...s.past, snapshot()], record: next.record, extraLayers: next.extraLayers, macros: next.macros })
  scheduleSync()
}

// ---------------------------------------------------------------------------
// Edits
// ---------------------------------------------------------------------------
export function assignSlot(layer: EditableLayer, slot: number, keys: Slot4) {
  if (layer >= 2) {
    const { extraLayers } = get()
    const next = writeExtraSlot(extraLayers, layer as 2 | 3, slot, keys)
    if (equalBytes(next[0], extraLayers[0]) && equalBytes(next[1], extraLayers[1])) return
    pushHistory()
    set({ extraLayers: next })
    scheduleSync()
    return
  }
  const { record } = get()
  const next = writeSlot(record, layer as 0 | 1, slot, keys)
  if (equalBytes(next, record)) return
  pushHistory()
  set({ record: next })
  scheduleSync()
}

export function setSetting(which: 'sleep' | 'stealth', on: boolean) {
  const off = which === 'sleep' ? OFF_DISABLE_SLEEP : OFF_STEALTH
  const next = setByte(get().record, off, on ? 1 : 0)
  if (equalBytes(next, get().record)) return
  pushHistory()
  set({ record: next })
  scheduleSync()
}

export function replaceRecord(rec: Uint8Array, macros?: Uint8Array[], names?: string[]) {
  pushHistory()
  set({ record: rec.slice(), ...(macros && get().transport?.supportsMacros ? { macros: macros.map((m) => m.slice()) } : {}) })
  if (names) names.forEach((n, i) => n && setMacroName(i, n))
  scheduleSync()
}

export function updateMacro(id: number, bytes: Uint8Array, coalesceKey?: string) {
  const cur = get().macros[id]
  if (equalBytes(cur, bytes)) return
  pushHistory(coalesceKey ? `macro:${id}:${coalesceKey}` : undefined)
  const macros = get().macros.slice()
  macros[id] = bytes.slice()
  set({ macros })
  scheduleSync(coalesceKey ? 350 : 0)
}

export function revertToSaved() {
  const s = get()
  if (!s.deviceFlash) return
  pushHistory()
  set({
    record: s.deviceFlash.slice(),
    ...(s.extraFlash ? { extraLayers: [s.extraFlash[0].slice(), s.extraFlash[1].slice()] } : {}),
    ...(s.macroFlash ? { macros: s.macroFlash.map((m) => m.slice()) } : {}),
  })
  scheduleSync()
}

/** Make sure the working copy holds the factory map explicitly (no-op when already custom). */
export function ensureCustom() {
  const r = get().record
  const m = materializeFactory(r)
  if (m !== r) set({ record: m })
}

// ---------------------------------------------------------------------------
// Live sync engine — diff working copy against the mirror of the controller's RAM
// ---------------------------------------------------------------------------
let timer: ReturnType<typeof setTimeout> | null = null
let running = false
let again = false
let idleWaiters: (() => void)[] = []

export function scheduleSync(delay = 0) {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    void flushSync()
  }, delay)
}

function waitIdle(): Promise<void> {
  if (!running && !timer) return Promise.resolve()
  if (timer) {
    clearTimeout(timer)
    timer = null
    void flushSync()
  }
  return new Promise((r) => idleWaiters.push(r))
}

function slotOfOffset(off: number): { layer: EditableLayer; slot: number } | null {
  if (off >= 0x0c && off < 0x5c) return { layer: 0, slot: Math.floor((off - 0x0c) / 4) }
  if (off >= 0x64 && off < 0xb4) return { layer: 1, slot: Math.floor((off - 0x64) / 4) }
  return null
}

async function flushSync() {
  if (running) {
    again = true
    return
  }
  running = true
  try {
    do {
      again = false
      const s = get()
      const t = s.transport
      if (!t || !t.live || !s.deviceRam || s.status === 'lost') break
      const target = s.record
      const ram = s.deviceRam.slice()
      const ranges = diffRanges(ram, target)
      // Single-slot edits with flags already set → SET_BTN
      const flagsOn = (l: EditableLayer) =>
        [0x04, 0x08, ...(l === 1 ? [0x5c, 0x60] : [])].every((o) => ram[o] === 0x11 && ram[o + 1] === 0x09 && ram[o + 2] === 0x20 && ram[o + 3] === 0x20)
      const singleSlot = (() => {
        if (ranges.length !== 1) return null
        const r = ranges[0]
        const a = slotOfOffset(r.offset)
        const b = slotOfOffset(r.offset + r.length - 1)
        if (!a || !b || a.layer !== b.layer || a.slot !== b.slot || a.slot === 19) return null
        return flagsOn(a.layer) ? a : null
      })()

      if (singleSlot && t.setButton) {
        const base = (singleSlot.layer === 1 ? 0x64 : 0x0c) + singleSlot.slot * 4
        const keys = [...target.subarray(base, base + 4)]
        set((st) => ({ inflight: st.inflight + 1 }))
        try {
          await t.setButton(singleSlot.layer, singleSlot.slot, keys)
          ram.set(keys, base)
        } finally {
          set((st) => ({ inflight: st.inflight - 1 }))
        }
        set({ deviceRam: ram.slice(), lastAckAt: Date.now(), lastAckSlot: `${singleSlot.layer}:${singleSlot.slot}` })
      } else if (ranges.length && t.writeRange) {
        for (const r of ranges) {
          const bytes = target.slice(r.offset, r.offset + r.length)
          set((st) => ({ inflight: st.inflight + 1 }))
          try {
            await t.writeRange(r.offset, bytes)
            ram.set(bytes, r.offset)
          } finally {
            set((st) => ({ inflight: st.inflight - 1 }))
          }
          set({ deviceRam: ram.slice(), lastAckAt: Date.now(), lastAckSlot: null })
        }
      }

      // Extra editable layers (Layer 2 & Layer 3)
      if (t.writeExtraLayerRange && s.extraRam) {
        const eram: ExtraLayers = [s.extraRam[0].slice(), s.extraRam[1].slice()]
        let touched = false
        for (const idx of [0, 1] as const) {
          const want = get().extraLayers[idx]
          for (const r of diffRanges(eram[idx], want, 24, 2)) {
            const bytes = want.slice(r.offset, r.offset + r.length)
            set((st) => ({ inflight: st.inflight + 1 }))
            try {
              await t.writeExtraLayerRange(idx, r.offset, bytes)
              eram[idx].set(bytes, r.offset)
              touched = true
            } finally {
              set((st) => ({ inflight: st.inflight - 1 }))
            }
          }
        }
        if (touched) set({ extraRam: eram, lastAckAt: Date.now() })
      }

      // Macros
      if (t.supportsMacros && t.writeMacroRange && s.macroRam) {
        const mram = s.macroRam.map((m) => m.slice())
        let touched = false
        for (let id = 0; id < MACRO_COUNT; id++) {
          const want = get().macros[id]
          for (const r of diffRanges(mram[id], want, 24, 4)) {
            const bytes = want.slice(r.offset, r.offset + r.length)
            set((st) => ({ inflight: st.inflight + 1 }))
            try {
              await t.writeMacroRange(id, r.offset, bytes)
              mram[id].set(bytes, r.offset)
              touched = true
            } finally {
              set((st) => ({ inflight: st.inflight - 1 }))
            }
          }
        }
        if (touched) set({ macroRam: mram, lastAckAt: Date.now() })
      }
      if (!equalBytes(get().record, target)) again = true
    } while (again)
  } catch (err) {
    toast({ kind: 'error', title: tr('Couldn’t send the change', 'No se pudo enviar el cambio'), body: err instanceof Error ? err.message : String(err) }, 6000)
  } finally {
    running = false
    const w = idleWaiters
    idleWaiters = []
    w.forEach((r) => r())
  }
}

// ---------------------------------------------------------------------------
// Save (commit to flash)
// ---------------------------------------------------------------------------
export function isDirty(s: StoreState = get()): boolean {
  if (!s.deviceFlash) return false
  if (!equalBytes(s.record, s.deviceFlash)) return true
  if (s.extraFlash && (!equalBytes(s.extraLayers[0], s.extraFlash[0]) || !equalBytes(s.extraLayers[1], s.extraFlash[1]))) return true
  if (s.macroFlash && s.macros.some((m, i) => !equalBytes(m, s.macroFlash![i]))) return true
  return false
}

export function dirtyCount(s: StoreState): number {
  if (!s.deviceFlash) return 0
  let n = 0
  for (let off = 0x0c; off < 0xb4; off += 4) {
    if (off === 0x58 || (off >= 0x5c && off < 0x64)) continue
    for (let i = 0; i < 4; i++) {
      if (s.record[off + i] !== s.deviceFlash[off + i]) {
        n++
        break
      }
    }
  }
  if (s.record[0x03] !== s.deviceFlash[0x03]) n++
  if (s.record[0x58] !== s.deviceFlash[0x58]) n++
  if (s.extraFlash) {
    for (const idx of [0, 1] as const) {
      for (let off = 0; off < 80; off += 4) {
        for (let i = 0; i < 4; i++) {
          if (s.extraLayers[idx][off + i] !== s.extraFlash[idx][off + i]) {
            n++
            break
          }
        }
      }
    }
  }
  if (s.macroFlash) n += s.macros.filter((m, i) => !equalBytes(m, s.macroFlash![i])).length
  return n
}

export async function save() {
  const s = get()
  const t = s.transport
  if (!t || !isDirty(s) || s.status === 'saving') return
  set({ status: 'saving' })
  try {
    if (t.live) {
      await waitIdle()
      const cur = get()
      if (!equalBytes(cur.record, cur.deviceFlash) && t.commit) {
        set({ progress: { phase: 'commit', done: 0, total: 1 } })
        await t.commit()
        set({ deviceFlash: get().deviceRam?.slice() ?? cur.record.slice() })
      }
      if (cur.extraFlash && (!equalBytes(cur.extraLayers[0], cur.extraFlash[0]) || !equalBytes(cur.extraLayers[1], cur.extraFlash[1])) && t.commitExtraLayers) {
        await t.commitExtraLayers()
        const er = get().extraRam
        set({ extraFlash: er ? [er[0].slice(), er[1].slice()] : [cur.extraLayers[0].slice(), cur.extraLayers[1].slice()] })
      }
      if (cur.macroFlash && cur.macros.some((m, i) => !equalBytes(m, cur.macroFlash![i])) && t.commitMacros) {
        await t.commitMacros()
        set({ macroFlash: get().macroRam?.map((m) => m.slice()) ?? cur.macros.map((m) => m.slice()) })
      }
    } else if (t.writeRecordAndSave) {
      const rec = s.record.slice()
      await t.writeRecordAndSave(rec, (p) => set({ progress: p }))
      set({ deviceFlash: rec })
    }
    set({ status: 'ready', progress: null, flashedAt: Date.now() })
    toast({ kind: 'success', title: tr('Saved to the controller', 'Guardado en el mando'), body: tr('Your changes stay even when it turns off.', 'Tus cambios se mantienen aunque lo apagues.') })
  } catch (err) {
    set({ status: 'ready', progress: null })
    toast({ kind: 'error', title: tr('Save failed', 'No se pudo guardar'), body: err instanceof Error ? err.message : String(err) }, 7000)
  }
}

// ---------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------
export function selectButton(id: ButtonId | null) {
  set({ selected: id, argTarget: null })
}
export function setLayer(layer: LayerIndex) {
  set({ layer, argTarget: null })
}
export function setView(view: View) {
  set({ view })
}

// ---------------------------------------------------------------------------
// Firmware installer
// ---------------------------------------------------------------------------
let installing = false

/** While firmware is being written the installer cannot be left. */
export function setInstalling(busy: boolean) {
  installing = busy
}
export function isInstalling() {
  return installing
}

export function openInstaller() {
  if (get().transport) void disconnect()
  set({ installer: true })
  if (location.hash !== '#install') history.pushState(null, '', '#install')
}

/** Opens the installer, asking first when that would throw away unsaved changes. */
export function requestInstaller() {
  const { transport } = get()
  if (!transport || transport.kind === 'demo' || !isDirty()) return openInstaller()
  // Until the question is answered, the address shouldn't say the installer is open.
  if (location.hash === '#install') history.replaceState(null, '', location.pathname + location.search)
  askConfirm({
    title: tr('Leave without saving?', '¿Salir sin guardar?'),
    body: tr('Your unsaved changes will be lost when the controller restarts.', 'Tus cambios sin guardar se perderán al reiniciar el mando.'),
    confirmLabel: tr('Open the installer', 'Abrir el instalador'),
    tone: 'danger',
    onConfirm: openInstaller,
  })
}

export function closeInstaller() {
  if (installing) return
  set({ installer: false })
  if (location.hash === '#install') history.replaceState(null, '', location.pathname + location.search)
}
export function askConfirm(req: ConfirmRequest) {
  set({ confirm: req })
}
