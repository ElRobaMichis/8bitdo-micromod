import { useEffect, useRef } from 'react'
import { decode } from '../lib/actions'
import { BUTTONS, type ButtonId } from '../lib/buttons'
import { eventToHid } from '../lib/keyboard-event'
import { isModifier } from '../lib/keycodes'
import { resolveSlot } from '../lib/record'
import { clearSelected } from '../keymap/edit'
import { isDirty, isInstalling, redo, requestInstaller, save, selectButton, setLayer, undo, useStore } from '../state/store'
import { useApplyTheme } from '../ui/theme'

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

/** Keyboard shortcuts that work everywhere once connected. */
function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useStore.getState()
      if (!st.transport) return
      const mod = e.ctrlKey || e.metaKey
      // Physical key first, so shortcuts work on any keyboard layout
      const key = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : e.key.toLowerCase()
      if (mod && key === 's') {
        e.preventDefault()
        void save()
        return
      }
      if (isTyping(e.target)) return
      if (st.listen && st.view === 'keymap') return // Listen mode owns the keyboard
      if (mod && key === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }
      if (mod && key === 'y') {
        e.preventDefault()
        redo()
        return
      }
      if (mod || e.altKey) return
      if (e.key === 'Escape') {
        if (st.confirm) return
        if (st.argTarget != null) useStore.setState({ argTarget: null })
        else if (st.selected) selectButton(null)
        return
      }
      if (st.view !== 'keymap') return
      if (/^[0-3]$/.test(e.key)) {
        setLayer(Number(e.key) as 0 | 1 | 2 | 3)
        return
      }
      if (e.key === '/') {
        e.preventDefault()
        document.getElementById('palette-search')?.focus()
        return
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && st.selected && st.layer <= 1) {
        e.preventDefault()
        clearSelected()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

/**
 * Listen mode: the Micro is a Bluetooth keyboard, so its presses arrive here as key events.
 * We light up the buttons whose action matches what is being held.
 */
function useListen() {
  const listen = useStore((x) => x.listen)
  const view = useStore((x) => x.view)
  const held = useRef(new Set<number>())

  useEffect(() => {
    if (!listen || view !== 'keymap') return
    held.current.clear()
    const match = () => {
      const { record, layer } = useStore.getState()
      const set = held.current
      if (!set.size) return [] as ButtonId[]
      const exact: ButtonId[] = []
      const partial: ButtonId[] = []
      for (const b of BUTTONS) {
        const a = decode(resolveSlot(record, layer, b.slot).keys)
        let codes: number[] = []
        if (a.kind === 'keys') codes = a.codes
        else if (a.kind === 'tapDance') codes = [a.tap1, a.tap2, a.hold].filter(Boolean)
        else if (a.kind === 'modTap') codes = [a.tap, a.mod].filter(Boolean)
        else if (a.kind === 'layerTap') codes = [a.tap].filter(Boolean)
        if (!codes.length) continue
        if (a.kind === 'keys' && codes.length === set.size && codes.every((c) => set.has(c))) exact.push(b.id)
        else if (codes.some((c) => set.has(c) && !isModifier(c))) partial.push(b.id)
      }
      return exact.length ? exact : partial
    }
    const down = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return
      const hid = eventToHid(e.code)
      if (e.key === 'Escape' && !hid) return
      e.preventDefault()
      e.stopPropagation()
      if (hid === undefined) return
      held.current.add(hid)
      const ids = match()
      useStore.setState({ pressed: ids })
      if (ids.length) selectButton(ids[0])
    }
    const up = (e: KeyboardEvent) => {
      const hid = eventToHid(e.code)
      if (hid === undefined) return
      e.preventDefault()
      held.current.delete(hid)
      useStore.setState({ pressed: match() })
    }
    const blur = () => {
      held.current.clear()
      useStore.setState({ pressed: [] })
    }
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up, true)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down, true)
      window.removeEventListener('keyup', up, true)
      window.removeEventListener('blur', blur)
      useStore.setState({ pressed: [] })
    }
  }, [listen, view])
}

function useLeaveGuard() {
  useEffect(() => {
    const onBefore = (e: BeforeUnloadEvent) => {
      const st = useStore.getState()
      if (isInstalling() || (st.transport && st.transport.kind !== 'demo' && isDirty(st))) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', onBefore)
    return () => window.removeEventListener('beforeunload', onBefore)
  }, [])
}

/** `#install` opens the firmware installer, and the browser's back button closes it. */
function useInstallerRoute() {
  useEffect(() => {
    const onHash = () => {
      if (location.hash === '#install') {
        if (!useStore.getState().installer) requestInstaller()
      } else if (isInstalling()) history.pushState(null, '', '#install') // never leave halfway through writing firmware
      else useStore.setState({ installer: false })
    }
    window.addEventListener('popstate', onHash)
    window.addEventListener('hashchange', onHash)
    return () => {
      window.removeEventListener('popstate', onHash)
      window.removeEventListener('hashchange', onHash)
    }
  }, [])
}

function useDocumentLang() {
  const lang = useStore((x) => x.lang)
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
}

export function useAppEffects() {
  useShortcuts()
  useListen()
  useLeaveGuard()
  useInstallerRoute()
  useDocumentLang()
  useApplyTheme()
}
