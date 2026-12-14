/**
 * Front view of the 8BitDo Micro, traced from 8BitDo's own product render.
 * The shell is 1205 × 645 units; everything is drawn in SVG, so it scales cleanly.
 */
import type { ButtonId } from '../lib/buttons'

/** Room above the shell is kept for the shoulder labels. */
export const VIEW = { x: 0, y: -92, w: 1301, h: 786 }

export const BODY = { x: 48, y: 35, w: 1205, h: 645, r: 170 }
export const MID_X = BODY.x + BODY.w / 2
export const mirror = (x: number) => 2 * MID_X - x
/** SVG transform that mirrors a left-hand shape onto the right. */
export const MIRROR = `matrix(-1 0 0 1 ${2 * MID_X} 0)`

export const LED = { cx: MID_X, cy: 207, r: 7 }

export interface Circle {
  cx: number
  cy: number
  r: number
}

export const FACE_KEYS: readonly (Circle & { id: ButtonId })[] = [
  { id: 'X', cx: 970, cy: 227, r: 62 },
  { id: 'Y', cx: 845, cy: 352, r: 62 },
  { id: 'A', cx: 1095, cy: 352, r: 62 },
  { id: 'B', cx: 970, cy: 477, r: 62 },
]

export const SMALL_KEYS: readonly (Circle & { id: ButtonId })[] = [
  { id: 'Minus', cx: 528, cy: 207, r: 40 },
  { id: 'Plus', cx: mirror(528), cy: 207, r: 40 },
  { id: 'Star', cx: 575, cy: 492, r: 52 },
  { id: 'Heart', cx: mirror(575), cy: 492, r: 52 },
]

/** Small buttons are too small to write on: their label sits on the shell next to them. */
export const SMALL_LABEL: Partial<Record<ButtonId, { x: number; y: number; room: number; grow: 'up' | 'down' }>> = {
  Minus: { x: 528, y: 156, room: 170, grow: 'up' },
  Plus: { x: mirror(528), y: 156, room: 170, grow: 'up' },
  Star: { x: 575, y: 562, room: 138, grow: 'down' },
  Heart: { x: mirror(575), y: 562, room: 138, grow: 'down' },
}

// ---------------------------------------------------------------- d-pad

export const DPAD = { cx: 330, cy: 352, t: 52, l: 164, r: 14 }

export type Dir = 'up' | 'down' | 'left' | 'right'
export const ARM_KEYS: readonly { id: ButtonId; dir: Dir }[] = [
  { id: 'Up', dir: 'up' },
  { id: 'Down', dir: 'down' },
  { id: 'Left', dir: 'left' },
  { id: 'Right', dir: 'right' },
]

/** One-piece cross with softly rounded tips. */
export function crossPath(): string {
  const { cx, cy, t, l, r } = DPAD
  return [
    `M${cx - t},${cy - l + r} Q${cx - t},${cy - l} ${cx - t + r},${cy - l} L${cx + t - r},${cy - l} Q${cx + t},${cy - l} ${cx + t},${cy - l + r}`,
    `L${cx + t},${cy - t} L${cx + l - r},${cy - t} Q${cx + l},${cy - t} ${cx + l},${cy - t + r} L${cx + l},${cy + t - r} Q${cx + l},${cy + t} ${cx + l - r},${cy + t}`,
    `L${cx + t},${cy + t} L${cx + t},${cy + l - r} Q${cx + t},${cy + l} ${cx + t - r},${cy + l} L${cx - t + r},${cy + l} Q${cx - t},${cy + l} ${cx - t},${cy + l - r}`,
    `L${cx - t},${cy + t} L${cx - l + r},${cy + t} Q${cx - l},${cy + t} ${cx - l},${cy + t - r} L${cx - l},${cy - t + r} Q${cx - l},${cy - t} ${cx - l + r},${cy - t}`,
    `L${cx - t},${cy - t} Z`,
  ].join(' ')
}

/** The pressable part of one arm (the centre square belongs to no button). */
export function armPath(dir: Dir): string {
  const { cx, cy, t, l, r } = DPAD
  switch (dir) {
    case 'up': {
      const [x0, x1, y0, y1] = [cx - t, cx + t, cy - l, cy - t]
      return `M${x0},${y1} L${x0},${y0 + r} Q${x0},${y0} ${x0 + r},${y0} L${x1 - r},${y0} Q${x1},${y0} ${x1},${y0 + r} L${x1},${y1} Z`
    }
    case 'down': {
      const [x0, x1, y0, y1] = [cx - t, cx + t, cy + t, cy + l]
      return `M${x0},${y0} L${x1},${y0} L${x1},${y1 - r} Q${x1},${y1} ${x1 - r},${y1} L${x0 + r},${y1} Q${x0},${y1} ${x0},${y1 - r} Z`
    }
    case 'left': {
      const [x0, x1, y0, y1] = [cx - l, cx - t, cy - t, cy + t]
      return `M${x1},${y0} L${x0 + r},${y0} Q${x0},${y0} ${x0},${y0 + r} L${x0},${y1 - r} Q${x0},${y1} ${x0 + r},${y1} L${x1},${y1} Z`
    }
    case 'right': {
      const [x0, x1, y0, y1] = [cx + t, cx + l, cy - t, cy + t]
      return `M${x0},${y0} L${x1 - r},${y0} Q${x1},${y0} ${x1},${y0 + r} L${x1},${y1 - r} Q${x1},${y1} ${x1 - r},${y1} L${x0},${y1} Z`
    }
  }
}

/** Centre of an arm, where its label goes, and how wide the label may be. */
export function armCenter(dir: Dir): { x: number; y: number; room: number } {
  const { cx, cy, t, l } = DPAD
  const mid = (t + l) / 2
  switch (dir) {
    case 'up':
      return { x: cx, y: cy - mid, room: 2 * t - 14 }
    case 'down':
      return { x: cx, y: cy + mid, room: 2 * t - 14 }
    case 'left':
      return { x: cx - mid, y: cy, room: l - t - 14 }
    case 'right':
      return { x: cx + mid, y: cy, room: l - t - 14 }
  }
}

/** The small embossed arrow near the tip of an arm. */
export function armArrow(dir: Dir): string {
  const { cx, cy } = DPAD
  const d = 138
  const a = 10
  const b = a * 0.75
  switch (dir) {
    case 'up':
      return `M${cx},${cy - d - a} L${cx + a},${cy - d + b} L${cx - a},${cy - d + b} Z`
    case 'down':
      return `M${cx},${cy + d + a} L${cx - a},${cy + d - b} L${cx + a},${cy + d - b} Z`
    case 'left':
      return `M${cx - d - a},${cy} L${cx - d + b},${cy - a} L${cx - d + b},${cy + a} Z`
    case 'right':
      return `M${cx + d + a},${cy} L${cx + d - b},${cy + a} L${cx + d - b},${cy - a} Z`
  }
}

/** Where the "not saved yet" dot goes on an arm. */
export function armDot(dir: Dir): { x: number; y: number } {
  const { cx, cy, l } = DPAD
  const k = l - 18
  switch (dir) {
    case 'up':
      return { x: cx + 34, y: cy - k }
    case 'down':
      return { x: cx + 34, y: cy + k }
    case 'left':
      return { x: cx - k, y: cy - 34 }
    case 'right':
      return { x: cx + k, y: cy - 34 }
  }
}

// ---------------------------------------------------------------- shoulders

/**
 * Seen from the front, the shoulders are white bands peeking over the top edge:
 * L wraps around the rounded corner, L2 is the short tab next to it.
 * Both are drawn behind the shell, so only the part above it shows.
 */
export const SHOULDER_BIG = 'M56,146 C60,60 130,4 240,4 L370,4 Q378,4 378,12 L378,80 L150,80 L90,150 Z'
export const SHOULDER_SMALL = { x: 384, y: 4, w: 96, h: 70, r: 7 }

export interface ShoulderDef {
  id: ButtonId
  mirrored: boolean
  big: boolean
  /** The name and what it does are written above the controller, centred here. */
  label: { x: number; room: number }
}

export const SHOULDERS: readonly ShoulderDef[] = [
  { id: 'L', mirrored: false, big: true, label: { x: 236, room: 200 } },
  { id: 'L2', mirrored: false, big: false, label: { x: 432, room: 150 } },
  { id: 'R2', mirrored: true, big: false, label: { x: mirror(432), room: 150 } },
  { id: 'R', mirrored: true, big: true, label: { x: mirror(236), room: 200 } },
]
/** Heights of the two lines above each shoulder: its name, then what it does. */
export const SHOULDER_TEXT = { name: -62, label: -30 }

// ---------------------------------------------------------------- icons

export function starPath(cx: number, cy: number, R: number, r: number): string {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? R : r
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(1)},${(cy + rad * Math.sin(a)).toFixed(1)}`)
  }
  return `M${pts.join(' L')} Z`
}

/** The pixel heart printed on the ♥ button: a checkerboard heart, 7 cells wide and 5 tall. */
const HEART = ['.X...X.', 'X.X.X.X', '.X.X.X.', '..X.X..', '...X...']
export function heartCells(cx: number, cy: number, cell: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = []
  const x0 = cx - (7 * cell) / 2
  const y0 = cy - (5 * cell) / 2
  HEART.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      if (ch === 'X') out.push({ x: x0 + c * cell, y: y0 + r * cell })
    }),
  )
  return out
}

// ---------------------------------------------------------------- moving between buttons

/** Where each button sits, for moving between them with the arrow keys. */
const KEY_CENTER = Object.fromEntries([
  ...FACE_KEYS.map((k) => [k.id, { x: k.cx, y: k.cy }]),
  ...SMALL_KEYS.map((k) => [k.id, { x: k.cx, y: k.cy }]),
  ...ARM_KEYS.map((k) => [k.id, armCenter(k.dir)]),
  ...SHOULDERS.map((d) => [d.id, { x: d.label.x, y: 40 }]),
]) as Record<ButtonId, { x: number; y: number }>

/** The closest button in a direction (dx, dy are -1, 0 or 1), or null at the edge. */
export function neighbour(id: ButtonId, dx: number, dy: number): ButtonId | null {
  const from = KEY_CENTER[id]
  let best: ButtonId | null = null
  let bestScore = Infinity
  for (const [other, p] of Object.entries(KEY_CENTER) as [ButtonId, { x: number; y: number }][]) {
    const along = (p.x - from.x) * dx + (p.y - from.y) * dy
    if (other === id || along <= 20) continue
    const across = Math.abs(dx ? p.y - from.y : p.x - from.x)
    const score = along + across * 2
    if (score < bestScore) {
      bestScore = score
      best = other
    }
  }
  return best
}
