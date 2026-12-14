/**
 * `KeyboardEvent.code` (physical position, layout independent) → USB HID usage.
 * Used by the shortcut recorder and by Listen mode (the Micro in K-mode is a keyboard,
 * so pressing a physical button arrives here as a key event).
 */

const MAP: Record<string, number> = {
  Enter: 0x28, Escape: 0x29, Backspace: 0x2a, Tab: 0x2b, Space: 0x2c, Minus: 0x2d, Equal: 0x2e,
  BracketLeft: 0x2f, BracketRight: 0x30, Backslash: 0x31, Semicolon: 0x33, Quote: 0x34, Backquote: 0x35,
  Comma: 0x36, Period: 0x37, Slash: 0x38, CapsLock: 0x39, PrintScreen: 0x46, ScrollLock: 0x47, Pause: 0x48,
  Insert: 0x49, Home: 0x4a, PageUp: 0x4b, Delete: 0x4c, End: 0x4d, PageDown: 0x4e, ArrowRight: 0x4f,
  ArrowLeft: 0x50, ArrowDown: 0x51, ArrowUp: 0x52, NumLock: 0x53, NumpadDivide: 0x54, NumpadMultiply: 0x55,
  NumpadSubtract: 0x56, NumpadAdd: 0x57, NumpadEnter: 0x58, Numpad0: 0x62, NumpadDecimal: 0x63,
  IntlBackslash: 0x64, ContextMenu: 0x65,
  ControlLeft: 0xe0, ShiftLeft: 0xe1, AltLeft: 0xe2, MetaLeft: 0xe3, OSLeft: 0xe3,
  ControlRight: 0xe4, ShiftRight: 0xe5, AltRight: 0xe6, MetaRight: 0xe7, OSRight: 0xe7,
  AudioVolumeUp: 0xe9, AudioVolumeDown: 0xea, AudioVolumeMute: 0xce, VolumeUp: 0xe9, VolumeDown: 0xea, VolumeMute: 0xce,
  MediaPlayPause: 0xc2, MediaTrackNext: 0xb5, MediaTrackPrevious: 0xb6, MediaStop: 0xb7,
  BrowserBack: 0xbb, BrowserForward: 0xbc, BrowserSearch: 0xba, BrowserHome: 0xbf,
  LaunchMail: 0xb1, LaunchApp2: 0xbd, LaunchApp1: 0xbe, MediaSelect: 0xc0, Sleep: 0xb3,
}

export function eventToHid(code: string): number | undefined {
  if (code in MAP) return MAP[code]
  let m = /^Key([A-Z])$/.exec(code)
  if (m) return 0x04 + m[1].charCodeAt(0) - 65
  m = /^Digit([0-9])$/.exec(code)
  if (m) return m[1] === '0' ? 0x27 : 0x1e + Number(m[1]) - 1
  m = /^Numpad([1-9])$/.exec(code)
  if (m) return 0x59 + Number(m[1]) - 1
  m = /^F(\d{1,2})$/.exec(code)
  if (m) {
    const n = Number(m[1])
    if (n >= 1 && n <= 12) return 0x3a + n - 1
    if (n >= 13 && n <= 24) return 0x68 + n - 13
  }
  return undefined
}

/** Modifier bitmask from a KeyboardEvent (left-hand bits; right-hand codes come from `code`). */
export function eventModMask(e: KeyboardEvent): number {
  let m = 0
  if (e.ctrlKey) m |= 0x01
  if (e.shiftKey) m |= 0x02
  if (e.altKey) m |= 0x04
  if (e.metaKey) m |= 0x08
  return m
}

/**
 * Modifier codes that are held according to the event flags. Some keyboards and remote tools
 * never send separate keydowns for Ctrl/Shift/Alt/Meta, so recorders merge these in too.
 */
export function heldModifiers(e: KeyboardEvent, already: Set<number>): number[] {
  const out: number[] = []
  const want = (flag: boolean, left: number) => {
    if (flag && !already.has(left) && !already.has(left + 4)) out.push(left)
  }
  want(e.ctrlKey, 0xe0)
  want(e.shiftKey, 0xe1)
  want(e.altKey, 0xe2)
  want(e.metaKey, 0xe3)
  return out
}
