/**
 * Kinetic mouse physics — a faithful port of section 5 of `step_with_macros` (engine.rs).
 * Velocities are fixed point: 1/64 px per 10 ms (64 → 100 px/s).
 */

export type SpeedMode = 'precision' | 'normal' | 'turbo'

export const KINETIC = {
  precision: { init: 48, accel: 18, max: 220 },
  normal: { init: 96, accel: 52, max: 700 },
  turbo: { init: 192, accel: 120, max: 1280 },
} as const

export interface KineticInput {
  up: boolean
  down: boolean
  left: boolean
  right: boolean
  mode: SpeedMode
}

export interface KineticState {
  vx: number
  vy: number
  remX: number
  remY: number
  lastTs: number
}

export function kineticState(): KineticState {
  return { vx: 0, vy: 0, remX: 0, remY: 0, lastTs: 0 }
}

const trunc = Math.trunc
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** Advances one firmware tick. Returns the integer HID delta that would be reported. */
export function kineticTick(st: KineticState, now: number, input: KineticInput): { dx: number; dy: number } {
  const anyDir = input.up || input.down || input.left || input.right
  const dtMs = now - st.lastTs
  if (!(anyDir || st.vx !== 0 || st.vy !== 0)) return { dx: 0, dy: 0 }
  if (!(dtMs >= 8 || st.lastTs === 0)) return { dx: 0, dy: 0 }
  const dt = st.lastTs === 0 || dtMs > 40 ? 10 : dtMs
  st.lastTs = now
  const p = KINETIC[input.mode]
  const stepA = trunc((p.accel * dt) / 10)

  if (input.right && !input.left) {
    const base = st.vx < p.init ? p.init : st.vx + stepA
    st.vx = clamp(base, -p.max, p.max)
  } else if (input.left && !input.right) {
    const base = st.vx > -p.init ? -p.init : st.vx - stepA
    st.vx = clamp(base, -p.max, p.max)
  } else {
    st.vx = trunc((st.vx * 5) / 8)
    if (Math.abs(st.vx) < 24) {
      st.vx = 0
      st.remX = 0
    }
  }
  if (input.down && !input.up) {
    const base = st.vy < p.init ? p.init : st.vy + stepA
    st.vy = clamp(base, -p.max, p.max)
  } else if (input.up && !input.down) {
    const base = st.vy > -p.init ? -p.init : st.vy - stepA
    st.vy = clamp(base, -p.max, p.max)
  } else {
    st.vy = trunc((st.vy * 5) / 8)
    if (Math.abs(st.vy) < 24) {
      st.vy = 0
      st.remY = 0
    }
  }
  const accX = st.remX + trunc((st.vx * dt) / 10)
  const accY = st.remY + trunc((st.vy * dt) / 10)
  const dx = trunc(accX / 64)
  const dy = trunc(accY / 64)
  st.remX = accX - dx * 64
  st.remY = accY - dy * 64
  return { dx: clamp(dx, -127, 127), dy: clamp(dy, -127, 127) }
}

/** Fixed-point velocity → px/s. */
export function toPxPerSecond(v: number): number {
  return (v / 64) * 100
}

/** Speed curve while a direction is held, then released at `releaseAt` ms. */
export function speedCurve(mode: SpeedMode, holdMs: number, releaseMs: number, tickMs = 10): { t: number; v: number }[] {
  const st = kineticState()
  const out: { t: number; v: number }[] = [{ t: 0, v: 0 }]
  for (let t = tickMs; t <= holdMs + releaseMs; t += tickMs) {
    const held = t <= holdMs
    kineticTick(st, t + 1000, { up: false, down: false, left: false, right: held, mode })
    out.push({ t, v: toPxPerSecond(st.vx) })
  }
  return out
}

/** Scroll wheel repeats every 75 ms while held. */
export const SCROLL_INTERVAL_MS = 75
