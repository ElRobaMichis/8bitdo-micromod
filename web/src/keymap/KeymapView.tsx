import { AnimatePresence, motion } from 'motion/react'
import { BUTTON_BY_ID } from '../lib/buttons'
import type { LayerIndex } from '../lib/record'
import { selectButton, setLayer, useStore } from '../state/store'
import { Glyph } from '../ui/glyphs'
import { useT, type Translator } from '../ui/i18n'
import { ButtonPanel } from './ButtonPanel'
import { Controller } from './Controller'
import s from './KeymapView.module.css'
import { LAYER_META, elevators } from './model'

const LAYERS: LayerIndex[] = [0, 1, 2, 3]

/** One plain sentence: what this layer is and how you get there. */
function layerHint(t: Translator, layer: LayerIndex, record: Uint8Array): string {
  const reach = elevators(record)
  const name = (id: keyof typeof BUTTON_BY_ID) => BUTTON_BY_ID[id].legend
  if (layer === 0) return t('What each button does normally.', 'Lo que hace cada botón normalmente.')
  const r = reach.find((x) => x.layer === layer)
  if (r) {
    const b = name(r.id)
    const how = {
      hold: t(`while you hold ${b}`, `mientras mantienes ${b}`),
      toggle: t(`after pressing ${b} (press again to leave)`, `al pulsar ${b} (otra vez para salir)`),
      'tap-hold': t(`while you hold ${b}`, `mientras mantienes ${b}`),
      next: t(`for one press after ${b}`, `durante una pulsación después de ${b}`),
      lock: '',
    }[r.how]
    return t(
      `Custom layer ${layer}, active ${how}. Empty buttons keep their Normal job.`,
      `Capa ${layer} personalizable, activa ${how}. Los botones vacíos mantienen su función de Normal.`,
    )
  }
  if (layer === 2) {
    return t(
      'Custom layer 2 (starts empty). Open it with ★ + L2, or assign a Layer 2 switch on Normal.',
      'Capa 2 personalizable (empieza vacía). Ábrela con ★ + L2 o asigna un cambio a Capa 2 en Normal.',
    )
  }
  if (layer === 3) {
    return t(
      'Custom layer 3 (starts empty). Assign a Layer 3 switch on Normal, or activate Layer 1 + Layer 2 together.',
      'Capa 3 personalizable (empieza vacía). Asigna un cambio a Capa 3 en Normal o activa Capa 1 + Capa 2 a la vez.',
    )
  }
  return t(
    'Custom layer 1 (starts empty). Pick a button on Normal and assign a Layer 1 switch under Layers.',
    'Capa 1 personalizable (empieza vacía). Elige un botón en Normal y asigna un cambio a Capa 1 en Capas.',
  )
}

function LayerBar() {
  const t = useT()
  const layer = useStore((x) => x.layer)
  const record = useStore((x) => x.record)
  return (
    <div className={s.layerBar} onClick={(e) => e.stopPropagation()}>
      <div className={s.segmented} role="tablist" aria-label={t('Layer', 'Capa')}>
        {LAYERS.map((l) => (
          <button key={l} role="tab" aria-selected={layer === l} className={s.seg} data-on={layer === l || undefined} onClick={() => setLayer(l)}>
            {layer === l && <motion.span layoutId="layer-bg" className={s.segBg} transition={{ type: 'spring', stiffness: 480, damping: 38 }} />}
            <span className={s.segLabel}>
              {t.bi(LAYER_META[l].name)}
              {LAYER_META[l].builtin && <Glyph name="shield" size={13} className={s.lock} />}
            </span>
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p key={layer} className={s.layerHint} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.18 }}>
          {layerHint(t, layer, record)}
        </motion.p>
      </AnimatePresence>
    </div>
  )
}

function Hint() {
  const t = useT()
  const selected = useStore((x) => x.selected)
  const listen = useStore((x) => x.listen)
  const live = useStore((x) => x.transport?.kind !== 'demo')
  return (
    <div className={s.hint}>
      <AnimatePresence mode="wait" initial={false}>
        {!selected && (
          <motion.div key="pick" className={s.hintRow} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }}>
            <span className={s.hintText}>{t('Click a button to change what it does', 'Haz clic en un botón para cambiar lo que hace')}</span>
            {live && (
              <button className={s.listen} data-on={listen || undefined} onClick={() => useStore.setState({ listen: !listen, pressed: [] })}>
                <Glyph name="listen" size={15} />
                {listen ? t('Listening — press a button on the controller', 'Escuchando: pulsa un botón del mando') : t('Or press it on the controller', 'O púlsalo en el mando')}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function KeymapView() {
  return (
    <div className={`view ${s.view}`}>
      {/* Clicking anywhere around the controller closes the panel (switching layers keeps it open). */}
      <div className={s.stage} onClick={() => selectButton(null)}>
        <LayerBar />
        <div className={s.controller}>
          <Controller />
        </div>
        <Hint />
      </div>
      <ButtonPanel />
    </div>
  )
}
