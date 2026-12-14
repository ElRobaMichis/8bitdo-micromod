/**
 * Complete MicroMod keycode catalog.
 *
 * - USB HID Usage Page 0x07 keyboard codes (0x04..0x73, modifiers 0xE0..0xE7)
 * - MicroMod consumer / system / mouse / macro / QMK-Ultra codes (engine.rs)
 *
 * `name` is the canonical name printed by the Rust CLI (`hid_code_to_name`) so that
 * exported profiles round-trip through `cargo run -- write -i profile.json`.
 */

import type { GlyphName } from '../ui/glyphs'

export type Category = 'key' | 'modifier' | 'media' | 'system' | 'mouse' | 'layer' | 'power' | 'macro'

export type KeyGroup =
  | 'letters' | 'digits' | 'symbols' | 'editing' | 'fkeys' | 'fkeys-ext' | 'nav' | 'arrows'
  | 'locks' | 'numpad' | 'mods'
  | 'volume' | 'playback' | 'display' | 'apps' | 'browse' | 'system'
  | 'mouse-move' | 'mouse-click' | 'mouse-wheel' | 'mouse-speed'
  | 'layer-1' | 'layer-2' | 'layer-any'
  | 'tap-hold' | 'utility' | 'recording' | 'macro'

export type Bi = { en: string; es: string }

export interface KeyDef {
  code: number
  /** Canonical CLI name (`hid_code_to_name`), or hex if the CLI has none. */
  name: string
  /** Short legend for keycaps and callouts. */
  label: string
  /** Optional ultra-short keycap text for the on-screen keyboard. */
  cap?: string
  long: Bi
  desc?: Bi
  cat: Category
  group: KeyGroup
  glyph?: GlyphName
  aliases?: string[]
  /** Requires MicroMod firmware (stock 8BitDo firmware only understands HID keyboard codes). */
  micromod?: boolean
  /** Layer / tap-hold constructors that only work when placed on layer 0. */
  baseOnly?: boolean
}

const K = (code: number, name: string, label: string, en: string, es: string, group: KeyGroup, extra: Partial<KeyDef> = {}): KeyDef => ({
  code,
  name,
  label,
  long: { en, es },
  cat: 'key',
  group,
  ...extra,
})

const defs: KeyDef[] = []

// Letters A..Z
for (let i = 0; i < 26; i++) {
  const ch = String.fromCharCode(65 + i)
  defs.push(K(0x04 + i, ch, ch, `Letter ${ch}`, `Letra ${ch}`, 'letters'))
}
// Digits 1..9, 0
for (let i = 0; i < 9; i++) {
  const d = String(i + 1)
  defs.push(K(0x1e + i, d, d, `Digit ${d}`, `Número ${d}`, 'digits'))
}
defs.push(K(0x27, '0', '0', 'Digit 0', 'Número 0', 'digits'))

defs.push(
  K(0x28, 'Enter', 'Enter', 'Enter', 'Intro', 'editing', { aliases: ['return', 'intro'] }),
  K(0x29, 'Esc', 'Esc', 'Escape', 'Escape', 'editing', { aliases: ['escape'] }),
  K(0x2a, 'Backspace', 'Bksp', 'Backspace', 'Retroceso', 'editing', { cap: 'Back', aliases: ['borrar', 'delete back'] }),
  K(0x2b, 'Tab', 'Tab', 'Tab', 'Tabulador', 'editing'),
  K(0x2c, 'Space', 'Space', 'Space bar', 'Barra espaciadora', 'editing', { aliases: ['espacio', 'spacebar'] }),
  K(0x2d, '-', '-', 'Minus / hyphen', 'Guion', 'symbols'),
  K(0x2e, '=', '=', 'Equals', 'Igual', 'symbols'),
  K(0x2f, '[', '[', 'Left bracket', 'Corchete izquierdo', 'symbols'),
  K(0x30, ']', ']', 'Right bracket', 'Corchete derecho', 'symbols'),
  K(0x31, '\\', '\\', 'Backslash', 'Barra invertida', 'symbols'),
  K(0x33, ';', ';', 'Semicolon', 'Punto y coma', 'symbols'),
  K(0x34, "'", "'", 'Quote', 'Comilla', 'symbols'),
  K(0x35, '`', '`', 'Grave accent', 'Acento grave', 'symbols'),
  K(0x36, ',', ',', 'Comma', 'Coma', 'symbols'),
  K(0x37, '.', '.', 'Period', 'Punto', 'symbols'),
  K(0x38, '/', '/', 'Slash', 'Barra', 'symbols'),
  K(0x39, 'CapsLock', 'Caps', 'Caps Lock', 'Bloq Mayús', 'locks', { aliases: ['caps'] }),
)
for (let i = 0; i < 12; i++) {
  defs.push(K(0x3a + i, `F${i + 1}`, `F${i + 1}`, `Function key F${i + 1}`, `Tecla de función F${i + 1}`, 'fkeys'))
}
defs.push(
  K(0x46, 'PrintScreen', 'PrtSc', 'Print Screen', 'Imprimir pantalla', 'locks', { cap: 'PrtSc', aliases: ['screenshot', 'captura'] }),
  K(0x47, 'ScrollLock', 'ScrLk', 'Scroll Lock', 'Bloq Despl', 'locks'),
  K(0x48, 'Pause', 'Pause', 'Pause / Break', 'Pausa', 'locks'),
  K(0x49, 'Insert', 'Ins', 'Insert', 'Insertar', 'nav'),
  K(0x4a, 'Home', 'Home', 'Home', 'Inicio', 'nav'),
  K(0x4b, 'PageUp', 'PgUp', 'Page Up', 'Re Pág', 'nav', { aliases: ['pgup'] }),
  K(0x4c, 'Delete', 'Del', 'Delete', 'Suprimir', 'nav', { aliases: ['supr'] }),
  K(0x4d, 'End', 'End', 'End', 'Fin', 'nav'),
  K(0x4e, 'PageDown', 'PgDn', 'Page Down', 'Av Pág', 'nav', { aliases: ['pgdn'] }),
  K(0x4f, 'Right', '→', 'Arrow right', 'Flecha derecha', 'arrows', { aliases: ['arrow'] }),
  K(0x50, 'Left', '←', 'Arrow left', 'Flecha izquierda', 'arrows', { aliases: ['arrow'] }),
  K(0x51, 'Down', '↓', 'Arrow down', 'Flecha abajo', 'arrows', { aliases: ['arrow'] }),
  K(0x52, 'Up', '↑', 'Arrow up', 'Flecha arriba', 'arrows', { aliases: ['arrow'] }),
  K(0x53, 'NumLock', 'NumLk', 'Num Lock', 'Bloq Num', 'numpad', { cap: 'Num' }),
  K(0x54, 'Num/', 'Num /', 'Keypad divide', 'Teclado num. ÷', 'numpad', { cap: '/' }),
  K(0x55, 'Num*', 'Num *', 'Keypad multiply', 'Teclado num. ×', 'numpad', { cap: '*' }),
  K(0x56, 'Num-', 'Num −', 'Keypad minus', 'Teclado num. −', 'numpad', { cap: '−' }),
  K(0x57, 'Num+', 'Num +', 'Keypad plus', 'Teclado num. +', 'numpad', { cap: '+' }),
  K(0x58, 'NumEnter', 'Num ↵', 'Keypad Enter', 'Intro numérico', 'numpad', { cap: 'Ent' }),
)
for (let i = 0; i < 9; i++) {
  defs.push(K(0x59 + i, `Num${i + 1}`, `Num ${i + 1}`, `Keypad ${i + 1}`, `Teclado num. ${i + 1}`, 'numpad', { cap: String(i + 1) }))
}
defs.push(
  K(0x62, 'Num0', 'Num 0', 'Keypad 0', 'Teclado num. 0', 'numpad', { cap: '0' }),
  K(0x63, 'Num.', 'Num .', 'Keypad decimal', 'Teclado num. decimal', 'numpad', { cap: '.' }),
  K(0x64, '0x64', 'ISO \\', 'ISO extra key (< >)', 'Tecla ISO (< >)', 'symbols', { cap: '<>' }),
  K(0x65, '0x65', 'Menu', 'Context menu', 'Menú contextual', 'locks', { aliases: ['application', 'menu'] }),
)
for (let i = 0; i < 12; i++) {
  defs.push(
    K(0x68 + i, `F${i + 13}`, `F${i + 13}`, `Function key F${i + 13}`, `Tecla de función F${i + 13}`, 'fkeys-ext', {
      desc: {
        en: 'Extended F-keys: no app uses them by default, perfect for hotkeys in OBS, AutoHotkey or Home Assistant.',
        es: 'Teclas F extendidas: ninguna app las usa por defecto, ideales para atajos en OBS, AutoHotkey o Home Assistant.',
      },
    }),
  )
}

// Modifiers
const MOD = (code: number, name: string, label: string, en: string, es: string): KeyDef => ({
  code,
  name,
  label,
  long: { en, es },
  cat: 'modifier',
  group: 'mods',
})
defs.push(
  MOD(0xe0, 'LCtrl', 'Ctrl', 'Left Control', 'Control izquierdo'),
  MOD(0xe1, 'LShift', 'Shift', 'Left Shift', 'Mayús izquierda'),
  MOD(0xe2, 'LAlt', 'Alt', 'Left Alt / Option', 'Alt izquierdo / Opción'),
  MOD(0xe3, 'LWin', 'Win', 'Left Windows / Command', 'Windows / Comando izquierdo'),
  MOD(0xe4, 'RCtrl', 'RCtrl', 'Right Control', 'Control derecho'),
  MOD(0xe5, 'RShift', 'RShift', 'Right Shift', 'Mayús derecha'),
  MOD(0xe6, 'RAlt', 'AltGr', 'Right Alt / AltGr', 'Alt derecho / AltGr'),
  MOD(0xe7, 'RWin', 'RWin', 'Right Windows / Command', 'Windows / Comando derecho'),
)

// Consumer / media (MicroMod restores these over Bluetooth)
const MEDIA = (code: number, name: string, label: string, en: string, es: string, group: KeyGroup, glyph: GlyphName, aliases: string[] = []): KeyDef => ({
  code,
  name,
  label,
  long: { en, es },
  cat: group === 'system' ? 'system' : 'media',
  group,
  glyph,
  aliases,
  micromod: true,
})
defs.push(
  MEDIA(0xea, 'Vol-', 'Vol −', 'Volume down', 'Bajar volumen', 'volume', 'vol-down', ['volume', 'quieter', 'volumen']),
  MEDIA(0xce, 'Mute', 'Mute', 'Mute', 'Silenciar', 'volume', 'mute', ['silence', 'silencio']),
  MEDIA(0xe9, 'Vol+', 'Vol +', 'Volume up', 'Subir volumen', 'volume', 'vol-up', ['volume', 'louder', 'volumen']),
  MEDIA(0xb6, 'Prev', 'Prev', 'Previous track', 'Pista anterior', 'playback', 'prev', ['previous', 'anterior']),
  MEDIA(0xb4, 'Rewind', 'Rewind', 'Rewind / skip back (podcasts)', 'Retroceder / saltar atrás (podcasts)', 'playback', 'prev', ['rewind', 'podcast', 'back', 'retroceder']),
  MEDIA(0xc2, 'PlayPause', 'Play/Pause', 'Play / pause', 'Reproducir / pausa', 'playback', 'play-pause', ['play', 'pause', 'reproducir']),
  MEDIA(0xb2, 'FastForward', 'Fast Fwd', 'Fast forward / skip ahead (podcasts)', 'Avance rápido / saltar adelante (podcasts)', 'playback', 'next', ['fast forward', 'podcast', 'skip', 'adelantar']),
  MEDIA(0xb5, 'Next', 'Next', 'Next track', 'Siguiente pista', 'playback', 'next', ['siguiente', 'skip']),
  MEDIA(0xb7, 'Stop', 'Stop', 'Stop playback', 'Detener reproducción', 'playback', 'stop', ['detener']),
  MEDIA(0xb9, 'Bright-', 'Bright −', 'Brightness down', 'Bajar brillo', 'display', 'bright-down', ['brightness', 'brillo', 'screen']),
  MEDIA(0xb8, 'Bright+', 'Bright +', 'Brightness up', 'Subir brillo', 'display', 'bright-up', ['brightness', 'brillo', 'screen']),
  MEDIA(0xbd, 'Calc', 'Calc', 'Open calculator', 'Abrir calculadora', 'apps', 'calc', ['calculator', 'calculadora']),
  MEDIA(0xbe, 'Explorer', 'Files', 'Open file explorer', 'Abrir explorador de archivos', 'apps', 'folder', ['explorer', 'files', 'archivos', 'finder']),
  MEDIA(0xbf, 'Browser', 'Browser', 'Open web browser', 'Abrir navegador web', 'apps', 'globe', ['web', 'internet', 'navegador', 'home']),
  MEDIA(0xb1, 'Mail', 'Mail', 'Open email', 'Abrir correo', 'apps', 'mail', ['email', 'correo']),
  MEDIA(0xc0, 'MediaApp', 'Player', 'Open media player', 'Abrir reproductor', 'apps', 'music', ['music', 'música', 'player']),
  MEDIA(0xbb, 'Back', 'Back', 'Browser back', 'Navegador: atrás', 'browse', 'back', ['atrás', 'previous page']),
  MEDIA(0xbc, 'Forward', 'Forward', 'Browser forward', 'Navegador: adelante', 'browse', 'forward', ['adelante', 'next page']),
  MEDIA(0xba, 'Search', 'Search', 'Search', 'Buscar', 'browse', 'search', ['buscar', 'find']),
  MEDIA(0xd4, 'ACHome', 'Home', 'AC Home (opens browser)', 'AC Home (abre el navegador)', 'browse', 'home', ['home']),
  MEDIA(0xb3, 'Sleep', 'Sleep', 'Put computer to sleep', 'Suspender el equipo', 'system', 'moon', ['suspend', 'suspender', 'dormir']),
)

// Kinetic mouse
const MS = (code: number, name: string, label: string, en: string, es: string, group: KeyGroup, glyph: GlyphName, desc?: Bi): KeyDef => ({
  code,
  name,
  label,
  long: { en, es },
  cat: 'mouse',
  group,
  glyph,
  desc,
  micromod: true,
  aliases: ['mouse', 'ratón', 'raton', 'cursor'],
})
defs.push(
  MS(0xd0, 'MouseUp', 'Cursor ↑', 'Move cursor up', 'Mover cursor arriba', 'mouse-move', 'cursor-up'),
  MS(0xd2, 'MouseL', 'Cursor ←', 'Move cursor left', 'Mover cursor a la izquierda', 'mouse-move', 'cursor-left'),
  MS(0xd3, 'MouseR', 'Cursor →', 'Move cursor right', 'Mover cursor a la derecha', 'mouse-move', 'cursor-right'),
  MS(0xd1, 'MouseDn', 'Cursor ↓', 'Move cursor down', 'Mover cursor abajo', 'mouse-move', 'cursor-down'),
  MS(0xd5, 'ClickL', 'Click L', 'Left click', 'Clic izquierdo', 'mouse-click', 'click-left'),
  MS(0xd7, 'ClickM', 'Click M', 'Middle click', 'Clic central', 'mouse-click', 'click-middle'),
  MS(0xd6, 'ClickR', 'Click R', 'Right click', 'Clic derecho', 'mouse-click', 'click-right'),
  MS(0xd8, 'ScrollUp', 'Wheel ↑', 'Scroll up', 'Rueda arriba', 'mouse-wheel', 'wheel-up'),
  MS(0xd9, 'ScrollDn', 'Wheel ↓', 'Scroll down', 'Rueda abajo', 'mouse-wheel', 'wheel-down'),
  MS(0xda, 'PanL', 'Pan ←', 'Scroll left', 'Desplazar a la izquierda', 'mouse-wheel', 'pan-left'),
  MS(0xdb, 'PanR', 'Pan →', 'Scroll right', 'Desplazar a la derecha', 'mouse-wheel', 'pan-right'),
  MS(0xdc, 'MsSlow', 'Precision', 'Precision speed (hold)', 'Velocidad de precisión (mantener)', 'mouse-speed', 'slow', {
    en: 'While held, the cursor moves at about a third of the speed — for pixel work.',
    es: 'Mientras lo mantienes, el cursor va a un tercio de velocidad: ideal para precisión.',
  }),
  MS(0xdd, 'MsFast', 'Turbo', 'Turbo speed (hold)', 'Velocidad turbo (mantener)', 'mouse-speed', 'fast', {
    en: 'While held, the cursor accelerates harder and reaches about 2× the top speed.',
    es: 'Mientras lo mantienes, el cursor acelera más y alcanza casi el doble de velocidad.',
  }),
)

// Layers (the building's elevators)
const LAYER = (code: number, name: string, label: string, en: string, es: string, group: KeyGroup, glyph: GlyphName, desc: Bi, baseOnly = true): KeyDef => ({
  code,
  name,
  label,
  long: { en, es },
  desc,
  cat: 'layer',
  group,
  glyph,
  micromod: true,
  baseOnly,
  aliases: ['layer', 'capa', 'floor', 'piso'],
})
defs.push(
  LAYER(0xf0, 'MO(1)', 'Hold → 1', 'Momentary layer 1', 'Capa 1 momentánea', 'layer-1', 'floor-hold', {
    en: 'While you hold it, every other button uses layer 1. Let go and you are back on the base layer.',
    es: 'Mientras lo mantienes, el resto de botones usan la capa 1. Al soltar vuelves a la capa base.',
  }),
  LAYER(0xf1, 'TG(1)', 'Toggle 1', 'Toggle layer 1', 'Alternar capa 1', 'layer-1', 'floor-toggle', {
    en: 'Tap to stay on layer 1. Tap again to come back down.',
    es: 'Púlsalo para quedarte en la capa 1. Vuelve a pulsarlo para bajar.',
  }),
  LAYER(0xf2, 'LT(1)', 'Tap · Hold 1', 'Layer-tap: key or layer 1', 'Toque de capa: tecla o capa 1', 'layer-1', 'floor-tap', {
    en: 'A quick tap sends a key. Holding it (or pressing another button) opens layer 1 instead.',
    es: 'Un toque rápido envía una tecla. Si lo mantienes (o pulsas otro botón) abre la capa 1.',
  }),
  LAYER(0xf9, 'OSL(1)', 'Next → 1', 'One-shot layer 1', 'Capa 1 de un uso', 'layer-1', 'floor-oneshot', {
    en: 'The very next button you press comes from layer 1, then it drops back automatically.',
    es: 'El siguiente botón que pulses sale de la capa 1 y luego vuelve sola a la base.',
  }),
  LAYER(0xf4, 'MO(2)', 'Hold → 2', 'Momentary layer 2', 'Capa 2 momentánea', 'layer-2', 'floor-hold', {
    en: 'Activates layer 2 while held.',
    es: 'Activa la capa 2 mientras lo mantienes pulsado.',
  }),
  LAYER(0xf5, 'TG(2)', 'Toggle 2', 'Toggle layer 2', 'Alternar capa 2', 'layer-2', 'floor-toggle', {
    en: 'Tap to switch layer 2 on; tap again to switch it off.',
    es: 'Púlsalo para activar la capa 2; otra vez para desactivarla.',
  }),
  LAYER(0xee, 'MO(3)', 'Hold → 3', 'Momentary layer 3', 'Capa 3 momentánea', 'layer-2', 'floor-hold', {
    en: 'Activates layer 3 while held.',
    es: 'Activa la capa 3 mientras lo mantienes pulsado.',
  }),
  LAYER(0xef, 'TG(3)', 'Toggle 3', 'Toggle layer 3', 'Alternar capa 3', 'layer-2', 'floor-toggle', {
    en: 'Tap to switch layer 3 on; tap again to switch it off.',
    es: 'Púlsalo para activar la capa 3; otra vez para desactivarla.',
  }),
  LAYER(0xf6, 'LayerLock', 'Layer lock', 'Layer lock', 'Bloqueo de capa', 'layer-any', 'floor-lock', {
    en: 'While holding a momentary layer key, tap this to stay on that layer. Tap again to unlock.',
    es: 'Mientras mantienes una tecla de capa, púlsalo para quedarte en esa capa. Otra vez para soltarla.',
  }, false),
)

// QMK powers
const PWR = (code: number, name: string, label: string, en: string, es: string, group: KeyGroup, glyph: GlyphName, desc: Bi, extra: Partial<KeyDef> = {}): KeyDef => ({
  code,
  name,
  label,
  long: { en, es },
  desc,
  cat: 'power',
  group,
  glyph,
  micromod: true,
  ...extra,
})
defs.push(
  PWR(0xf3, 'TapDance', 'Tap dance', 'Tap dance', 'Tap dance (multitoque)', 'tap-hold', 'tapdance', {
    en: 'One button, three actions: single tap, double tap and hold.',
    es: 'Un botón, tres acciones: un toque, doble toque y mantener.',
  }, { aliases: ['double tap', 'doble', 'td'] }),
  PWR(0xf7, 'Mod-Tap', 'Mod-tap', 'Mod-tap', 'Mod-tap', 'tap-hold', 'modtap', {
    en: 'Tap for a key, hold for a modifier like Ctrl or Shift.',
    es: 'Toca para una tecla, mantén para un modificador como Ctrl o Mayús.',
  }, { aliases: ['modifier', 'mt'] }),
  PWR(0xf8, 'OSM', 'One-shot mod', 'One-shot modifier', 'Modificador de un uso', 'tap-hold', 'oneshot', {
    en: 'Tap once: the next key gets the modifier. Tap twice: it stays locked until tapped again.',
    es: 'Un toque: la siguiente tecla lleva el modificador. Dos toques: queda fijo hasta volver a pulsar.',
  }, { aliases: ['sticky', 'osm'] }),
  PWR(0xc3, 'GraveEsc', 'Grave Esc', 'Grave escape', 'Escape / acento grave', 'utility', 'grave', {
    en: 'Sends Esc. With Shift or Win held it sends ` instead.',
    es: 'Envía Esc. Con Mayús o Win pulsados envía ` en su lugar.',
  }),
  PWR(0xfa, 'Repeat', 'Repeat', 'Repeat last key', 'Repetir última tecla', 'utility', 'repeat', {
    en: 'Sends again whatever key or shortcut you pressed last.',
    es: 'Vuelve a enviar la última tecla o atajo que pulsaste.',
  }),
  PWR(0xfb, 'KeyLock', 'Key lock', 'Key lock', 'Bloqueo de tecla', 'utility', 'keylock', {
    en: 'The next button you tap stays held down until you tap it again. Great for drag or hold-to-run.',
    es: 'El siguiente botón que toques queda pulsado hasta que lo vuelvas a tocar. Ideal para arrastrar.',
  }),
  PWR(0xfe, 'Leader', 'Leader', 'Leader key', 'Tecla líder', 'utility', 'leader', {
    en: 'Tap it, then tap two buttons within 1.2 s to fire a built-in sequence (lock PC, screenshot, smart home…).',
    es: 'Púlsala y luego dos botones en 1,2 s para lanzar una secuencia integrada (bloquear PC, captura, hogar…).',
  }),
  PWR(0xff, 'SwapHands', 'Swap hands', 'Swap hands', 'Intercambiar manos', 'utility', 'swap', {
    en: 'Mirrors the controller: D-pad ↔ face buttons, L ↔ R. For one-handed use on either side.',
    es: 'Refleja el mando: cruceta ↔ botones, L ↔ R. Para usarlo con una sola mano en cualquier lado.',
  }, { baseOnly: true }),
  PWR(0xcc, 'BT1', 'BT 1', 'Bluetooth host 1', 'Dispositivo Bluetooth 1', 'utility', 'swap', {
    en: 'Switch to Bluetooth host 1 (reboots in ~300 ms with its own MAC and pairing). Put on layer 1 to switch devices effortlessly.',
    es: 'Cambia al dispositivo Bluetooth 1 (reinicia en ~300 ms con su propia MAC y emparejamiento). Ponlo en la capa 1 para cambiar de equipo al instante.',
  }, { aliases: ['bluetooth', 'host', 'bt_host1', 'switch'] }),
  PWR(0xcd, 'BT2', 'BT 2', 'Bluetooth host 2', 'Dispositivo Bluetooth 2', 'utility', 'swap', {
    en: 'Switch to Bluetooth host 2 (distinct MAC + independent pairing slot).',
    es: 'Cambia al dispositivo Bluetooth 2 (MAC distinta y emparejamiento independiente).',
  }, { aliases: ['bluetooth', 'host', 'bt_host2', 'switch'] }),
  PWR(0xcf, 'BT3', 'BT 3', 'Bluetooth host 3', 'Dispositivo Bluetooth 3', 'utility', 'swap', {
    en: 'Switch to Bluetooth host 3 (distinct MAC + independent pairing slot).',
    es: 'Cambia al dispositivo Bluetooth 3 (MAC distinta y emparejamiento independiente).',
  }, { aliases: ['bluetooth', 'host', 'bt_host3', 'switch'] }),
  PWR(0xde, 'BT4', 'BT 4', 'Bluetooth host 4', 'Dispositivo Bluetooth 4', 'utility', 'swap', {
    en: 'Switch to Bluetooth host 4 (distinct MAC + independent pairing slot).',
    es: 'Cambia al dispositivo Bluetooth 4 (MAC distinta y emparejamiento independiente).',
  }, { aliases: ['bluetooth', 'host', 'bt_host4', 'switch'] }),
  PWR(0xfc, 'DM Rec', 'Rec', 'Record dynamic macro', 'Grabar macro dinámica', 'recording', 'rec', {
    en: 'Tap to start recording up to 24 keystrokes, tap again to stop. Kept until the controller sleeps.',
    es: 'Toca para grabar hasta 24 pulsaciones y otra vez para parar. Se guarda hasta que el mando se duerme.',
  }),
  PWR(0xfd, 'DM Play', 'Play rec', 'Play dynamic macro', 'Reproducir macro dinámica', 'recording', 'play', {
    en: 'Replays the keystrokes captured with Rec.',
    es: 'Reproduce las pulsaciones capturadas con Grabar.',
  }),
)

// Scripted flash macros M0..M7
for (let i = 0; i < 8; i++) {
  defs.push({
    code: 0xc4 + i,
    name: `M${i}`,
    label: `M${i}`,
    long: { en: `Macro ${i}`, es: `Macro ${i}` },
    desc: {
      en: 'Runs a scripted macro stored on the controller: typed text, waits and shortcuts.',
      es: 'Ejecuta una macro guardada en el mando: texto, esperas y atajos.',
    },
    cat: 'macro',
    group: 'macro',
    glyph: 'macro',
    micromod: true,
    aliases: ['macro', 'script'],
  })
}

export const KEYCODES: readonly KeyDef[] = defs

const BY_CODE = new Map<number, KeyDef>()
for (const d of defs) BY_CODE.set(d.code, d)

export function keyDef(code: number): KeyDef | undefined {
  return BY_CODE.get(code)
}

export function isModifier(code: number): boolean {
  return code >= 0xe0 && code <= 0xe7
}
export function isMouse(code: number): boolean {
  return (code >= 0xd0 && code <= 0xd3) || (code >= 0xd5 && code <= 0xdd)
}
export function isMacro(code: number): boolean {
  return code >= 0xc4 && code <= 0xcb
}
export function isConsumer(code: number): boolean {
  return CONSUMER_CODES.has(code)
}
/** Codes that the engine's `emit_code` can send (valid as Tap-Dance / Mod-Tap / Layer-Tap arguments). */
export function isEmittable(code: number): boolean {
  if (code === 0) return true
  if ((code >= 0x04 && code <= 0x73) || isModifier(code)) return true
  return isConsumer(code) || code === 0xb3 || code === 0xc3
}
/** Plain keyboard usage (no consumer / QMK extension). Works on stock firmware. */
export function isStockKey(code: number): boolean {
  return (code >= 0x04 && code <= 0x73) || isModifier(code)
}

export const CONSUMER_CODES = new Set([0xe9, 0xea, 0xce, 0xc2, 0xb2, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xbb, 0xbc, 0xbd, 0xbe, 0xbf, 0xc0, 0xd4, 0xb1])

/** USB HID modifier bitmask helpers (bit0 = LCtrl … bit7 = RGui). */
export const MOD_BITS: readonly { bit: number; code: number }[] = Array.from({ length: 8 }, (_, i) => ({ bit: 1 << i, code: 0xe0 + i }))

export function modMaskToCodes(mask: number): number[] {
  return MOD_BITS.filter((m) => mask & m.bit).map((m) => m.code)
}
export function codesToModMask(codes: number[]): number {
  return codes.reduce((acc, c) => (isModifier(c) ? acc | (1 << (c - 0xe0)) : acc), 0)
}

export type OsFlavor = 'win' | 'mac'

export function modLabel(code: number, os: OsFlavor): string {
  if (os === 'mac') {
    switch (code) {
      case 0xe0: return '⌃ Ctrl'
      case 0xe1: return '⇧ Shift'
      case 0xe2: return '⌥ Opt'
      case 0xe3: return '⌘ Cmd'
      case 0xe4: return 'R⌃'
      case 0xe5: return 'R⇧'
      case 0xe6: return 'R⌥'
      case 0xe7: return 'R⌘'
    }
  }
  return keyDef(code)?.label ?? hex(code)
}

/** Label for any code, honoring the modifier flavor. */
export function codeLabel(code: number, os: OsFlavor = 'win'): string {
  if (isModifier(code)) return modLabel(code, os)
  return keyDef(code)?.label ?? hex(code)
}

export function hex(n: number): string {
  return '0x' + n.toString(16).toUpperCase().padStart(2, '0')
}

// ---------------------------------------------------------------------------
// CLI-compatible names (mirrors `name_to_hid_code` / `hid_code_to_name`)
// ---------------------------------------------------------------------------

const ALIASES: Record<string, number> = {
  none: 0x00, null: 0x00,
  enter: 0x28, return: 0x28, esc: 0x29, escape: 0x29, backspace: 0x2a, bksp: 0x2a, tab: 0x2b,
  space: 0x2c, spacebar: 0x2c, '-': 0x2d, minus: 0x2d, sub: 0x2d, '=': 0x2e, equal: 0x2e, equals: 0x2e,
  '[': 0x2f, lbracket: 0x2f, leftbracket: 0x2f, ']': 0x30, rbracket: 0x30, rightbracket: 0x30,
  '\\': 0x31, backslash: 0x31, ';': 0x33, semicolon: 0x33, "'": 0x34, quote: 0x34,
  '`': 0x35, grave: 0x35, tilde: 0x35, ',': 0x36, comma: 0x36, '.': 0x37, dot: 0x37, period: 0x37,
  '/': 0x38, slash: 0x38, question: 0x38, capslock: 0x39, caps: 0x39,
  printscreen: 0x46, prtscr: 0x46, scrolllock: 0x47, pause: 0x48, insert: 0x49, ins: 0x49,
  home: 0x4a, pageup: 0x4b, pgup: 0x4b, delete: 0x4c, del: 0x4c, end: 0x4d, pagedown: 0x4e, pgdn: 0x4e,
  right: 0x4f, left: 0x50, down: 0x51, up: 0x52,
  numlock: 0x53, 'num/': 0x54, kpdiv: 0x54, 'num*': 0x55, kpmul: 0x55, 'num-': 0x56, kpsub: 0x56,
  'num+': 0x57, kpadd: 0x57, numenter: 0x58, kpenter: 0x58, 'num0': 0x62, 'num.': 0x63,
  mail: 0xb1, fastforward: 0xb2, ff: 0xb2, sleep: 0xb3, rewind: 0xb4, rw: 0xb4, next: 0xb5, nexttrack: 0xb5, prev: 0xb6, prevtrack: 0xb6, stop: 0xb7,
  brightup: 0xb8, 'bright+': 0xb8, brightnessup: 0xb8, brightdown: 0xb9, 'bright-': 0xb9, brightnessdown: 0xb9,
  search: 0xba, browserback: 0xbb, back: 0xbb, browserforward: 0xbc, forward: 0xbc,
  calc: 0xbd, calculator: 0xbd, explorer: 0xbe, files: 0xbe, browser: 0xbf, mediaapp: 0xc0, mediaplayer: 0xc0,
  playpause: 0xc2, 'play/pause': 0xc2, play: 0xc2, graveesc: 0xc3, gesc: 0xc3,
  bt1: 0xcc, bt_host1: 0xcc, host1: 0xcc, bt2: 0xcd, bt_host2: 0xcd, host2: 0xcd, mute: 0xce,
  bt3: 0xcf, bt_host3: 0xcf, host3: 0xcf, bt4: 0xde, bt_host4: 0xde, host4: 0xde,
  mouseup: 0xd0, ms_up: 0xd0, mousedn: 0xd1, mousedown: 0xd1, ms_down: 0xd1, mousel: 0xd2, mouseleft: 0xd2,
  ms_left: 0xd2, mouser: 0xd3, mouseright: 0xd3, ms_right: 0xd3, achome: 0xd4, 'ac home': 0xd4,
  clickl: 0xd5, ms_btn1: 0xd5, clickr: 0xd6, ms_btn2: 0xd6, clickm: 0xd7, ms_btn3: 0xd7,
  scrollup: 0xd8, ms_wh_up: 0xd8, scrolldn: 0xd9, scrolldown: 0xd9, ms_wh_dn: 0xd9,
  panl: 0xda, ms_wh_l: 0xda, panr: 0xdb, ms_wh_r: 0xdb, msslow: 0xdc, ms_slow: 0xdc, msfast: 0xdd, ms_fast: 0xdd,
  volup: 0xe9, 'vol+': 0xe9, volumeup: 0xe9, voldown: 0xea, 'vol-': 0xea, volumedown: 0xea,
  mo1: 0xf0, 'mo(1)': 0xf0, tg1: 0xf1, 'tg(1)': 0xf1, lt1: 0xf2, 'lt(1)': 0xf2, tapdance: 0xf3, td: 0xf3,
  mo2: 0xf4, 'mo(2)': 0xf4, 'mo(2) mouse': 0xf4, tg2: 0xf5, 'tg(2)': 0xf5, 'tg(2) mouse': 0xf5,
  mo3: 0xee, 'mo(3)': 0xee, tg3: 0xef, 'tg(3)': 0xef,
  layerlock: 0xf6, llck: 0xf6, modtap: 0xf7, 'mod-tap': 0xf7, mt: 0xf7, osm: 0xf8, osl1: 0xf9, 'osl(1)': 0xf9,
  repeat: 0xfa, rep: 0xfa, keylock: 0xfb, klock: 0xfb, dmrec: 0xfc, 'dm rec': 0xfc, dmply: 0xfd, 'dm play': 0xfd,
  leader: 0xfe, lead: 0xfe, swaphands: 0xff, swap: 0xff,
  lctrl: 0xe0, ctrl: 0xe0, lshift: 0xe1, shift: 0xe1, lalt: 0xe2, alt: 0xe2, opt: 0xe2, option: 0xe2,
  lwin: 0xe3, win: 0xe3, lcmd: 0xe3, cmd: 0xe3, super: 0xe3, meta: 0xe3,
  rctrl: 0xe4, rshift: 0xe5, ralt: 0xe6, ropt: 0xe6, rwin: 0xe7, rcmd: 0xe7,
}

/** Parse a CLI key name (case-insensitive, accepts `0x..` hex). */
export function nameToCode(raw: string): number | undefined {
  const s = raw.trim()
  if (/^0x[0-9a-f]{1,2}$/i.test(s)) return parseInt(s.slice(2), 16)
  const lower = s.toLowerCase()
  if (lower in ALIASES) return ALIASES[lower]
  if (/^[a-z]$/.test(lower)) return 0x04 + lower.charCodeAt(0) - 97
  if (/^[1-9]$/.test(lower)) return 0x1e + Number(lower) - 1
  if (lower === '0') return 0x27
  let m = /^f(\d{1,2})$/.exec(lower)
  if (m) {
    const n = Number(m[1])
    if (n >= 1 && n <= 12) return 0x3a + n - 1
    if (n >= 13 && n <= 24) return 0x68 + n - 13
  }
  m = /^num([1-9])$/.exec(lower)
  if (m) return 0x59 + Number(m[1]) - 1
  m = /^(m|macro)([0-7])$/.exec(lower)
  if (m) return 0xc4 + Number(m[2])
  return undefined
}

/** Canonical CLI name for a code (`hid_code_to_name`). */
export function codeToName(code: number): string {
  if (code === 0) return 'None'
  return keyDef(code)?.name ?? hex(code)
}

/** Category used for colors, falling back to `key` for unknown codes. */
export function codeCategory(code: number): Category {
  return keyDef(code)?.cat ?? 'key'
}
