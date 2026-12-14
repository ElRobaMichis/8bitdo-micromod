/**
 * The 8BitDo Micro, drawn flat and true to the real thing. Big buttons carry what they do
 * printed on them; small ones have it written on the shell next to them; the shoulders
 * have theirs above the controller.
 */
import { AnimatePresence, motion } from 'motion/react'
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import { decode, type Action } from '../lib/actions'
import { BUTTON_BY_ID, SPATIAL_ORDER, type ButtonId } from '../lib/buttons'
import type { OsFlavor } from '../lib/keycodes'
import type { LayerIndex } from '../lib/record'
import { selectButton, useStore, type Lang } from '../state/store'
import { useT } from '../ui/i18n'
import { chordName, faceOf, type Face } from '../ui/labels'
import s from './Controller.module.css'
import {
  ARM_KEYS,
  BODY,
  FACE_KEYS,
  LED,
  MID_X,
  MIRROR,
  SHOULDERS,
  SHOULDER_BIG,
  SHOULDER_SMALL,
  SHOULDER_TEXT,
  SMALL_KEYS,
  SMALL_LABEL,
  VIEW,
  armArrow,
  armCenter,
  armDot,
  armPath,
  crossPath,
  heartCells,
  neighbour,
  starPath,
  type Circle,
  type Dir,
  type ShoulderDef,
} from './controllerGeometry'
import { useButtonStates, type ButtonState } from './model'

// ---------------------------------------------------------------- text fitting

/** Width of a string in em for Archivo, by character class. Close enough to fit labels without measuring the DOM. */
function ems(text: string): number {
  let w = 0
  for (const ch of text) {
    if (ch === ' ') w += 0.24
    else if ('iljtfrI.,:;|!/()[]\'’'.includes(ch)) w += 0.3
    else if (ch === 'm' || ch === 'w') w += 0.8
    else if (ch === 'M' || ch === 'W') w += 0.84
    else if (/[A-ZÁÉÍÓÚÑ0-9+−×★♥⌘⌥⇧⌃]/.test(ch)) w += 0.64
    else w += 0.52
  }
  return w
}

const LH = 1.14

interface Line {
  text: string
  size: number
  soft?: boolean
}
interface PlacedLine extends Line {
  y: number
}

function clip(text: string, room: number, size: number): string {
  if (ems(text) * size <= room) return text
  let t = text
  while (t.length > 1 && ems(`${t}…`) * size > room) t = t.slice(0, -1)
  return `${t.trimEnd()}…`
}

function twoLines(text: string): [string, string] {
  let best: [string, string] = [text, '']
  let widest = Infinity
  for (let i = text.indexOf(' '); i !== -1; i = text.indexOf(' ', i + 1)) {
    const a = text.slice(0, i)
    const b = text.slice(i + 1)
    const w = Math.max(ems(a), ems(b))
    if (w < widest) {
      widest = w
      best = [a, b]
    }
  }
  return best
}

/** Biggest size (≤ base) at which `text` fits in `room`, on one line or split in two at a space. */
function fit(text: string, room: number, base: number, min: number, maxLines: number): { size: number; lines: string[] } {
  const sizeOf = (str: string) => Math.min(base, room / Math.max(0.5, ems(str)))
  const one = sizeOf(text)
  const single = one >= min ? { size: one, lines: [text] } : { size: min, lines: [clip(text, room, min)] }
  if (one >= base * 0.85 || maxLines < 2 || !text.includes(' ')) return single
  const [a, b] = twoLines(text)
  const two = Math.min(sizeOf(a), sizeOf(b))
  if (two <= one) return single
  return two >= min ? { size: two, lines: [a, b] } : { size: min, lines: [clip(a, room, min), clip(b, room, min)] }
}

/** Stacks lines vertically: centred on y, ending at y, or starting at y. */
function stack(lines: Line[], y: number, anchor: 'center' | 'bottom' | 'top' = 'center'): PlacedLine[] {
  const h = lines.reduce((sum, l) => sum + l.size * LH, 0)
  let cur = anchor === 'center' ? y - h / 2 : anchor === 'bottom' ? y - h : y
  return lines.map((l) => {
    const mid = cur + (l.size * LH) / 2
    cur += l.size * LH
    return { ...l, y: mid }
  })
}

function Lines({ x, lines, suffix }: { x: number; lines: PlacedLine[]; suffix?: string }) {
  return (
    <>
      {lines.map((l, i) => (
        <text key={i} x={x} y={l.y} fontSize={l.size} className={l.soft ? s.soft : s.ink} textAnchor="middle" dominantBaseline="central">
          {l.text}
          {suffix && i === lines.length - 1 && <tspan className={s.soft}>{suffix}</tspan>}
        </text>
      ))}
    </>
  )
}

// ---------------------------------------------------------------- what to write

/** What goes on a big button: modifiers on top, the key in the middle, "+2" when more hides behind it. */
function onKeyLines(face: Face, room: number, base: number): Line[] {
  const small = Math.round(base * 0.64)
  const out: Line[] = []
  if (face.top) out.push({ text: clip(face.top, room, small), size: small, soft: true })
  const f = fit(face.main, room, base, Math.max(13, Math.round(base * 0.62)), face.top || face.extra ? 1 : 2)
  for (const l of f.lines) out.push({ text: l, size: f.size })
  if (face.extra) out.push({ text: `+${face.extra}`, size: small, soft: true })
  return out
}

/** The same thing as one plain phrase, for labels written next to a button. */
function phrase(face: Face, a: Action, lang: Lang, os: OsFlavor): string {
  if (!face.main) return ''
  if (a.kind === 'keys' && !face.sub) return chordName(a.codes, lang, os)
  if (a.kind === 'macro') return face.main
  return face.top ? `${face.top} ${face.main}` : face.main
}

function Outside({ x, y, room, text, extra, anchor, maxLines }: { x: number; y: number; room: number; text: string; extra?: number; anchor: 'center' | 'bottom' | 'top'; maxLines: number }) {
  const base = 22
  if (!text) return <Lines x={x} lines={stack([{ text: '—', size: base, soft: true }], y, anchor)} />
  const suffix = extra ? ` +${extra}` : ''
  const f = fit(text, room - ems(suffix) * base, base, 15, maxLines)
  return <Lines x={x} lines={stack(f.lines.map((t) => ({ text: t, size: f.size })), y, anchor)} suffix={suffix} />
}

// ---------------------------------------------------------------- keys

const ARROWS: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }

/** A bare drawing shows the controller as it comes out of the box, with nothing written on it. */
const Bare = createContext(false)

function useLabel(st: ButtonState) {
  const t = useT()
  const os = useStore((x) => x.os)
  const macroNames = useStore((x) => x.macroNames)
  const bare = useContext(Bare)
  if (bare) return { face: { main: '' } as Face, text: '', bare }
  const face = faceOf(st.keys, t.lang, os, macroNames)
  return { face, text: phrase(face, decode(st.keys), t.lang, os), bare }
}

/** Labels change in a short wave when you switch layers, at once otherwise. */
function useWave(id: ButtonId, layer: LayerIndex): number {
  const prev = useRef(layer)
  const delay = prev.current !== layer ? SPATIAL_ORDER.indexOf(id) * 0.014 : 0
  useEffect(() => {
    prev.current = layer
  }, [layer])
  return delay
}

function Swap({ k, delay, children }: { k: string; delay: number; children: ReactNode }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.g key={k} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.2, delay } }} exit={{ opacity: 0, transition: { duration: 0.08 } }}>
        {children}
      </motion.g>
    </AnimatePresence>
  )
}

function Key({ id, st, text, children }: { id: ButtonId; st: ButtonState; text: string; children: ReactNode }) {
  const t = useT()
  const bare = useContext(Bare)
  const selected = useStore((x) => x.selected === id)
  const pressed = useStore((x) => x.pressed.includes(id))
  if (bare) return <g>{children}</g>
  const label = `${t.bi(BUTTON_BY_ID[id].name)}: ${text || t('nothing', 'nada')}`
  const toggle = () => selectButton(selected ? null : id)
  return (
    <g
      className={s.key}
      role="button"
      tabIndex={0}
      aria-label={label}
      aria-pressed={selected}
      data-sel={selected || undefined}
      data-pressed={pressed || undefined}
      data-through={st.source === 'fallthrough' || undefined}
      data-key={id}
      onClick={(e) => {
        e.stopPropagation()
        toggle()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          toggle()
          return
        }
        // Arrow keys walk around the controller; with the panel open, the selection follows.
        const dir = ARROWS[e.key]
        if (!dir) return
        e.preventDefault()
        const next = neighbour(id, dir[0], dir[1])
        if (!next) return
        e.currentTarget.ownerSVGElement?.querySelector<SVGGElement>(`[data-key="${next}"]`)?.focus()
        if (useStore.getState().selected) selectButton(next)
      }}
      onPointerEnter={() => useStore.setState({ hovered: id })}
      onPointerLeave={() => useStore.getState().hovered === id && useStore.setState({ hovered: null })}
    >
      <title>{label}</title>
      {children}
    </g>
  )
}

function FaceKey({ id, c, st, layer }: { id: ButtonId; c: Circle; st: ButtonState; layer: LayerIndex }) {
  const { face, text, bare } = useLabel(st)
  const delay = useWave(id, layer)
  return (
    <Key id={id} st={st} text={text}>
      <g className={s.press}>
        <circle className={`${s.shape} ${s.white}`} cx={c.cx} cy={c.cy} r={c.r} />
        <Swap k={`${layer}:${st.keys.join('.')}`} delay={delay}>
          {face.main ? (
            <g className={s.on}>
              <Lines x={c.cx} lines={stack(onKeyLines(face, c.r * 1.55, 25), c.cy)} />
            </g>
          ) : (
            <text className={s.letter} x={c.cx} y={c.cy + 2} fontSize={54} textAnchor="middle" dominantBaseline="central">
              {BUTTON_BY_ID[id].legend}
            </text>
          )}
        </Swap>
      </g>
      {st.dirty && !bare && <circle className={s.dirty} cx={c.cx + c.r * 0.72} cy={c.cy - c.r * 0.72} r={9} />}
    </Key>
  )
}

function ArmKey({ id, dir, st, layer }: { id: ButtonId; dir: Dir; st: ButtonState; layer: LayerIndex }) {
  const { face, text, bare } = useLabel(st)
  const delay = useWave(id, layer)
  const c = armCenter(dir)
  const dot = armDot(dir)
  return (
    <Key id={id} st={st} text={text}>
      <path className={`${s.shape} ${s.arm}`} d={armPath(dir)} />
      <Swap k={`${layer}:${st.keys.join('.')}`} delay={delay}>
        {face.main ? (
          <g className={s.on}>
            <Lines x={c.x} lines={stack(onKeyLines(face, c.room, 23), c.y)} />
          </g>
        ) : (
          <path className={s.mark} d={armArrow(dir)} />
        )}
      </Swap>
      {st.dirty && !bare && <circle className={s.dirty} cx={dot.x} cy={dot.y} r={8} />}
    </Key>
  )
}

function SmallIcon({ id, c }: { id: ButtonId; c: Circle }) {
  switch (id) {
    case 'Minus':
      return <path className={s.iconLine} d={`M${c.cx - 16},${c.cy} H${c.cx + 16}`} />
    case 'Plus':
      return <path className={s.iconLine} d={`M${c.cx - 16},${c.cy} H${c.cx + 16} M${c.cx},${c.cy - 16} V${c.cy + 16}`} />
    case 'Star':
      return <path className={s.icon} d={starPath(c.cx, c.cy + 2, 31, 14)} strokeLinejoin="round" />
    case 'Heart':
      return (
        <g className={s.icon}>
          {heartCells(c.cx, c.cy + 2, 11.5).map((p, i) => (
            <rect key={i} x={p.x} y={p.y} width={11.5} height={11.5} />
          ))}
        </g>
      )
    default:
      return null
  }
}

function SmallKey({ id, c, st, layer }: { id: ButtonId; c: Circle; st: ButtonState; layer: LayerIndex }) {
  const { face, text, bare } = useLabel(st)
  const delay = useWave(id, layer)
  const at = SMALL_LABEL[id]
  return (
    <Key id={id} st={st} text={text}>
      <g className={s.press}>
        <circle className={`${s.shape} ${s.shell}`} cx={c.cx} cy={c.cy} r={c.r} />
        <SmallIcon id={id} c={c} />
      </g>
      {at && !bare && (
        <Swap k={`${layer}:${st.keys.join('.')}`} delay={delay}>
          <g className={`${s.out} ${s.onShell}`}>
            <Outside x={at.x} y={at.y} room={at.room} text={text} extra={face.extra} anchor={at.grow === 'up' ? 'bottom' : 'top'} maxLines={2} />
          </g>
        </Swap>
      )}
      {st.dirty && !bare && <circle className={s.dirty} cx={c.cx + c.r * 0.72} cy={c.cy - c.r * 0.72} r={8} />}
    </Key>
  )
}

function ShoulderKey({ def, st, layer }: { def: ShoulderDef; st: ButtonState; layer: LayerIndex }) {
  const { face, text, bare } = useLabel(st)
  const delay = useWave(def.id, layer)
  const r = SHOULDER_SMALL
  const name = BUTTON_BY_ID[def.id].legend
  return (
    <Key id={def.id} st={st} text={text}>
      <g transform={def.mirrored ? MIRROR : undefined}>
        {def.big ? <path className={`${s.shape} ${s.band}`} d={SHOULDER_BIG} /> : <rect className={`${s.shape} ${s.band}`} x={r.x} y={r.y} width={r.w} height={r.h} rx={r.r} />}
      </g>
      {!bare && (
        <>
          <text className={s.name} x={def.label.x} y={SHOULDER_TEXT.name} fontSize={16} textAnchor="middle" dominantBaseline="central">
            {name}
          </text>
          <Swap k={`${layer}:${st.keys.join('.')}`} delay={delay}>
            <g className={s.out}>
              <Outside x={def.label.x} y={SHOULDER_TEXT.label} room={def.label.room} text={text} extra={face.extra} anchor="center" maxLines={1} />
            </g>
          </Swap>
          {st.dirty && <circle className={`${s.dirty} ${s.onPage}`} cx={def.label.x + (ems(name) * 16) / 2 + 13} cy={SHOULDER_TEXT.name} r={6} />}
        </>
      )}
    </Key>
  )
}

function Wordmark() {
  return (
    <g className={s.print} aria-hidden>
      <text className={s.brand} x={MID_X} y={302} fontSize={40} textAnchor="middle" dominantBaseline="central">
        8BitDo
      </text>
      <rect x={MID_X - 50} y={349} width={100} height={4} rx={2} />
      <text className={s.model} x={MID_X} y={392} fontSize={34} textAnchor="middle" dominantBaseline="central">
        micro
      </text>
    </g>
  )
}

export function Controller({ bare = false }: { bare?: boolean }) {
  const layer = useStore((x) => x.layer)
  const shell = useStore((x) => x.shell)
  const states = useButtonStates()
  // Without labels nothing needs the room above the shoulders.
  const top = bare ? 0 : VIEW.y

  return (
    <Bare.Provider value={bare}>
      <div className={s.fit}>
        <svg
          className={s.svg}
          viewBox={`${VIEW.x} ${top} ${VIEW.w} ${VIEW.h + VIEW.y - top}`}
          data-shell={shell}
          data-layer={layer}
          role="group"
          aria-label="8BitDo Micro"
          onClick={bare ? undefined : () => selectButton(null)}
        >
          {SHOULDERS.map((d) => (
            <ShoulderKey key={d.id} def={d} st={states[d.id]} layer={layer} />
          ))}
          <rect className={s.body} x={BODY.x} y={BODY.y} width={BODY.w} height={BODY.h} rx={BODY.r} />
          <circle className={s.led} cx={LED.cx} cy={LED.cy} r={LED.r} />
          <Wordmark />
          <path className={s.cross} d={crossPath()} />
          {ARM_KEYS.map((k) => (
            <ArmKey key={k.id} id={k.id} dir={k.dir} st={states[k.id]} layer={layer} />
          ))}
          {FACE_KEYS.map((k) => (
            <FaceKey key={k.id} id={k.id} c={k} st={states[k.id]} layer={layer} />
          ))}
          {SMALL_KEYS.map((k) => (
            <SmallKey key={k.id} id={k.id} c={k} st={states[k.id]} layer={layer} />
          ))}
        </svg>
      </div>
    </Bare.Provider>
  )
}
