import { AnimatePresence, Reorder, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { sortChord } from '../lib/actions'
import { eventToHid, heldModifiers } from '../lib/keyboard-event'
import { codesToModMask, isModifier, modMaskToCodes } from '../lib/keycodes'
import {
  MACRO_MAX_PAYLOAD,
  decodeMacro,
  encodeMacro,
  formatMs,
  isEmptyMacro,
  stepId,
  totalDuration,
  unsupportedChars,
  type MacroStep,
} from '../lib/macro'
import { setMacroName, setView, updateMacro, useStore } from '../state/store'
import { Glyph, type GlyphName } from '../ui/glyphs'
import { useT } from '../ui/i18n'
import { chordName } from '../ui/labels'
import s from './MacrosView.module.css'

function tapCodes(step: Extract<MacroStep, { t: 'tap' }>): number[] {
  return [...modMaskToCodes(step.mods), step.key].filter(Boolean)
}

/** Short summary of a macro for the list. */
function useSummary() {
  const t = useT()
  const os = useStore((x) => x.os)
  return (bytes: Uint8Array): string => {
    if (isEmptyMacro(bytes)) return t('Empty', 'Vacía')
    const { steps } = decodeMacro(bytes)
    const first = steps[0]
    const lead =
      first?.t === 'text'
        ? `“${first.text.slice(0, 22)}${first.text.length > 22 ? '…' : ''}”`
        : first?.t === 'tap'
          ? chordName(tapCodes(first), t.lang, os)
          : first
            ? t('Wait', 'Espera')
            : ''
    return steps.length > 1 ? `${lead} · ${t(`${steps.length} steps`, `${steps.length} pasos`)}` : lead
  }
}

// ---------------------------------------------------------------------------
// One step
// ---------------------------------------------------------------------------

function ShortcutField({ codes, onChange }: { codes: number[]; onChange: (codes: number[]) => void }) {
  const t = useT()
  const os = useStore((x) => x.os)
  const [on, setOn] = useState(codes.length === 0)
  const [held, setHeld] = useState<number[]>([])
  useEffect(() => {
    if (!on) return
    const all = new Set<number>()
    const down = new Set<number>()
    const kd = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape' && !all.size) return setOn(false)
      const hid = eventToHid(e.code)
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
      if (!down.size && all.size) {
        const chord = sortChord([...all])
        const main = chord.filter((c) => !isModifier(c))
        onChange([...chord.filter(isModifier), ...(main.length ? [main[main.length - 1]] : [])])
        setHeld([])
        setOn(false)
      }
    }
    window.addEventListener('keydown', kd, true)
    window.addEventListener('keyup', ku, true)
    return () => {
      window.removeEventListener('keydown', kd, true)
      window.removeEventListener('keyup', ku, true)
    }
  }, [on, onChange])
  return (
    <button className={s.shortcut} data-on={on || undefined} onClick={() => setOn((v) => !v)} onBlur={() => setOn(false)}>
      {on ? (held.length ? chordName(held, t.lang, os) : t('Press the shortcut…', 'Pulsa el atajo…')) : codes.length ? chordName(codes, t.lang, os) : t('Choose a shortcut', 'Elegir atajo')}
    </button>
  )
}

const STEP_META: Record<MacroStep['t'], { glyph: GlyphName; en: string; es: string }> = {
  text: { glyph: 'text', en: 'Type', es: 'Escribir' },
  tap: { glyph: 'keyboard', en: 'Press', es: 'Pulsar' },
  delay: { glyph: 'delay', en: 'Wait', es: 'Esperar' },
}

function StepRow({ step, onChange, onRemove }: { step: MacroStep; onChange: (s: MacroStep) => void; onRemove: () => void }) {
  const t = useT()
  const meta = STEP_META[step.t]
  const bad = step.t === 'text' ? unsupportedChars(step.text) : []
  return (
    <Reorder.Item value={step} className={s.step} data-kind={step.t} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -20 }}>
      <span className={s.grip} title={t('Drag to reorder', 'Arrastra para reordenar')}>
        <Glyph name="drag" size={16} />
      </span>
      <span className={s.stepKind}>
        <Glyph name={meta.glyph} size={16} />
        {t(meta.en, meta.es)}
      </span>
      <div className={s.stepBody}>
        {step.t === 'text' && (
          <>
            <input
              className="input"
              value={step.text}
              autoFocus={!step.text}
              placeholder={t('What should it type?', '¿Qué debe escribir?')}
              onChange={(e) => onChange({ ...step, text: e.target.value })}
            />
            {bad.length > 0 && (
              <span className={s.bad}>
                {t('Can’t type', 'No puede escribir')} {bad.map((c) => `«${c}»`).join(' ')} {t('(US keyboard only)', '(solo teclado de EE. UU.)')}
              </span>
            )}
          </>
        )}
        {step.t === 'tap' && <ShortcutField codes={tapCodes(step)} onChange={(codes) => onChange({ ...step, mods: codesToModMask(codes.filter(isModifier)), key: codes.find((c) => !isModifier(c)) ?? 0 })} />}
        {step.t === 'delay' && (
          <span className={s.delay}>
            <input
              className="input"
              type="number"
              min={0}
              max={65535}
              step={50}
              value={step.ms}
              onChange={(e) => onChange({ ...step, ms: Math.max(0, Math.min(65535, Number(e.target.value) || 0)) })}
            />
            <span>{t('milliseconds', 'milisegundos')}</span>
          </span>
        )}
      </div>
      <button className={s.remove} onClick={onRemove} aria-label={t('Remove step', 'Quitar paso')}>
        <Glyph name="close" size={15} />
      </button>
    </Reorder.Item>
  )
}

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------

function Editor({ id }: { id: number }) {
  const t = useT()
  const bytes = useStore((x) => x.macros[id])
  const name = useStore((x) => x.macroNames[id])
  const [steps, setSteps] = useState<MacroStep[]>(() => decodeMacro(bytes).steps)
  const written = useRef<Uint8Array>(bytes)

  // Undo, redo or a loaded profile replaced the bytes: start again from them.
  useEffect(() => {
    if (bytes !== written.current) {
      written.current = bytes
      setSteps(decodeMacro(bytes).steps)
    }
  }, [bytes])

  const commit = (next: MacroStep[], key?: string) => {
    setSteps(next)
    const enc = encodeMacro(next).bytes
    written.current = enc
    updateMacro(id, enc, key)
    written.current = useStore.getState().macros[id]
  }

  const { used, overflow } = encodeMacro(steps)
  const pct = Math.min(100, (used / MACRO_MAX_PAYLOAD) * 100)
  const add = (kind: MacroStep['t']) => {
    const step: MacroStep = kind === 'text' ? { id: stepId(), t: 'text', text: '' } : kind === 'tap' ? { id: stepId(), t: 'tap', mods: 0, key: 0 } : { id: stepId(), t: 'delay', ms: 200 }
    commit([...steps, step])
  }

  return (
    <div className={s.editor}>
      <input className={s.name} value={name} placeholder={t(`Macro ${id + 1}`, `Macro ${id + 1}`)} onChange={(e) => setMacroName(id, e.target.value)} aria-label={t('Macro name', 'Nombre de la macro')} />
      <p className={s.lead}>{t('Steps run from top to bottom when you press the button.', 'Los pasos se ejecutan de arriba abajo al pulsar el botón.')}</p>

      {steps.length === 0 ? (
        <div className={s.empty}>
          <Glyph name="macro" size={28} />
          <strong>{t('This macro is empty', 'Esta macro está vacía')}</strong>
          <span>{t('Add a first step below: some text to type, a shortcut, or a short wait.', 'Añade un primer paso abajo: un texto, un atajo o una pequeña espera.')}</span>
        </div>
      ) : (
        <Reorder.Group axis="y" values={steps} onReorder={(next) => commit(next)} className={s.steps}>
          <AnimatePresence initial={false}>
            {steps.map((st, i) => (
              <StepRow
                key={st.id}
                step={st}
                onChange={(n) => commit(steps.map((x, j) => (j === i ? n : x)), `${st.id}`)}
                onRemove={() => commit(steps.filter((_, j) => j !== i))}
              />
            ))}
          </AnimatePresence>
        </Reorder.Group>
      )}

      <div className={s.add}>
        <span>{t('Add', 'Añadir')}</span>
        <button className="btn" onClick={() => add('text')}>
          <Glyph name="text" size={16} /> {t('Text', 'Texto')}
        </button>
        <button className="btn" onClick={() => add('tap')}>
          <Glyph name="keyboard" size={16} /> {t('Shortcut', 'Atajo')}
        </button>
        <button className="btn" onClick={() => add('delay')}>
          <Glyph name="delay" size={16} /> {t('Wait', 'Espera')}
        </button>
      </div>

      <div className={s.meter} data-over={overflow || undefined}>
        <div className={s.meterText}>
          <span>{overflow ? t('Too long — remove some text', 'Demasiado larga: quita algo de texto') : t('Space used', 'Espacio usado')}</span>
          <span>
            {Math.round(pct)}% · {t('takes', 'tarda')} {formatMs(totalDuration(steps), t.lang)}
          </span>
        </div>
        <div className={s.meterBar}>
          <motion.span animate={{ width: `${pct}%` }} transition={{ type: 'spring', stiffness: 300, damping: 30 }} />
        </div>
      </div>
    </div>
  )
}

export function MacrosView() {
  const t = useT()
  const macros = useStore((x) => x.macros)
  const names = useStore((x) => x.macroNames)
  const selected = useStore((x) => x.selectedMacro)
  const supports = useStore((x) => x.transport?.supportsMacros !== false)
  const summary = useSummary()

  if (!supports) {
    return (
      <div className={`view ${s.unsupported}`}>
        <Glyph name="macro" size={32} />
        <h2>{t('Macros need the MicroMod firmware', 'Las macros necesitan el firmware MicroMod')}</h2>
        <p>{t('Your controller is on the original firmware, which can only store single keys.', 'Tu mando tiene el firmware original, que solo guarda teclas sueltas.')}</p>
      </div>
    )
  }

  return (
    <div className={`view ${s.view}`}>
      <aside className={s.list}>
        <h2 className={s.title}>{t('Macros', 'Macros')}</h2>
        <p className={s.sub}>{t('A macro types text or presses several shortcuts in a row.', 'Una macro escribe texto o pulsa varios atajos seguidos.')}</p>
        <div className={s.items}>
          {macros.map((m, i) => (
            <button key={i} className={s.item} data-on={selected === i || undefined} onClick={() => useStore.setState({ selectedMacro: i })}>
              {selected === i && <motion.span layoutId="macro-sel" className={s.itemBg} transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
              <span className={s.num}>{i + 1}</span>
              <span className={s.itemText}>
                <strong>{names[i] || t(`Macro ${i + 1}`, `Macro ${i + 1}`)}</strong>
                <span>{summary(m)}</span>
              </span>
            </button>
          ))}
        </div>
        <p className={s.howto}>
          {t('To use one, pick a button in', 'Para usar una, elige un botón en')}{' '}
          <button onClick={() => setView('keymap')}>{t('Buttons', 'Botones')}</button> {t('→ Macro.', '→ Macro.')}
        </p>
      </aside>
      <section className={`${s.main} scroll`}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={selected} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
            <Editor id={selected} />
          </motion.div>
        </AnimatePresence>
      </section>
    </div>
  )
}
