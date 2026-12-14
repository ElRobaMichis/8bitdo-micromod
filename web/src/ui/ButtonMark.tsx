import type { ButtonId } from '../lib/buttons'
import { BUTTON_BY_ID } from '../lib/buttons'

/**
 * The printed legend of a physical button. Symbols (▲ ★ ♥ …) are drawn as paths rather than
 * text so they never fall back to colour emoji fonts.
 */
export interface MarkShape {
  d: string
  mode: 'fill' | 'stroke'
}

function tri(cx: number, cy: number, k: number, dir: 'up' | 'down' | 'left' | 'right'): string {
  const a = 4.6 * k
  const b = 4 * k
  switch (dir) {
    case 'up':
      return `M${cx},${cy - a} L${cx + b},${cy + a * 0.62} L${cx - b},${cy + a * 0.62} Z`
    case 'down':
      return `M${cx},${cy + a} L${cx - b},${cy - a * 0.62} L${cx + b},${cy - a * 0.62} Z`
    case 'left':
      return `M${cx - a},${cy} L${cx + a * 0.62},${cy - b} L${cx + a * 0.62},${cy + b} Z`
    case 'right':
      return `M${cx + a},${cy} L${cx - a * 0.62},${cy + b} L${cx - a * 0.62},${cy - b} Z`
  }
}

function star(cx: number, cy: number, R: number, r: number): string {
  const pts: string[] = []
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? R : r
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    pts.push(`${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a) + R * 0.08).toFixed(2)}`)
  }
  return `M${pts.join(' L')} Z`
}

function heart(cx: number, cy: number, k: number): string {
  const p = (x: number, y: number) => `${(cx + x * k).toFixed(2)},${(cy + y * k).toFixed(2)}`
  return `M${p(0, 4.4)} C${p(-6, 0.2)} ${p(-6.2, -4.6)} ${p(-2.9, -4.9)} C${p(-1.4, -5)} ${p(-0.4, -4)} ${p(0, -3)} C${p(0.4, -4)} ${p(1.4, -5)} ${p(2.9, -4.9)} C${p(6.2, -4.6)} ${p(6, 0.2)} ${p(0, 4.4)} Z`
}

export function markShape(id: ButtonId, cx: number, cy: number, size = 12): MarkShape | null {
  const k = size / 12
  switch (id) {
    case 'Up':
      return { d: tri(cx, cy, k, 'up'), mode: 'fill' }
    case 'Down':
      return { d: tri(cx, cy, k, 'down'), mode: 'fill' }
    case 'Left':
      return { d: tri(cx, cy, k, 'left'), mode: 'fill' }
    case 'Right':
      return { d: tri(cx, cy, k, 'right'), mode: 'fill' }
    case 'Star':
      return { d: star(cx, cy, 5.8 * k, 2.5 * k), mode: 'fill' }
    case 'Heart':
      return { d: heart(cx, cy, k), mode: 'fill' }
    case 'Minus':
      return { d: `M${cx - 4.5 * k},${cy} H${cx + 4.5 * k}`, mode: 'stroke' }
    case 'Plus':
      return { d: `M${cx - 4.5 * k},${cy} H${cx + 4.5 * k} M${cx},${cy - 4.5 * k} V${cy + 4.5 * k}`, mode: 'stroke' }
  }
  return null
}

/** Inline legend for HTML contexts (cards, inspector, chips). */
export function ButtonMark({ id, size = 14, className, color = 'currentColor' }: { id: ButtonId; size?: number; className?: string; color?: string }) {
  const shape = markShape(id, 0, 0, 12)
  if (shape) {
    return (
      <svg className={className} viewBox="-8 -8 16 16" width={size} height={size} aria-hidden style={{ display: 'block', flexShrink: 0 }}>
        <path
          d={shape.d}
          fill={shape.mode === 'fill' ? color : 'none'}
          stroke={shape.mode === 'stroke' ? color : 'none'}
          strokeWidth={shape.mode === 'stroke' ? 1.8 : 0}
          strokeLinecap="round"
        />
      </svg>
    )
  }
  return (
    <span className={className} aria-hidden style={{ fontFamily: 'var(--font-display)', fontWeight: 720, lineHeight: 1, color }}>
      {BUTTON_BY_ID[id].legend}
    </span>
  )
}
