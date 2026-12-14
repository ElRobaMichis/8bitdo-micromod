/**
 * Hand-drawn glyph set (24×24, 1.6 stroke). Drawn for this project so the interface
 * keeps one consistent, engraved line quality instead of a stock icon pack.
 */
import type { CSSProperties, ReactNode } from 'react'

const F = { fill: 'currentColor', stroke: 'none' } as const

const G = {
  // media
  'vol-up': (
    <>
      <path d="M4 9.5h3l4-3.5v12l-4-3.5H4z" />
      <path d="M15 9.2a4 4 0 0 1 0 5.6M17.6 6.6a7.6 7.6 0 0 1 0 10.8" />
    </>
  ),
  'vol-down': (
    <>
      <path d="M4 9.5h3l4-3.5v12l-4-3.5H4z" />
      <path d="M15 9.6a3.4 3.4 0 0 1 0 4.8" />
    </>
  ),
  mute: (
    <>
      <path d="M4 9.5h3l4-3.5v12l-4-3.5H4z" />
      <path d="M15.5 9.5l5 5M20.5 9.5l-5 5" />
    </>
  ),
  'play-pause': (
    <>
      <path d="M4 6.5l7 5.5-7 5.5z" />
      <path d="M15 6.5v11M19.5 6.5v11" />
    </>
  ),
  next: (
    <>
      <path d="M5 6.5l8 5.5-8 5.5z" />
      <path d="M17.5 6.5v11" />
    </>
  ),
  prev: (
    <>
      <path d="M19 6.5L11 12l8 5.5z" />
      <path d="M6.5 6.5v11" />
    </>
  ),
  stop: <rect x="6.5" y="6.5" width="11" height="11" rx="1" />,
  'bright-up': (
    <>
      <circle cx="12" cy="12" r="3.4" />
      <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4L18 18M6 18l1.6-1.6M16.4 7.6L18 6" />
    </>
  ),
  'bright-down': (
    <>
      <circle cx="12" cy="12" r="3.4" />
      <path d="M12 6.4v.4M12 17.2v.4M6.4 12h.4M17.2 12h.4M8.1 8.1l.3.3M15.6 15.6l.3.3M8.1 15.9l.3-.3M15.6 8.4l.3-.3" />
    </>
  ),
  calc: (
    <>
      <rect x="5.5" y="3.5" width="13" height="17" rx="2" />
      <path d="M8.5 7.5h7" />
      <path d="M8.6 12h.01M12 12h.01M15.4 12h.01M8.6 15h.01M12 15h.01M15.4 15h.01M8.6 18h.01M12 18h.01" strokeWidth="2.2" />
    </>
  ),
  folder: <path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5S9.4 5.9 12 3.5z" />
    </>
  ),
  mail: (
    <>
      <rect x="3.5" y="6" width="17" height="12" rx="1.5" />
      <path d="M4.2 7l7.8 6 7.8-6" />
    </>
  ),
  music: (
    <>
      <path d="M9 17.5V6.2l10-2.2v11.5" />
      <circle cx="7" cy="17.5" r="2" />
      <circle cx="17" cy="15.5" r="2" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="5.5" />
      <path d="M14.6 14.6L20 20" />
    </>
  ),
  back: <path d="M10 6l-6 6 6 6M4.5 12H20" />,
  forward: <path d="M14 6l6 6-6 6M19.5 12H4" />,
  home: <path d="M4 11l8-6.5 8 6.5M6.5 9.4V19h11V9.4" />,
  moon: <path d="M19 14.6A7.6 7.6 0 1 1 9.4 5a6 6 0 0 0 9.6 9.6z" />,
  // mouse
  mouse: (
    <>
      <path d="M12 3.5c3.4 0 6 2.6 6 6v5c0 3.4-2.6 6-6 6s-6-2.6-6-6v-5c0-3.4 2.6-6 6-6z" />
      <path d="M12 3.5V9" />
    </>
  ),
  'cursor-up': <path d="M12 19.5V5M6.5 10.5L12 5l5.5 5.5" />,
  'cursor-down': <path d="M12 4.5V19M6.5 13.5L12 19l5.5-5.5" />,
  'cursor-left': <path d="M19.5 12H5M10.5 6.5L5 12l5.5 5.5" />,
  'cursor-right': <path d="M4.5 12H19M13.5 6.5L19 12l-5.5 5.5" />,
  'click-left': (
    <>
      <path d="M12 3.5c3.4 0 6 2.6 6 6v5c0 3.4-2.6 6-6 6s-6-2.6-6-6v-5c0-3.4 2.6-6 6-6z" />
      <path d="M12 3.5c-3.4 0-6 2.6-6 6v.5h6z" {...F} />
    </>
  ),
  'click-right': (
    <>
      <path d="M12 3.5c3.4 0 6 2.6 6 6v5c0 3.4-2.6 6-6 6s-6-2.6-6-6v-5c0-3.4 2.6-6 6-6z" />
      <path d="M12 3.5c3.4 0 6 2.6 6 6v.5h-6z" {...F} />
    </>
  ),
  'click-middle': (
    <>
      <path d="M12 3.5c3.4 0 6 2.6 6 6v5c0 3.4-2.6 6-6 6s-6-2.6-6-6v-5c0-3.4 2.6-6 6-6z" />
      <rect x="10.8" y="6.2" width="2.4" height="4.6" rx="1.2" {...F} />
    </>
  ),
  'wheel-up': <path d="M7 12.5l5-5 5 5M7 17.5l5-5 5 5" />,
  'wheel-down': <path d="M7 6.5l5 5 5-5M7 11.5l5 5 5-5" />,
  'pan-left': <path d="M12.5 7l-5 5 5 5M17.5 7l-5 5 5 5" />,
  'pan-right': <path d="M6.5 7l5 5-5 5M11.5 7l5 5-5 5" />,
  slow: (
    <>
      <path d="M4.5 16.5a7.5 7.5 0 1 1 15 0" />
      <path d="M12 16.5L8 12.8" />
      <circle cx="12" cy="16.5" r="1.1" {...F} />
    </>
  ),
  fast: (
    <>
      <path d="M4.5 16.5a7.5 7.5 0 1 1 15 0" />
      <path d="M12 16.5l4.6-5.2" />
      <circle cx="12" cy="16.5" r="1.1" {...F} />
    </>
  ),
  // floors (layers)
  'floor-hold': (
    <>
      <path d="M12 17V6.5M8 10.5l4-4 4 4" />
      <path d="M6 20h12" />
    </>
  ),
  'floor-toggle': <path d="M8.5 18V6M5 9.5L8.5 6 12 9.5M15.5 6v12M12 14.5l3.5 3.5 3.5-3.5" />,
  'floor-tap': (
    <>
      <circle cx="6.5" cy="16.5" r="2" {...F} />
      <path d="M15.5 18V6.5M12 10l3.5-3.5L19 10" />
    </>
  ),
  'floor-oneshot': <path d="M8.5 18V6.5M5 10l3.5-3.5L12 10M15.5 9l2.5-2v11" />,
  'floor-lock': (
    <>
      <rect x="6" y="11" width="12" height="8.5" rx="1.5" />
      <path d="M8.8 11V8.6a3.2 3.2 0 0 1 6.4 0V11" />
    </>
  ),
  layers: (
    <>
      <path d="M12 4l8.5 4.5L12 13 3.5 8.5z" />
      <path d="M3.5 12.5L12 17l8.5-4.5M3.5 16.5L12 21l8.5-4.5" />
    </>
  ),
  // powers
  tapdance: (
    <>
      <circle cx="4.8" cy="12" r="1.7" {...F} />
      <circle cx="10" cy="12" r="1.7" {...F} />
      <circle cx="13.8" cy="12" r="1.7" {...F} />
      <rect x="17.2" y="10.6" width="4.3" height="2.8" rx="1.4" {...F} />
    </>
  ),
  modtap: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
      <path d="M7.5 11l2.5-2.5 2.5 2.5" />
      <circle cx="15.8" cy="14.2" r="1.5" {...F} />
    </>
  ),
  oneshot: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M10.5 9.2l2.2-1.7v9" />
    </>
  ),
  grave: <path d="M8 5l4.5 5.5M5.5 15.5h13M5.5 19h8" />,
  repeat: <path d="M5 11a5 5 0 0 1 5-5h7.5M14.5 3l3 3-3 3M19 13a5 5 0 0 1-5 5H6.5M9.5 21l-3-3 3-3" />,
  keylock: (
    <>
      <circle cx="8" cy="12" r="3.5" />
      <path d="M11.5 12H20M17 12v3M20 12v2.2" />
    </>
  ),
  leader: (
    <>
      <path d="M3.5 12h9M9.5 8.5L13 12l-3.5 3.5" />
      <circle cx="16.5" cy="12" r="1.5" {...F} />
      <circle cx="20.5" cy="12" r="1.5" {...F} />
    </>
  ),
  rec: (
    <>
      <circle cx="12" cy="12" r="7.5" />
      <circle cx="12" cy="12" r="3.6" {...F} />
    </>
  ),
  play: <path d="M8 5.8l10.5 6.2L8 18.2z" />,
  swap: <path d="M6 8.5h12M15 5.5l3 3-3 3M18 15.5H6M9 12.5l-3 3 3 3" />,
  // macro & steps — punched tape
  macro: (
    <>
      <path d="M3.5 7h17v10h-17z" />
      <circle cx="7.2" cy="10.4" r="1.15" {...F} />
      <circle cx="11.2" cy="10.4" r="1.15" {...F} />
      <circle cx="17.2" cy="10.4" r="1.15" {...F} />
      <circle cx="9.2" cy="13.8" r="1.15" {...F} />
      <circle cx="15.2" cy="13.8" r="1.15" {...F} />
    </>
  ),
  text: <path d="M6 6.5h12M12 6.5V18.5M9.5 18.5h5" />,
  delay: <path d="M7.5 4h9M7.5 20h9M8.5 4v2.6c0 2 7 3.4 7 5.4s-7 3.4-7 5.4V20M15.5 4v2.6c0 2-7 3.4-7 5.4s7 3.4 7 5.4V20" />,
  tap: (
    <>
      <rect x="3.5" y="5.5" width="17" height="11" rx="2" />
      <path d="M8 19.5h8" />
    </>
  ),
  // UI
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  trash: <path d="M5 7h14M9.5 7V4.8h5V7M7 7l.8 12.2h8.4L17 7M10.5 10.5v5.5M13.5 10.5v5.5" />,
  drag: (
    <g {...F}>
      <circle cx="9" cy="7" r="1.4" />
      <circle cx="15" cy="7" r="1.4" />
      <circle cx="9" cy="12" r="1.4" />
      <circle cx="15" cy="12" r="1.4" />
      <circle cx="9" cy="17" r="1.4" />
      <circle cx="15" cy="17" r="1.4" />
    </g>
  ),
  undo: <path d="M9 7.5L5 11.5l4 4M5.5 11.5H15a4.5 4.5 0 0 1 0 9h-2" />,
  redo: <path d="M15 7.5l4 4-4 4M18.5 11.5H9a4.5 4.5 0 0 0 0 9h2" />,
  download: <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14" />,
  upload: <path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M5 19.5h14" />,
  bluetooth: <path d="M7 7.5l10 9-5 4.5V3l5 4.5-10 9" />,
  usb: (
    <>
      <path d="M12 3v15M12 18a2 2 0 1 0 0 .1M12 13l-4-2.5V8M12 11l4-2.5V6.5" />
      <rect x="6.7" y="6" width="2.6" height="2.4" rx=".4" {...F} />
      <circle cx="16" cy="5.6" r="1.3" {...F} />
    </>
  ),
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  unlink: <path d="M8.5 5.5l-1-2M5.5 8.5l-2-1M15.5 18.5l1 2M18.5 15.5l2 1M10 14l-1.7 1.7a2.8 2.8 0 0 1-4-4L6 10M14 10l1.7-1.7a2.8 2.8 0 0 1 4 4L18 14" />,
  chip: (
    <>
      <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" />
      <path d="M9.5 3.5v3M14.5 3.5v3M9.5 17.5v3M14.5 17.5v3M3.5 9.5h3M3.5 14.5h3M17.5 9.5h3M17.5 14.5h3" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.5v2.4M12 18.1v2.4M3.5 12h2.4M18.1 12h2.4M6 6l1.7 1.7M16.3 16.3L18 18M6 18l1.7-1.7M16.3 7.7L18 6" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.5M12 7.6v.2" />
    </>
  ),
  warn: (
    <>
      <path d="M12 4l9 15.5H3z" />
      <path d="M12 10v4.5M12 17v.2" />
    </>
  ),
  bolt: <path d="M13 3.5L6 13.5h5.5l-1 7 7-10H12z" />,
  ingot: (
    <>
      <path d="M3.5 17.5l2.8-8h11.4l2.8 8z" />
      <path d="M7.8 9.5l1-3h6.4l1 3" />
    </>
  ),
  eye: (
    <>
      <path d="M2.8 12s3.4-6 9.2-6 9.2 6 9.2 6-3.4 6-9.2 6-9.2-6-9.2-6z" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="1.5" />
      <path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
    </>
  ),
  'chevron-right': <path d="M9.5 6l6 6-6 6" />,
  'chevron-left': <path d="M14.5 6l-6 6 6 6" />,
  'chevron-down': <path d="M6 9.5l6 6 6-6" />,
  'chevron-up': <path d="M6 14.5l6-6 6 6" />,
  listen: (
    <>
      <circle cx="12" cy="12" r="2.2" {...F} />
      <path d="M8.2 8.2a5.4 5.4 0 0 0 0 7.6M15.8 8.2a5.4 5.4 0 0 1 0 7.6M5.4 5.4a9.3 9.3 0 0 0 0 13.2M18.6 5.4a9.3 9.3 0 0 1 0 13.2" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2.5" y="6.5" width="19" height="11" rx="1.8" />
      <path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M6 13.5h.01M18 13.5h.01M8.5 13.5h7" strokeWidth="2" />
    </>
  ),
  house: (
    <>
      <path d="M4 11l8-6.5 8 6.5M6.5 9.4V19h11V9.4" />
      <path d="M9.6 14.2a3.4 3.4 0 0 1 4.8 0M11 16.2a1.4 1.4 0 0 1 2 0" />
    </>
  ),
  library: <path d="M5 4.5v15M9 4.5v15M13 6l4 13.5M5 19.5h14" />,
  controller: (
    <>
      <rect x="2.8" y="7" width="18.4" height="10.5" rx="4.6" />
      <path d="M7.4 10.2v4.2M5.3 12.3h4.2" />
      <circle cx="16.2" cy="10.9" r="1" {...F} />
      <circle cx="18" cy="12.6" r="1" {...F} />
      <circle cx="14.4" cy="12.6" r="1" {...F} />
      <circle cx="16.2" cy="14.3" r="1" {...F} />
    </>
  ),
  door: (
    <>
      <path d="M5.5 20.5V8.5a6.5 6.5 0 0 1 13 0v12" />
      <path d="M3.5 20.5h17M12 20.5V9" />
    </>
  ),
  flask: <path d="M9.5 3.5h5M10.5 3.5v5.2L5.2 18a1.8 1.8 0 0 0 1.6 2.5h10.4a1.8 1.8 0 0 0 1.6-2.5l-5.3-9.3V3.5M7.6 14h8.8" />,
  power: <path d="M12 3.5v8M7.2 6.6a7 7 0 1 0 9.6 0" />,
  led: (
    <>
      <circle cx="12" cy="13" r="3.4" />
      <path d="M12 3.5v2.5M5.3 6.3l1.8 1.8M18.7 6.3l-1.8 1.8M3.5 13h2.5M18 13h2.5" />
    </>
  ),
  shield: <path d="M12 3.5l7 2.6v5.6c0 4.4-3 7.6-7 8.8-4-1.2-7-4.4-7-8.8V6.1z" />,
  hex: <path d="M7 4.5h10l5 7.5-5 7.5H7l-5-7.5z" />,
  sparkline: <path d="M3.5 16.5l4.5-5 3.5 3 4-7 5 5" />,
  pencil: <path d="M15.5 4.5l4 4L9 19l-5 1 1-5zM13.5 6.5l4 4" />,
  diamond: <path d="M12 4l7 8-7 8-7-8z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="3.8" />
      <path d="M12 3.5v1.8M12 18.7v1.8M3.5 12h1.8M18.7 12h1.8M6 6l1.3 1.3M16.7 16.7L18 18M6 18l1.3-1.3M16.7 7.3L18 6" />
    </>
  ),
} satisfies Record<string, ReactNode>

export type GlyphName = keyof typeof G

export function Glyph({
  name,
  size = 18,
  stroke = 1.6,
  className,
  style,
  title,
}: {
  name: GlyphName
  size?: number
  stroke?: number
  className?: string
  style?: CSSProperties
  title?: string
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title ? <title>{title}</title> : null}
      {G[name]}
    </svg>
  )
}
