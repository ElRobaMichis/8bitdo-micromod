/**
 * The panel that slides in when a button is picked: what it does now, and one simple
 * list of things it could do instead.
 */
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CONSTRUCTOR_ARGS, decode, encode, explain, isConstructor, sortChord, toggleModifier, type Action } from '../lib/actions'
import { BUTTON_BY_ID, type ButtonId } from '../lib/buttons'
import { eventToHid, heldModifiers } from '../lib/keyboard-event'
import { isModifier, keyDef, type OsFlavor } from '../lib/keycodes'
import { resolveSlot, type Slot4 } from '../lib/record'
import { isEmptyMacro } from '../lib/macro'
import { selectButton, setLayer, setView, useStore, type Lang } from '../state/store'
import { ButtonMark } from '../ui/ButtonMark'
import { Glyph, type GlyphName } from '../ui/glyphs'
import { useT, type Translator } from '../ui/i18n'
import { chordName, codeName, faceOf } from '../ui/labels'
import { useMedia } from '../ui/theme'
import { visualCategory } from '../ui/visuals'
import s from './ButtonPanel.module.css'
import { applyCode, assignSelected, clearSelected, editSlot } from './edit'
import { LAYER_META } from './model'

type Tab = 'keys' | 'media' | 'mouse' | 'macro' | 'layers' | 'more'

const TABS: { id: Tab; glyph: GlyphName; en: string; es: string }[] = [
  { id: 'keys', glyph: 'keyboard', en: 'Keyboard', es: 'Teclado' },
  { id: 'media', glyph: 'play-pause', en: 'Media', es: 'Multimedia' },
  { id: 'mouse', glyph: 'mouse', en: 'Mouse', es: 'Ratón' },
  { id: 'macro', glyph: 'macro', en: 'Macro', es: 'Macro' },
  { id: 'layers', glyph: 'layers', en: 'Layers', es: 'Capas' },
  { id: 'more', glyph: 'sparkline', en: 'More', es: 'Más' },
]

function tabFor(a: Action): Tab {
  switch (a.kind) {
    case 'macro':
      return 'macro'
    case 'layer':
    case 'layerTap':
      return 'layers'
    case 'power':
    case 'tapDance':
    case 'modTap':
    case 'oneShotMod':
      return 'more'
    case 'keys': {
      const cat = visualCategory(a)
      if (cat === 'media' || cat === 'system') return 'media'
      if (cat === 'mouse') return 'mouse'
      return 'keys'
    }
    default:
      return 'keys'
  }
}

// ---------------------------------------------------------------------------
// Small building blocks
// ---------------------------------------------------------------------------

function Section({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <section className={s.section}>
      <h4 className={s.sectionTitle}>{title}</h4>
      {children}
      {note && <p className={s.note}>{note}</p>}
    </section>
  )
}

/** A choice that sets the button to a single code. */
function Pick({
  code,
  label,
  glyph,
  sub,
  wide,
  active,
  disabled,
  onPick,
}: {
  code?: number
  label: string
  glyph?: GlyphName
  sub?: string
  wide?: boolean
  active?: boolean
  disabled?: boolean
  onPick?: () => void
}) {
  return (
    <button
      className={s.pick}
      data-wide={wide || undefined}
      data-glyph={glyph ? true : undefined}
      data-active={active || undefined}
      disabled={disabled}
      onClick={() => (onPick ? onPick() : code != null && applyCode(code))}
      title={sub}
    >
      {glyph && <Glyph name={glyph} size={18} className={s.pickGlyph} />}
      <span className={s.pickLabel}>{label}</span>
      {sub && wide && <span className={s.pickSub}>{sub}</span>}
    </button>
  )
}

/** Codes currently on the button, without modifiers (to highlight the matching choice). */
function mainCodes(slot: Slot4 | null): number[] {
  if (!slot) return []
  const a = decode(slot)
  if (a.kind === 'keys') return a.codes.filter((c) => !isModifier(c))
  if (a.kind === 'macro' || a.kind === 'layer' || a.kind === 'power') return [slot[0]]
  if (isConstructor(a)) return [slot[0]]
  return []
}

// ---------------------------------------------------------------------------
// Keyboard tab
// ---------------------------------------------------------------------------

const MODS = [0xe0, 0xe1, 0xe2, 0xe3] as const
const MAC_MODS = ['⌃ Control', '⇧ Shift', '⌥ Option', '⌘ Cmd']
const modLabel = (m: number, lang: Lang, os: OsFlavor) => (os === 'mac' ? MAC_MODS[m - 0xe0] : codeName(m, lang, os))

function Recorder({ argMode }: { argMode: boolean }) {
  const t = useT()
  const os = useStore((x) => x.os)
  const [on, setOn] = useState(false)
  const [held, setHeld] = useState<number[]>([])
  const btn = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!on) return
    const all = new Set<number>()
    const down = new Set<number>()
    const finish = (commit: boolean) => {
      setOn(false)
      setHeld([])
      if (!commit || !all.size) return
      const codes = sortChord([...all]).slice(0, 4)
      if (argMode) {
        const main = codes.filter((c) => !isModifier(c))
        applyCode(main.length ? main[main.length - 1] : codes[0])
      } else {
        assignSelected(encode({ kind: 'keys', codes }))
        useStore.setState({ argTarget: null })
      }
    }
    const kd = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const hid = eventToHid(e.code)
      if (e.key === 'Escape' && all.size === 0) return finish(false)
      if (hid === undefined || e.repeat) return
      for (const m of heldModifiers(e, all)) all.add(m)
      all.add(hid)
      down.add(hid)
      setHeld(sortChord([...all]))
    }
    const ku = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const hid = eventToHid(e.code)
      if (hid !== undefined) down.delete(hid)
      if (down.size === 0 && all.size) finish(true)
    }
    const blur = () => finish(false)
    window.addEventListener('keydown', kd, true)
    window.addEventListener('keyup', ku, true)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', kd, true)
      window.removeEventListener('keyup', ku, true)
      window.removeEventListener('blur', blur)
    }
  }, [on, argMode])

  return (
    <button ref={btn} className={s.recorder} data-on={on || undefined} onClick={() => setOn((v) => !v)} onBlur={() => setOn(false)}>
      <Glyph name="keyboard" size={20} />
      <span className={s.recorderText}>
        {on ? (
          held.length ? (
            <strong>{chordName(held, t.lang, os)}</strong>
          ) : (
            <strong>{argMode ? t('Press a key…', 'Pulsa una tecla…') : t('Press a key or a shortcut…', 'Pulsa una tecla o un atajo…')}</strong>
          )
        ) : (
          <strong>{t('Press it on your keyboard', 'Púlsala en tu teclado')}</strong>
        )}
        <span>{on ? t('Esc to cancel', 'Esc para cancelar') : t('Click here, then press the key or shortcut', 'Haz clic aquí y pulsa la tecla o el atajo')}</span>
      </span>
      {on && <span className={s.recDot} />}
    </button>
  )
}

interface Shortcut {
  en: string
  es: string
  win: number[]
  mac: number[]
}
const C = 0xe0, S = 0xe1, A = 0xe2, G = 0xe3
const SHORTCUTS: Shortcut[] = [
  { en: 'Copy', es: 'Copiar', win: [C, 0x06], mac: [G, 0x06] },
  { en: 'Paste', es: 'Pegar', win: [C, 0x19], mac: [G, 0x19] },
  { en: 'Cut', es: 'Cortar', win: [C, 0x1b], mac: [G, 0x1b] },
  { en: 'Undo', es: 'Deshacer', win: [C, 0x1d], mac: [G, 0x1d] },
  { en: 'Redo', es: 'Rehacer', win: [C, 0x1c], mac: [G, S, 0x1d] },
  { en: 'Save', es: 'Guardar', win: [C, 0x16], mac: [G, 0x16] },
  { en: 'Find', es: 'Buscar', win: [C, 0x09], mac: [G, 0x09] },
  { en: 'Select all', es: 'Seleccionar todo', win: [C, 0x04], mac: [G, 0x04] },
  { en: 'New tab', es: 'Nueva pestaña', win: [C, 0x17], mac: [G, 0x17] },
  { en: 'Close tab', es: 'Cerrar pestaña', win: [C, 0x1a], mac: [G, 0x1a] },
  { en: 'Switch window', es: 'Cambiar de ventana', win: [A, 0x2b], mac: [G, 0x2b] },
  { en: 'Screenshot', es: 'Captura de pantalla', win: [G, S, 0x16], mac: [G, S, 0x21] },
  { en: 'Lock computer', es: 'Bloquear el equipo', win: [G, 0x0f], mac: [C, G, 0x14] },
  { en: 'Show desktop', es: 'Ver escritorio', win: [G, 0x07], mac: [0x44] },
]

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i)
const KEY_GROUPS: { en: string; es: string; codes: number[]; wide?: boolean }[] = [
  { en: 'Letters', es: 'Letras', codes: range(0x04, 0x1d) },
  { en: 'Numbers', es: 'Números', codes: [...range(0x1e, 0x26), 0x27] },
  { en: 'Typing', es: 'Escritura', codes: [0x2c, 0x28, 0x2a, 0x2b, 0x29, 0x4c], wide: true },
  { en: 'Arrows and moving around', es: 'Flechas y desplazamiento', codes: [0x52, 0x51, 0x50, 0x4f, 0x4a, 0x4d, 0x4b, 0x4e], wide: true },
  { en: 'Function keys', es: 'Teclas de función', codes: range(0x3a, 0x45) },
  { en: 'Extra function keys (for your own hotkeys)', es: 'Teclas F extra (para tus propios atajos)', codes: range(0x68, 0x73) },
  { en: 'Symbols', es: 'Símbolos', codes: [0x2d, 0x2e, 0x2f, 0x30, 0x31, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x64] },
  { en: 'Other keys', es: 'Otras teclas', codes: [0x39, 0x46, 0x47, 0x48, 0x49, 0x65, 0x53], wide: true },
]

function KeysTab({ slot, argMode, os, lang }: { slot: Slot4 | null; argMode: boolean; os: OsFlavor; lang: Lang }) {
  const t = useT()
  const a = slot ? decode(slot) : ({ kind: 'none' } as Action)
  const cur = mainCodes(slot)
  const canMod = !argMode && (a.kind === 'keys' || a.kind === 'none')
  const exact = (codes: number[]) => a.kind === 'keys' && codes.length === a.codes.length && codes.every((c) => a.codes.includes(c))
  return (
    <>
      <Recorder argMode={argMode} />
      {!argMode && (
        <Section title={t('Hold together with', 'Combinar con')}>
          <div className={s.mods}>
            {MODS.map((m) => (
              <button
                key={m}
                className={s.mod}
                data-active={(a.kind === 'keys' && (a.codes.includes(m) || a.codes.includes(m + 4))) || undefined}
                disabled={!canMod}
                onClick={() => slot && assignSelected(toggleModifier(slot, m))}
              >
                {modLabel(m, lang, os)}
              </button>
            ))}
          </div>
        </Section>
      )}
      {!argMode && (
        <Section title={t('Common shortcuts', 'Atajos frecuentes')}>
          <div className={s.grid2}>
            {SHORTCUTS.map((sc) => {
              const codes = sortChord(os === 'mac' ? sc.mac : sc.win)
              return (
                <Pick
                  key={sc.en}
                  label={lang === 'es' ? sc.es : sc.en}
                  sub={chordName(codes, lang, os)}
                  wide
                  active={exact(codes)}
                  onPick={() => {
                    assignSelected(encode({ kind: 'keys', codes }))
                    useStore.setState({ argTarget: null })
                  }}
                />
              )
            })}
          </div>
        </Section>
      )}
      {KEY_GROUPS.map((g) => (
        <Section key={g.en} title={lang === 'es' ? g.es : g.en}>
          <div className={g.wide ? s.gridWide : s.gridKeys}>
            {g.codes.map((c) => (
              <Pick key={c} code={c} label={codeName(c, lang, os)} active={cur.length === 1 && cur[0] === c} />
            ))}
          </div>
        </Section>
      ))}
    </>
  )
}

// ---------------------------------------------------------------------------
// Media, mouse, macro, layers, more
// ---------------------------------------------------------------------------

function CodeGrid({ codes, slot, lang, os }: { codes: number[]; slot: Slot4 | null; lang: Lang; os: OsFlavor }) {
  const cur = mainCodes(slot)
  return (
    <div className={s.gridTiles}>
      {codes.map((c) => (
        <Pick key={c} code={c} label={codeName(c, lang, os)} glyph={keyDef(c)?.glyph} active={cur.length === 1 && cur[0] === c} />
      ))}
    </div>
  )
}

function MediaTab({ slot, lang, os }: { slot: Slot4 | null; lang: Lang; os: OsFlavor }) {
  const t = useT()
  return (
    <>
      <Section title={t('Sound', 'Sonido')}>
        <CodeGrid codes={[0xea, 0xe9, 0xce]} slot={slot} lang={lang} os={os} />
      </Section>
      <Section title={t('Music and video', 'Música y vídeo')}>
        <CodeGrid codes={[0xb6, 0xb4, 0xc2, 0xb2, 0xb5, 0xb7]} slot={slot} lang={lang} os={os} />
      </Section>
      <Section title={t('Screen', 'Pantalla')}>
        <CodeGrid codes={[0xb9, 0xb8]} slot={slot} lang={lang} os={os} />
      </Section>
      <Section title={t('Open an app', 'Abrir una app')}>
        <CodeGrid codes={[0xbf, 0xbe, 0xbd, 0xb1, 0xc0]} slot={slot} lang={lang} os={os} />
      </Section>
      <Section title={t('Browser', 'Navegador')} note={t('These need MicroMod firmware.', 'Necesitan el firmware MicroMod.')}>
        <CodeGrid codes={[0xbb, 0xbc, 0xba, 0xb3]} slot={slot} lang={lang} os={os} />
      </Section>
    </>
  )
}

function MouseTab({ slot, lang, os }: { slot: Slot4 | null; lang: Lang; os: OsFlavor }) {
  const t = useT()
  return (
    <>
      <Section title={t('Click', 'Clic')}>
        <CodeGrid codes={[0xd5, 0xd7, 0xd6]} slot={slot} lang={lang} os={os} />
      </Section>
      <Section title={t('Move the cursor', 'Mover el cursor')}>
        <CodeGrid codes={[0xd0, 0xd1, 0xd2, 0xd3]} slot={slot} lang={lang} os={os} />
      </Section>
      <Section title={t('Scroll', 'Rueda')}>
        <CodeGrid codes={[0xd8, 0xd9, 0xda, 0xdb]} slot={slot} lang={lang} os={os} />
      </Section>
      <Section
        title={t('Speed (while held)', 'Velocidad (mientras lo mantienes)')}
        note={t(
          'Tip: the whole controller can become a mouse with ★ + L2, no setup needed. The mouse only works over Bluetooth.',
          'Consejo: todo el mando se convierte en ratón con ★ + L2, sin configurar nada. El ratón solo funciona por Bluetooth.',
        )}
      >
        <CodeGrid codes={[0xdc, 0xdd]} slot={slot} lang={lang} os={os} />
      </Section>
    </>
  )
}

function MacroTab({ slot }: { slot: Slot4 | null }) {
  const t = useT()
  const names = useStore((x) => x.macroNames)
  const macros = useStore((x) => x.macros)
  const supports = useStore((x) => x.transport?.supportsMacros !== false)
  const cur = slot?.[0]
  return (
    <>
      <Section title={t('Run one of your macros', 'Ejecutar una de tus macros')}>
        {!supports && <p className={s.warn}>{t('Macros need the MicroMod firmware.', 'Las macros necesitan el firmware MicroMod.')}</p>}
        <div className={s.list}>
          {names.map((n, i) => {
            const empty = isEmptyMacro(macros[i])
            return (
              <button key={i} className={s.row} data-active={cur === 0xc4 + i || undefined} disabled={!supports} onClick={() => applyCode(0xc4 + i)}>
                <span className={s.rowBadge}>{i + 1}</span>
                <span className={s.rowText}>
                  <strong>{n || t(`Macro ${i + 1}`, `Macro ${i + 1}`)}</strong>
                  <span>{empty ? t('Empty — write it in Macros', 'Vacía: escríbela en Macros') : t('Ready', 'Lista')}</span>
                </span>
              </button>
            )
          })}
        </div>
      </Section>
      <button className={s.link} onClick={() => setView('macros')}>
        {t('Write or edit macros', 'Escribir o editar macros')} <Glyph name="chevron-right" size={14} />
      </button>
    </>
  )
}

function OptionRow({ title, desc, glyph, active, disabled, onPick }: { title: string; desc: string; glyph: GlyphName; active?: boolean; disabled?: boolean; onPick: () => void }) {
  return (
    <button className={s.row} data-active={active || undefined} disabled={disabled} onClick={onPick}>
      <Glyph name={glyph} size={20} className={s.rowGlyph} />
      <span className={s.rowText}>
        <strong>{title}</strong>
        <span>{desc}</span>
      </span>
    </button>
  )
}

function LayersTab({ slot, layer }: { slot: Slot4 | null; layer: 0 | 1 }) {
  const t = useT()
  const cur = slot?.[0]
  const baseOnly = layer !== 0
  const o = (code: number, title: string, desc: string, glyph: GlyphName, onlyBase = true) => (
    <OptionRow key={code} title={title} desc={desc} glyph={glyph} active={cur === code} disabled={onlyBase && baseOnly} onPick={() => applyCode(code)} />
  )
  return (
    <>
      {baseOnly && (
        <p className={s.warn}>
          {t('Layer switches only work on the Normal layer.', 'Los cambios de capa solo funcionan en la capa Normal.')}{' '}
          <button className={s.inlineLink} onClick={() => setLayer(0)}>
            {t('Go to Normal', 'Ir a Normal')}
          </button>
        </p>
      )}
      <Section title={t('Fn layer — a second job for every button', 'Capa Fn: una segunda función para cada botón')}>
        <div className={s.list}>
          {o(0xf0, t('Fn while held', 'Fn mientras lo mantienes'), t('Like the Fn key on a laptop.', 'Como la tecla Fn de un portátil.'), 'floor-hold')}
          {o(0xf1, t('Fn on / off', 'Fn encendido / apagado'), t('One press turns it on, another turns it off.', 'Una pulsación la activa y otra la apaga.'), 'floor-toggle')}
          {o(0xf9, t('Fn for the next press only', 'Fn solo para la siguiente pulsación'), t('Then it goes back to Normal by itself.', 'Después vuelve sola a Normal.'), 'floor-oneshot')}
          {o(0xf2, t('Tap for a key, hold for Fn', 'Toca para una tecla, mantén para Fn'), t('Two jobs on one button.', 'Dos funciones en un botón.'), 'floor-tap')}
        </div>
      </Section>
      <Section title={t('Mouse mode', 'Modo ratón')}>
        <div className={s.list}>
          {o(0xf4, t('Mouse while held', 'Ratón mientras lo mantienes'), t('The controller becomes a mouse.', 'El mando se convierte en ratón.'), 'floor-hold')}
          {o(0xf5, t('Mouse on / off', 'Ratón encendido / apagado'), t('Press to start, press again to stop.', 'Pulsa para empezar y otra vez para terminar.'), 'floor-toggle')}
        </div>
      </Section>
      <Section title={t('Stay on a layer', 'Quedarse en una capa')}>
        <div className={s.list}>
          {o(0xf6, t('Lock the current layer', 'Fijar la capa actual'), t('While holding Fn or Mouse, press this to stay there.', 'Mientras mantienes Fn o Ratón, púlsalo para quedarte ahí.'), 'floor-lock', false)}
        </div>
      </Section>
    </>
  )
}

function MoreTab({ slot, layer }: { slot: Slot4 | null; layer: 0 | 1 }) {
  const t = useT()
  const cur = slot?.[0]
  const o = (code: number, title: string, desc: string, glyph: GlyphName, onlyBase = false) => (
    <OptionRow key={code} title={title} desc={desc} glyph={glyph} active={cur === code} disabled={onlyBase && layer !== 0} onPick={() => applyCode(code)} />
  )
  return (
    <>
      <Section title={t('Several jobs on one button', 'Varias funciones en un botón')}>
        <div className={s.list}>
          {o(0xf3, t('Tap, double tap or hold', 'Toque, doble toque o mantener'), t('Up to three different actions.', 'Hasta tres acciones distintas.'), 'tapdance')}
          {o(0xf7, t('Tap for a key, hold for Ctrl / Shift…', 'Toca para una tecla, mantén para Ctrl / Mayús…'), t('Great for shortcuts with other buttons.', 'Ideal para combinar con otros botones.'), 'modtap')}
          {o(0xf8, t('Sticky Ctrl / Shift…', 'Ctrl / Mayús… pegajoso'), t('Your next key comes out with it.', 'La siguiente tecla sale con él.'), 'oneshot')}
        </div>
      </Section>
      <Section
        title={t('Switch Bluetooth device', 'Cambiar de dispositivo Bluetooth')}
        note={t(
          'Each slot has its own Bluetooth address and pairing. Put these on the Fn layer to switch between PC, Kindle, iPad or Mac in a tap.',
          'Cada ranura tiene su propia dirección Bluetooth y emparejamiento. Ponlos en la capa Fn para cambiar entre PC, Kindle, iPad o Mac con un toque.',
        )}
      >
        <div className={s.list}>
          {o(0xcc, t('Bluetooth 1', 'Bluetooth 1'), t('Switch to paired device 1.', 'Cambia al dispositivo 1.'), 'swap')}
          {o(0xcd, t('Bluetooth 2', 'Bluetooth 2'), t('Switch to paired device 2.', 'Cambia al dispositivo 2.'), 'swap')}
          {o(0xcf, t('Bluetooth 3', 'Bluetooth 3'), t('Switch to paired device 3.', 'Cambia al dispositivo 3.'), 'swap')}
          {o(0xde, t('Bluetooth 4', 'Bluetooth 4'), t('Switch to paired device 4.', 'Cambia al dispositivo 4.'), 'swap')}
        </div>
      </Section>
      <Section title={t('Handy tools', 'Herramientas')}>
        <div className={s.list}>
          {o(0xfa, t('Repeat last key', 'Repetir la última tecla'), t('Sends your last key or shortcut again.', 'Vuelve a enviar tu última tecla o atajo.'), 'repeat')}
          {o(0xfb, t('Keep the next button pressed', 'Dejar pulsado el siguiente botón'), t('Good for dragging or holding to run.', 'Útil para arrastrar o correr sin cansarte.'), 'keylock')}
          {o(0xff, t('Swap hands', 'Cambiar de mano'), t('Mirrors the controller left ↔ right.', 'Refleja el mando izquierda ↔ derecha.'), 'swap', true)}
          {o(0xfc, t('Record keystrokes', 'Grabar pulsaciones'), t('Quick recording, lost when it sleeps.', 'Grabación rápida, se borra al dormir.'), 'rec')}
          {o(0xfd, t('Play the recording', 'Reproducir la grabación'), t('Replays what you recorded.', 'Repite lo que grabaste.'), 'play')}
          {o(0xfe, t('Leader key', 'Tecla líder'), t('Press it, then two buttons, for a built-in action.', 'Púlsala y luego dos botones para una acción integrada.'), 'leader')}
          {o(0xc3, t('Esc / `', 'Esc / `'), t('Esc, or ` with Shift.', 'Esc, o ` con Mayús.'), 'grave')}
        </div>
      </Section>
    </>
  )
}

// ---------------------------------------------------------------------------
// "Several jobs" ingredients
// ---------------------------------------------------------------------------

function Ingredients({ slot, os, lang }: { slot: Slot4; os: OsFlavor; lang: Lang }) {
  const t = useT()
  const a = decode(slot)
  const argTarget = useStore((x) => x.argTarget)
  if (!isConstructor(a)) return null
  const specs = CONSTRUCTOR_ARGS[a.kind]
  return (
    <div className={s.ingredients}>
      {specs.map((spec) => {
        const v = slot[spec.index]
        const modArg = spec.accepts !== 'emittable'
        const label = lang === 'es' ? spec.label.es : spec.label.en
        if (modArg) {
          return (
            <div key={spec.index} className={s.ingRow}>
              <span className={s.ingLabel}>{label}</span>
              <span className={s.ingMods}>
                {MODS.map((m) => (
                  <button
                    key={m}
                    className={s.mod}
                    data-active={v === m || undefined}
                    onClick={() => {
                      const next = [...slot] as Slot4
                      next[spec.index] = v === m && spec.accepts === 'modifierOrNone' ? 0 : m
                      assignSelected(next)
                    }}
                  >
                    {modLabel(m, lang, os)}
                  </button>
                ))}
              </span>
            </div>
          )
        }
        const on = argTarget === spec.index
        return (
          <button key={spec.index} className={s.ingRow} data-on={on || undefined} onClick={() => useStore.setState({ argTarget: on ? null : spec.index })}>
            <span className={s.ingLabel}>
              {label}
              {spec.optional && <em>{t('optional', 'opcional')}</em>}
            </span>
            <span className={s.ingValue} data-empty={!v || undefined}>
              {on ? t('Pick below…', 'Elige abajo…') : v ? codeName(v, lang, os) : t('Choose', 'Elegir')}
            </span>
          </button>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Panel
// ---------------------------------------------------------------------------

function describe(t: Translator, a: Action, os: OsFlavor, layer: number, macroName?: string): string {
  switch (a.kind) {
    case 'none':
      return layer === 1 ? t('Does the same as on the Normal layer.', 'Hace lo mismo que en la capa Normal.') : t('Does nothing.', 'No hace nada.')
    case 'tapDance':
      return t('Does something different on a tap, a double tap or a hold.', 'Hace algo distinto con un toque, dos toques o al mantenerlo.')
    case 'modTap':
      return t('A key when tapped, a modifier when held.', 'Una tecla al tocarlo y un modificador al mantenerlo.')
    case 'layerTap':
      return t('A key when tapped, the Fn layer while held.', 'Una tecla al tocarlo y la capa Fn mientras lo mantienes.')
    case 'oneShotMod':
      return t('Your next key comes out with this modifier.', 'Tu siguiente tecla sale con este modificador.')
    case 'keys': {
      const mods = a.codes.filter(isModifier)
      const rest = a.codes.filter((c) => !isModifier(c))
      if (rest.length === 1 && !mods.length && keyDef(rest[0])?.cat === 'key') {
        return t(`Types ${codeName(rest[0], 'en', os)}.`, `Escribe ${codeName(rest[0], 'es', os)}.`)
      }
      if (rest.length && mods.length) {
        return t(`Presses ${chordName(a.codes, 'en', os)} together.`, `Pulsa ${chordName(a.codes, 'es', os)} a la vez.`)
      }
      if (!rest.length) {
        return t(`Holds ${chordName(a.codes, 'en', os)} while pressed.`, `Mantiene ${chordName(a.codes, 'es', os)} mientras lo pulsas.`)
      }
      return explain(a, os, t.lang, { layer, macroName })
    }
    default:
      return explain(a, os, t.lang, { layer, macroName })
  }
}

function Editor({ id, layer }: { id: ButtonId; layer: 0 | 1 }) {
  const t = useT()
  const os = useStore((x) => x.os)
  const record = useStore((x) => x.record)
  const macroNames = useStore((x) => x.macroNames)
  const argTarget = useStore((x) => x.argTarget)
  const slot = editSlot()
  const resolved = resolveSlot(record, layer, BUTTON_BY_ID[id].slot)
  const a = decode(resolved.keys)
  const through = resolved.source === 'fallthrough'
  const [tab, setTab] = useState<Tab>(() => tabFor(decode(slot ?? [0, 0, 0, 0])))
  const face = faceOf(resolved.keys, t.lang, os, macroNames)
  const argMode = argTarget != null

  // Picking an ingredient jumps to the keyboard list.
  useEffect(() => {
    if (argMode) setTab((cur) => (cur === 'keys' || cur === 'media' || cur === 'mouse' ? cur : 'keys'))
  }, [argMode])

  return (
    <div className={s.editor}>
      <div className={s.now}>
        <span className={s.nowLabel}>{through ? t('Now (from Normal)', 'Ahora (viene de Normal)') : t('Now', 'Ahora')}</span>
        <div className={s.nowMain}>
          {face.glyph && <Glyph name={face.glyph as GlyphName} size={26} className={s.nowGlyph} />}
          <span>{a.kind === 'keys' && !face.sub ? chordName(a.codes, t.lang, os) : face.main || t('Nothing', 'Nada')}</span>
        </div>
        <p className={s.nowDesc}>{describe(t, decode(slot ?? [0, 0, 0, 0]), os, layer, macroNames[a.kind === 'macro' ? a.id : -1])}</p>
        {slot && <Ingredients slot={slot} os={os} lang={t.lang} />}
      </div>

      <div className={s.tabs} role="tablist">
        {TABS.map((x) => (
          <button key={x.id} role="tab" aria-selected={tab === x.id} className={s.tab} data-on={tab === x.id || undefined} disabled={argMode && !(x.id === 'keys' || x.id === 'media' || x.id === 'mouse')} onClick={() => setTab(x.id)}>
            {tab === x.id && <motion.span layoutId="tab-bg" className={s.tabBg} transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
            <Glyph name={x.glyph} size={18} />
            <span>{t(x.en, x.es)}</span>
          </button>
        ))}
      </div>

      <div className={`${s.body} scroll`}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }}>
            {tab === 'keys' && <KeysTab slot={slot} argMode={argMode} os={os} lang={t.lang} />}
            {tab === 'media' && <MediaTab slot={slot} lang={t.lang} os={os} />}
            {tab === 'mouse' && <MouseTab slot={slot} lang={t.lang} os={os} />}
            {tab === 'macro' && <MacroTab slot={slot} />}
            {tab === 'layers' && <LayersTab slot={slot} layer={layer} />}
            {tab === 'more' && <MoreTab slot={slot} layer={layer} />}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className={s.foot}>
        {layer === 1 ? (
          <button className="btn" data-tone="ghost" disabled={through} onClick={clearSelected}>
            <Glyph name="undo" size={15} /> {t('Same as Normal', 'Igual que en Normal')}
          </button>
        ) : (
          <>
            <button className="btn" data-tone="ghost" disabled={a.kind === 'none'} onClick={clearSelected}>
              <Glyph name="trash" size={15} /> {t('Clear', 'Quitar')}
            </button>
            <button className="btn" data-tone="ghost" onClick={() => assignSelected([BUTTON_BY_ID[id].factory, 0, 0, 0])}>
              {t('Original', 'Original')}
            </button>
          </>
        )}
      </div>
    </div>
  )
}

function BuiltinInfo({ id, layer }: { id: ButtonId; layer: 2 | 3 }) {
  const t = useT()
  const os = useStore((x) => x.os)
  const record = useStore((x) => x.record)
  const r = resolveSlot(record, layer, BUTTON_BY_ID[id].slot)
  const face = faceOf(r.keys, t.lang, os)
  const builtin = r.source === 'builtin'
  return (
    <div className={s.editor}>
      <div className={s.now}>
        <span className={s.nowLabel}>{t.bi(LAYER_META[layer].name)}</span>
        <div className={s.nowMain}>
          {face.glyph && <Glyph name={face.glyph as GlyphName} size={26} className={s.nowGlyph} />}
          <span>{face.main || t('Nothing', 'Nada')}</span>
        </div>
        <p className={s.nowDesc}>
          {builtin
            ? t('This mode comes built into the firmware, so this button can’t be changed here.', 'Este modo viene integrado en el firmware, así que aquí no se puede cambiar.')
            : t('In this mode the button keeps doing what it does on Normal.', 'En este modo el botón sigue haciendo lo mismo que en Normal.')}
        </p>
      </div>
      <div className={s.builtinActions}>
        <button className="btn" data-tone="brass" onClick={() => setLayer(0)}>
          {t('Edit this button on Normal', 'Editar este botón en Normal')}
        </button>
      </div>
    </div>
  )
}

export function ButtonPanel() {
  const t = useT()
  // Narrower on small screens so the controller keeps room.
  const PANEL_WIDTH = useMedia('(max-width: 1280px)') ? 352 : 400
  const selected = useStore((x) => x.selected)
  const layer = useStore((x) => x.layer)
  const argTarget = useStore((x) => x.argTarget)

  return (
    <AnimatePresence>
      {selected && (
        // The panel grows from the edge, so the controller makes room smoothly instead of jumping.
        <motion.aside
          className={s.panel}
          initial={{ width: 0 }}
          animate={{ width: PANEL_WIDTH }}
          exit={{ width: 0 }}
          transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
          aria-label={t('Button settings', 'Ajustes del botón')}
        >
          <motion.div
            className={s.panelInner}
            style={{ width: PANEL_WIDTH }}
            initial={{ x: 28, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 28, opacity: 0 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
          >
            <header className={s.head}>
              <span className={s.badge}>
                <ButtonMark id={selected} size={12} />
              </span>
              <h3 className={s.title}>{t.bi(BUTTON_BY_ID[selected].name)}</h3>
              <span className={s.layerTag}>{t.bi(LAYER_META[layer].name)}</span>
              <button className={s.close} onClick={() => selectButton(null)} aria-label={t('Close', 'Cerrar')}>
                <Glyph name="close" size={16} />
              </button>
            </header>
            {argTarget != null && (
              <div className={s.argBanner}>
                {t('Pick the key for this step', 'Elige la tecla para este paso')}
                <button onClick={() => useStore.setState({ argTarget: null })}>{t('Done', 'Listo')}</button>
              </div>
            )}
            {layer <= 1 ? <Editor key={`${selected}:${layer}`} id={selected} layer={layer as 0 | 1} /> : <BuiltinInfo id={selected} layer={layer as 2 | 3} />}
          </motion.div>
        </motion.aside>
      )}
    </AnimatePresence>
  )
}
