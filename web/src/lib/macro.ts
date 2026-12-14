/**
 * Scripted flash macros (M0..M7, 128 bytes per slot) — docs/Keycodes.md / engine.rs.
 *
 *   0x01 len ascii…   TEXT   (typed with the US ANSI layout)
 *   0x02 lo hi        DELAY  (u16 ms)
 *   0x03 mods key     TAP    (modifier bitmask + HID usage; key 0 = modifier-only tap)
 *   0x00              END
 */

export const MACRO_SLOT_SIZE = 128
export const MACRO_MAX_PAYLOAD = 127
export const MACRO_COUNT = 8
export const TEXT_CHUNK = 60

export type MacroStep =
  | { id: string; t: 'text'; text: string }
  | { id: string; t: 'delay'; ms: number }
  | { id: string; t: 'tap'; mods: number; key: number }

let idSeq = 0
export function stepId(): string {
  idSeq += 1
  return `s${Date.now().toString(36)}${idSeq.toString(36)}`
}

/** ASCII → (mods, hid) exactly like `ascii_to_hid` in engine.rs. Returns null if the firmware skips it. */
export function asciiToHid(ch: string): [number, number] | null {
  const c = ch.charCodeAt(0)
  if (ch.length !== 1 || c > 0x7f) return null
  if (ch >= 'a' && ch <= 'z') return [0, 0x04 + c - 97]
  if (ch >= 'A' && ch <= 'Z') return [0x02, 0x04 + c - 65]
  if (ch >= '1' && ch <= '9') return [0, 0x1e + c - 49]
  const table: Record<string, [number, number]> = {
    '0': [0, 0x27], '\n': [0, 0x28], '\r': [0, 0x28], '\t': [0, 0x2b], ' ': [0, 0x2c],
    '-': [0, 0x2d], _: [2, 0x2d], '=': [0, 0x2e], '+': [2, 0x2e], '[': [0, 0x2f], '{': [2, 0x2f],
    ']': [0, 0x30], '}': [2, 0x30], '\\': [0, 0x31], '|': [2, 0x31], ';': [0, 0x33], ':': [2, 0x33],
    "'": [0, 0x34], '"': [2, 0x34], '`': [0, 0x35], '~': [2, 0x35], ',': [0, 0x36], '<': [2, 0x36],
    '.': [0, 0x37], '>': [2, 0x37], '/': [0, 0x38], '?': [2, 0x38], '!': [2, 0x1e], '@': [2, 0x1f],
    '#': [2, 0x20], $: [2, 0x21], '%': [2, 0x22], '^': [2, 0x23], '&': [2, 0x24], '*': [2, 0x25],
    '(': [2, 0x26], ')': [2, 0x27],
  }
  return table[ch] ?? null
}

export function unsupportedChars(text: string): string[] {
  const out = new Set<string>()
  for (const ch of text) if (!asciiToHid(ch)) out.add(ch)
  return [...out]
}

/** Characters the firmware can type. Others are dropped on encode. */
export function sanitizeText(text: string): string {
  let s = ''
  for (const ch of text) if (asciiToHid(ch)) s += ch
  return s
}

export function stepBytes(step: MacroStep): number {
  switch (step.t) {
    case 'text': {
      const n = sanitizeText(step.text).length
      if (n === 0) return 0
      return n + 2 * Math.ceil(n / TEXT_CHUNK)
    }
    case 'delay':
      return 3
    case 'tap':
      return 3
  }
}

export function totalBytes(steps: MacroStep[]): number {
  return steps.reduce((acc, s) => acc + stepBytes(s), 0)
}

export function encodeMacro(steps: MacroStep[]): { bytes: Uint8Array; overflow: boolean; used: number } {
  const out: number[] = []
  for (const s of steps) {
    if (s.t === 'text') {
      const text = sanitizeText(s.text)
      for (let i = 0; i < text.length; i += TEXT_CHUNK) {
        const chunk = text.slice(i, i + TEXT_CHUNK)
        out.push(0x01, chunk.length, ...[...chunk].map((c) => c.charCodeAt(0)))
      }
    } else if (s.t === 'delay') {
      const ms = Math.max(0, Math.min(65535, Math.round(s.ms)))
      out.push(0x02, ms & 0xff, (ms >> 8) & 0xff)
    } else {
      out.push(0x03, s.mods & 0xff, s.key & 0xff)
    }
  }
  const used = out.length
  const overflow = used > MACRO_MAX_PAYLOAD
  const bytes = new Uint8Array(MACRO_SLOT_SIZE)
  bytes.set(out.slice(0, MACRO_MAX_PAYLOAD))
  // bytes[used] stays 0x00 (END). When overflowing we truncate at the payload limit.
  return { bytes, overflow, used }
}

/** Decode a slot exactly the way the firmware player walks it. */
export function decodeMacro(bytes: Uint8Array): { steps: MacroStep[]; used: number; clean: boolean } {
  const steps: MacroStep[] = []
  let pc = 0
  let clean = true
  while (pc < bytes.length) {
    const op = bytes[pc]
    if (op === 0x00) break
    if (op === 0x01 && pc + 1 < bytes.length) {
      const len = Math.min(bytes[pc + 1], bytes.length - pc - 2)
      let text = ''
      for (let i = 0; i < len; i++) text += String.fromCharCode(bytes[pc + 2 + i])
      const prev = steps[steps.length - 1]
      if (prev && prev.t === 'text' && sanitizeText(prev.text).length % TEXT_CHUNK === 0) prev.text += text
      else steps.push({ id: stepId(), t: 'text', text })
      pc += 2 + len
    } else if (op === 0x02 && pc + 2 < bytes.length) {
      steps.push({ id: stepId(), t: 'delay', ms: bytes[pc + 1] | (bytes[pc + 2] << 8) })
      pc += 3
    } else if (op === 0x03 && pc + 2 < bytes.length) {
      steps.push({ id: stepId(), t: 'tap', mods: bytes[pc + 1], key: bytes[pc + 2] })
      pc += 3
    } else {
      clean = false
      break
    }
  }
  return { steps, used: pc, clean }
}

export function isEmptyMacro(bytes: Uint8Array): boolean {
  return bytes[0] === 0
}

/** Timing model of the firmware player (25 ms down + 20 ms gap per char, 35 + 20 per tap). */
export const TIMING = { charDown: 25, charGap: 20, tapDown: 35, tapGap: 20 } as const

export function stepDuration(step: MacroStep): number {
  switch (step.t) {
    case 'text': {
      const n = sanitizeText(step.text).length
      return n * (TIMING.charDown + TIMING.charGap)
    }
    case 'delay':
      return step.ms
    case 'tap':
      return TIMING.tapDown + TIMING.tapGap
  }
}

export function totalDuration(steps: MacroStep[]): number {
  return steps.reduce((acc, s) => acc + stepDuration(s), 0)
}

export function formatMs(ms: number, lang: 'en' | 'es' = 'en'): string {
  if (ms < 1000) return `${Math.round(ms)} ms`
  const s = ms / 1000
  const str = s < 10 ? s.toFixed(2).replace(/0$/, '') : s.toFixed(1)
  return `${lang === 'es' ? str.replace('.', ',') : str} s`
}
