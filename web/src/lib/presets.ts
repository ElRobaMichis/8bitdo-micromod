/**
 * Built-in presets, ported 1:1 from `src/presets.rs` (same names, same keys).
 */

import type { ButtonId } from './buttons'
import type { Bi } from './keycodes'
import { importProfile } from './profile'

export type PresetTag = 'reading' | 'study' | 'creative' | 'media' | 'stream' | 'fitness' | 'power' | 'mouse' | 'home' | 'factory'

export interface Preset {
  id: string
  name: string
  blurb: Bi
  tag: PresetTag
  disableSleep: boolean
  custom: boolean
  micromod: boolean
  buttons: Partial<Record<ButtonId, string[]>>
  layer1?: Partial<Record<ButtonId, string[]>>
}

export const PRESETS: readonly Preset[] = [
  {
    id: 'anki',
    name: 'Anki',
    tag: 'study',
    blurb: { en: 'Flashcards on Windows / Linux: Space to flip, 1–4 to grade, undo, suspend.', es: 'Tarjetas en Windows / Linux: Espacio para girar, 1–4 para calificar, deshacer, suspender.' },
    disableSleep: false, custom: true, micromod: false,
    buttons: {
      A: ['Space'], B: ['1'], X: ['2'], Y: ['4'], L: ['LCtrl', 'Z'], L2: ['-'], R: ['Space'], R2: ['3'],
      Up: ['Up'], Down: ['Down'], Left: ['Left'], Right: ['Right'], Minus: ['LShift', '2'], Plus: ['E'], Star: ['R'],
    },
  },
  {
    id: 'anki-mac',
    name: 'Anki (macOS / iPad)',
    tag: 'study',
    blurb: { en: 'Same grading layout with ⌘Z undo and page scrolling.', es: 'La misma disposición con ⌘Z para deshacer y desplazamiento por páginas.' },
    disableSleep: false, custom: true, micromod: false,
    buttons: {
      A: ['Space'], B: ['1'], X: ['2'], Y: ['4'], L: ['LWin', 'Z'], L2: ['-'], R: ['Space'], R2: ['3'],
      Up: ['Up'], Down: ['Down'], Left: ['PageUp'], Right: ['PageDown'], Minus: ['H'], Plus: ['E'], Star: ['R'],
    },
  },
  {
    id: 'kindle-koreader',
    name: 'Kindle (KOReader)',
    tag: 'reading',
    blurb: { en: 'Pairs with micromod.koplugin on jailbroken Kindles: page turns, brightness, warmth, profiles and Stealth LED.', es: 'Para micromod.koplugin en Kindles con jailbreak: pasar página, brillo, calidez, perfiles y LED sigiloso.' },
    disableSleep: false, custom: false, micromod: false,
    buttons: {
      A: ['G'], B: ['J'], X: ['H'], Y: ['I'], Up: ['C'], Down: ['D'], Left: ['E'], Right: ['F'],
      L: ['K'], R: ['M'], L2: ['L'], R2: ['R'], Minus: ['N'], Plus: ['O'], Heart: ['S'],
    },
  },
  {
    id: 'koreader-touchfree',
    name: 'KOReader Touch-Free',
    tag: 'reading',
    blurb: { en: 'Full touch-free menu & reading control for KOReader externalkeyboard (#16374), plus BT 1–4 on Layer 1.', es: 'Control total de menús y lectura sin pantalla táctil para KOReader externalkeyboard (#16374), con BT 1–4 en Capa 1.' },
    disableSleep: false, custom: true, micromod: true,
    buttons: {
      Up: ['Up'], Down: ['Down'], Left: ['Left'], Right: ['Right'],
      A: ['Enter'], B: ['Esc'], X: ['F1'], Y: ['LShift'],
      L: ['PageUp'], R: ['PageDown'], L2: ['F6'], R2: ['F7'],
      Minus: ['LCtrl'], Plus: ['Enter'], Heart: ['Home'], Star: ['MO(1)'],
    },
    layer1: {
      A: ['BT1'], B: ['BT2'], X: ['BT3'], Y: ['BT4'],
    },
  },
  {
    id: 'kobo',
    name: 'Kobo page turner',
    tag: 'reading',
    blurb: { en: 'Every button turns pages. Stays awake for long reading sessions.', es: 'Todos los botones pasan página. No se duerme en lecturas largas.' },
    disableSleep: true, custom: true, micromod: false,
    buttons: {
      A: ['Right'], B: ['Right'], X: ['Left'], Y: ['Left'], Up: ['PageUp'], Down: ['PageDown'], Left: ['Left'], Right: ['Right'],
      L: ['Left'], L2: ['Left'], R: ['Right'], R2: ['Right'], Minus: ['Esc'], Plus: ['Tab'], Star: ['Home'],
    },
  },
  {
    id: 'boox',
    name: 'Onyx Boox',
    tag: 'reading',
    blurb: { en: 'Page turns plus F4 for a full e-ink refresh.', es: 'Pasar página y F4 para refrescar la tinta electrónica.' },
    disableSleep: true, custom: true, micromod: false,
    buttons: {
      A: ['Right'], B: ['PageDown'], X: ['Left'], Y: ['F4'], Up: ['Up'], Down: ['Down'], Left: ['Left'], Right: ['Right'],
      L: ['Left'], R: ['Right'], L2: ['-'], R2: ['='], Minus: ['Esc'], Plus: ['F4'], Star: ['Home'],
    },
  },
  {
    id: 'supernote',
    name: 'Supernote',
    tag: 'reading',
    blurb: { en: 'Page turns plus F10 screen refresh.', es: 'Pasar página y F10 para refrescar la pantalla.' },
    disableSleep: true, custom: true, micromod: false,
    buttons: {
      A: ['Right'], B: ['PageDown'], X: ['Left'], Y: ['F10'], Up: ['Up'], Down: ['Down'], Left: ['Left'], Right: ['Right'],
      L: ['Left'], R: ['Right'], Minus: ['Esc'], Plus: ['F10'], Star: ['Home'],
    },
  },
  {
    id: 'procreate',
    name: 'Procreate',
    tag: 'creative',
    blurb: { en: 'Brush, eraser, smudge, undo/redo and brush size on iPad.', es: 'Pincel, borrador, difuminar, deshacer/rehacer y tamaño de pincel en iPad.' },
    disableSleep: false, custom: true, micromod: false,
    buttons: {
      A: ['B'], B: ['E'], X: ['S'], Y: ['L'], L: ['LWin', 'Z'], L2: ['LWin', 'LShift', 'Z'], R: [']'], R2: ['['],
      Plus: ['LWin', ']'], Minus: ['LWin', '['], Up: ['LWin', '0'], Down: ['LWin', 'K'], Left: ['LWin', 'C'], Right: ['LWin', 'V'], Star: ['Space'],
    },
  },
  {
    id: 'clipstudio',
    name: 'Clip Studio Paint',
    tag: 'creative',
    blurb: { en: 'Undo, redo, eyedropper, flip, brush size and hand tool.', es: 'Deshacer, rehacer, cuentagotas, voltear, tamaño de pincel y mano.' },
    disableSleep: false, custom: true, micromod: false,
    buttons: {
      A: ['B'], B: ['E'], X: ['I'], Y: ['C'], L: ['LCtrl', 'Z'], L2: ['LCtrl', 'Y'], R: [']'], R2: ['['],
      Up: ['Space'], Down: ['LShift'], Left: ['H'], Right: ['LCtrl', 'T'], Minus: ['LCtrl', '-'], Plus: ['LCtrl', '='], Star: ['Enter'],
    },
  },
  {
    id: 'lightroom',
    name: 'Lightroom culling',
    tag: 'creative',
    blurb: { en: 'Pick, reject, unflag and star ratings while browsing photos.', es: 'Elegir, rechazar, desmarcar y estrellas mientras revisas fotos.' },
    disableSleep: false, custom: true, micromod: false,
    buttons: {
      Left: ['Left'], Right: ['Right'], Up: ['P'], Down: ['X'], A: ['P'], B: ['X'], X: ['U'], Y: ['Space'],
      L: ['1'], L2: ['2'], R: ['3'], R2: ['5'], Minus: ['LCtrl', 'Z'], Plus: ['G'], Star: ['D'],
    },
  },
  {
    id: 'zwift',
    name: 'Zwift',
    tag: 'fitness',
    blurb: { en: 'Steering, power-ups, Ride On!, camera angles and resistance.', es: 'Dirección, potenciadores, Ride On!, cámaras y resistencia.' },
    disableSleep: true, custom: true, micromod: false,
    buttons: {
      Up: ['Up'], Down: ['Down'], Left: ['Left'], Right: ['Right'], A: ['Enter'], B: ['Esc'], X: ['Space'], Y: ['F3'],
      L: ['1'], R: ['3'], L2: ['6'], R2: ['8'], Minus: ['PageDown'], Plus: ['PageUp'], Star: ['F10'],
    },
  },
  {
    id: 'obs',
    name: 'OBS scene switcher',
    tag: 'stream',
    blurb: { en: 'F13–F24 scene hotkeys, plus a media & launcher layer on L2.', es: 'Atajos de escena F13–F24 y una capa de medios y apps en L2.' },
    disableSleep: true, custom: true, micromod: true,
    buttons: {
      Up: ['F13'], Down: ['F14'], Left: ['F15'], Right: ['F16'], A: ['F17'], B: ['F18'], X: ['F19'], Y: ['F20'],
      L: ['F21'], R: ['F22'], L2: ['MO(1)'], R2: ['F23'], Minus: ['F24'], Plus: ['LCtrl', 'LShift', 'F13'], Star: ['LCtrl', 'LShift', 'F14'], Heart: ['Mute'],
    },
    layer1: {
      Up: ['Vol+'], Down: ['Vol-'], Left: ['Prev'], Right: ['Next'], A: ['Play/Pause'], B: ['Mute'], X: ['Calc'], Y: ['Explorer'], L: ['Browser'], R: ['MediaApp'],
    },
  },
  {
    id: 'podcasts',
    name: 'Podcasts & Audiobooks',
    tag: 'media',
    blurb: { en: 'Skip forward/back 15s (Fast Forward / Rewind) on iPad, iPhone, Android and PC, plus volume and play/pause.', es: 'Saltar ±15s (Avance rápido / Retroceder) en iPad, iPhone, Android y PC, además de volumen y reproducción.' },
    disableSleep: false, custom: true, micromod: true,
    buttons: {
      Up: ['Vol+'], Down: ['Vol-'], Left: ['Rewind'], Right: ['FastForward'],
      A: ['PlayPause'], B: ['Mute'], X: ['Prev'], Y: ['Next'],
      L: ['Rewind'], R: ['FastForward'], L2: ['Vol-'], R2: ['Vol+'],
      Minus: ['Prev'], Plus: ['Next'], Star: ['PlayPause'],
    },
  },
  {
    id: 'media',
    name: 'Media remote',
    tag: 'media',
    blurb: { en: 'Volume, playback, brightness and sleep — over Bluetooth.', es: 'Volumen, reproducción, brillo y suspensión, por Bluetooth.' },
    disableSleep: false, custom: true, micromod: true,
    buttons: {
      Up: ['Vol+'], Down: ['Vol-'], Left: ['Prev'], Right: ['Next'], A: ['Play/Pause'], B: ['Mute'], X: ['Bright+'], Y: ['Bright-'],
      L: ['Vol-'], R: ['Vol+'], L2: ['Prev'], R2: ['Next'], Minus: ['Back'], Plus: ['Forward'], Star: ['Sleep'], Heart: ['AC Home'],
    },
  },
  {
    id: 'qmk-demo',
    name: 'QMK power remote',
    tag: 'power',
    blurb: { en: 'Tap dance, two layers and app launchers — a tour of MicroMod.', es: 'Tap dance, dos capas y lanzadores de apps: un recorrido por MicroMod.' },
    disableSleep: false, custom: true, micromod: true,
    buttons: {
      Up: ['Vol+'], Down: ['Vol-'], Left: ['Prev'], Right: ['Next'], A: ['TapDance', 'Play/Pause', 'Next', 'Mute'], B: ['TapDance', 'Space', 'Prev', 'Calc'],
      X: ['Calc'], Y: ['Explorer'], L: ['Vol-'], R: ['Vol+'], L2: ['MO(1)'], R2: ['LT(1)', 'Play/Pause'], Minus: ['Back'], Plus: ['Forward'], Star: ['TG(1)'],
    },
    layer1: {
      Up: ['Up'], Down: ['Down'], Left: ['Left'], Right: ['Right'], A: ['1'], B: ['2'], X: ['3'], Y: ['4'], L: ['Browser'], R: ['MediaApp'], Minus: ['Search'], Plus: ['Mail'],
    },
  },
  {
    id: 'mouse',
    name: 'Kinetic mouse',
    tag: 'mouse',
    blurb: { en: 'The whole controller is a mouse: D-pad moves, A/B click, X/Y scroll.', es: 'Todo el mando es un ratón: la cruceta mueve, A/B hacen clic, X/Y desplazan.' },
    disableSleep: true, custom: true, micromod: true,
    buttons: {
      Up: ['MouseUp'], Down: ['MouseDn'], Left: ['MouseL'], Right: ['MouseR'], A: ['ClickL'], B: ['ClickR'], X: ['ScrollUp'], Y: ['ScrollDn'],
      L: ['ClickL'], R: ['ClickR'], L2: ['MsSlow'], R2: ['MsFast'], Minus: ['PanL'], Plus: ['PanR'], Star: ['ClickM'],
    },
  },
  {
    id: 'smarthome',
    name: 'Smart home remote',
    tag: 'home',
    blurb: { en: 'Lights, scenes and the garage via the Smart Home bridge.', es: 'Luces, escenas y garaje mediante el puente de hogar inteligente.' },
    disableSleep: true, custom: true, micromod: true,
    buttons: {
      A: ['LCtrl', 'LShift', 'LAlt', 'F13'], B: ['LCtrl', 'LShift', 'LAlt', 'F14'], X: ['LCtrl', 'LShift', 'LAlt', 'F15'], Y: ['LCtrl', 'LShift', 'LAlt', 'F16'],
      Up: ['LCtrl', 'LShift', 'LAlt', 'F17'], Down: ['LCtrl', 'LShift', 'LAlt', 'F18'], Left: ['LCtrl', 'LShift', 'LAlt', 'F19'], Right: ['LCtrl', 'LShift', 'LAlt', 'F20'],
      L: ['Vol-'], R: ['Vol+'], L2: ['MO(2)'], R2: ['Play/Pause'], Minus: ['Leader'], Plus: ['Repeat'], Star: ['TG(2)'],
    },
  },
  {
    id: 'default',
    name: 'Factory default',
    tag: 'factory',
    blurb: { en: 'Back to the original K-mode letters (custom map off).', es: 'Vuelve a las letras originales del modo K (mapa personalizado desactivado).' },
    disableSleep: false, custom: false, micromod: false,
    buttons: {},
  },
]

export function presetRecord(p: Preset): Uint8Array {
  return importProfile({
    name: p.name,
    disable_sleep: p.disableSleep,
    stealth_led: false,
    custom_enabled: p.custom,
    buttons: p.buttons,
    layer1: p.layer1 ?? {},
  }).record
}
