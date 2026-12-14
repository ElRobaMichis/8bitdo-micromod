import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { dismissToast, useStore, type Toast } from '../state/store'
import type { SyncPhase } from '../transport/types'
import { Glyph, type GlyphName } from '../ui/glyphs'
import { useT } from '../ui/i18n'
import s from './Overlays.module.css'

// ---------------------------------------------------------------------------
// Sync overlay — a calm progress card while we read or write the controller
// ---------------------------------------------------------------------------
export function SyncOverlay() {
  const t = useT()
  const status = useStore((x) => x.status)
  const progress = useStore((x) => x.progress)
  const transport = useStore((x) => x.transport)
  const show = status === 'syncing' || (status === 'saving' && !!progress && transport?.kind === 'ble')
  const phase: SyncPhase = progress?.phase ?? 'handshake'
  const frac = progress && progress.total ? progress.done / progress.total : 0
  const steps: SyncPhase[] = ['handshake', 'config', 'macros']
  const overall = status === 'saving' ? frac : (steps.indexOf(phase) + frac) / steps.length
  const label: Record<SyncPhase, string> = {
    handshake: t('Saying hello to your controller…', 'Saludando a tu mando…'),
    config: t('Reading your buttons…', 'Leyendo tus botones…'),
    macros: t('Reading your macros…', 'Leyendo tus macros…'),
    write: t('Sending your changes…', 'Enviando tus cambios…'),
    commit: t('Saving…', 'Guardando…'),
  }
  return (
    <AnimatePresence>
      {show && (
        <motion.div className={s.scrim} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { delay: 0.15 } }}>
          <motion.div className={s.sync} initial={{ y: 16, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: -10, opacity: 0 }}>
            <h2>{label[phase]}</h2>
            <div className={s.bar}>
              <motion.span animate={{ width: `${Math.max(6, Math.round(overall * 100))}%` }} transition={{ duration: 0.3 }} />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** While the browser's device picker is open. */
export function PickerHint() {
  const t = useT()
  const status = useStore((x) => x.status)
  return (
    <AnimatePresence>
      {status === 'connecting' && (
        <motion.div className={s.picker} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}>
          <span className={s.spinner} />
          {t('Choose your Micro in the browser’s dialog…', 'Elige tu Micro en el diálogo del navegador…')}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------
const TOAST_GLYPH: Record<Toast['kind'], GlyphName> = { info: 'info', success: 'check', error: 'warn', live: 'link' }

export function Toasts() {
  const toasts = useStore((x) => x.toasts)
  return (
    <div className={s.toasts} role="status" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((x) => (
          <motion.div
            key={x.id}
            layout
            className={s.toast}
            data-kind={x.kind}
            initial={{ opacity: 0, x: 40, scale: 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, transition: { duration: 0.18 } }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            onClick={() => dismissToast(x.id)}
          >
            <span className={s.toastIcon}>
              <Glyph name={TOAST_GLYPH[x.kind]} size={16} />
            </span>
            <div>
              <b>{x.title}</b>
              {x.body && <p>{x.body}</p>}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Confirm dialog
// ---------------------------------------------------------------------------
export function ConfirmDialog() {
  const t = useT()
  const req = useStore((x) => x.confirm)
  const okRef = useRef<HTMLButtonElement>(null)
  const close = () => useStore.setState({ confirm: null })
  useEffect(() => {
    if (!req) return
    okRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [req])
  return (
    <AnimatePresence>
      {req && (
        <motion.div className={s.scrim} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close}>
          <motion.div
            role="alertdialog"
            aria-modal
            aria-labelledby="confirm-title"
            className={`${s.dialog}`}
            initial={{ y: 18, scale: 0.97 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: 10, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="confirm-title">{req.title}</h2>
            <p>{req.body}</p>
            <div className={s.dialogActions}>
              <button className="btn" data-tone="ghost" onClick={close}>
                {t('Cancel', 'Cancelar')}
              </button>
              <button
                ref={okRef}
                className="btn"
                data-tone={req.tone === 'danger' ? 'danger' : 'brass'}
                onClick={() => {
                  close()
                  req.onConfirm()
                }}
              >
                {req.confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
