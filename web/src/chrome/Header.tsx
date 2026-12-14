import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { connect, dirtyCount, disconnect, redo, reloadFromDevice, save, setView, undo, useStore, type View } from '../state/store'
import { Glyph } from '../ui/glyphs'
import { useT } from '../ui/i18n'
import { useResolvedTheme } from '../ui/theme'
import s from './Header.module.css'

const NAV: { id: View; en: string; es: string }[] = [
  { id: 'keymap', en: 'Buttons', es: 'Botones' },
  { id: 'macros', en: 'Macros', es: 'Macros' },
  { id: 'library', en: 'Profiles', es: 'Perfiles' },
  { id: 'device', en: 'Settings', es: 'Ajustes' },
]

export function Logo() {
  return (
    <span className={s.logo}>
      <svg viewBox="0 0 32 20" width="30" height="19" aria-hidden>
        <rect x="1" y="1" width="30" height="18" rx="5.5" fill="currentColor" />
        <path d="M8.5 6.5v7M5 10h7" strokeWidth="2" strokeLinecap="round" style={{ stroke: 'var(--on-ink)' }} />
        <circle cx="21" cy="8.2" r="1.6" style={{ fill: 'var(--on-ink)' }} />
        <circle cx="24.8" cy="11.8" r="1.6" style={{ fill: 'var(--on-ink)' }} />
      </svg>
      <span className={s.word}>MicroMod</span>
    </span>
  )
}

/** Light ↔ dark in one click. Settings also offers “automatic”. */
function ThemeButton() {
  const t = useT()
  const resolved = useResolvedTheme()
  const dark = resolved === 'dark'
  const label = dark ? t('Light mode', 'Modo claro') : t('Dark mode', 'Modo oscuro')
  return (
    <button className={s.iconBtn} onClick={() => useStore.setState({ theme: dark ? 'light' : 'dark' })} title={label} aria-label={label}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={resolved}
          className={s.iconSwap}
          initial={{ rotate: -60, opacity: 0, scale: 0.7 }}
          animate={{ rotate: 0, opacity: 1, scale: 1 }}
          exit={{ rotate: 60, opacity: 0, scale: 0.7 }}
          transition={{ duration: 0.18 }}
        >
          <Glyph name={dark ? 'sun' : 'moon'} size={17} />
        </motion.span>
      </AnimatePresence>
    </button>
  )
}

function Connection() {
  const t = useT()
  const info = useStore((st) => st.info)
  const status = useStore((st) => st.status)
  const transport = useStore((st) => st.transport)
  const lastAckAt = useStore((st) => st.lastAckAt)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [open])
  if (!info || !transport) return null
  const lost = status === 'lost'
  const baseLabel = lost ? t('Disconnected', 'Desconectado') : transport.kind === 'demo' ? t('Demo', 'Demo') : t('Connected', 'Conectado')
  const metaParts: string[] = []
  if (!lost && info.btSlot) metaParts.push(`BT ${info.btSlot}`)
  if (!lost && info.batteryPct != null) metaParts.push(`${info.batteryPct}%${info.charging ? ' ⚡' : ''}`)
  const label = metaParts.length ? `${baseLabel} · ${metaParts.join(' · ')}` : baseLabel
  return (
    <div className={s.connWrap} ref={ref}>
      <button className={s.conn} data-lost={lost || undefined} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className={s.dot}>
          <motion.span key={lastAckAt} className={s.ping} initial={{ scale: 0.6, opacity: 0.8 }} animate={{ scale: 2.6, opacity: 0 }} transition={{ duration: 0.7 }} />
        </span>
        {label}
        <Glyph name="chevron-down" size={14} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className={s.menu} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}>
            <div className={s.menuHead}>
              <strong>{info.productName}</strong>
              <span>
                {transport.kind === 'demo'
                  ? t('A virtual controller in your browser', 'Un mando virtual en tu navegador')
                  : transport.kind === 'ble'
                    ? t('Original firmware over Bluetooth', 'Firmware original por Bluetooth')
                    : t('MicroMod firmware', 'Firmware MicroMod')}{' '}
                · {info.firmwareLabel}
                {metaParts.length ? ` · ${metaParts.join(' · ')}` : ''}
              </span>
            </div>
            {lost ? (
              <button className={s.menuItem} onClick={() => (setOpen(false), void connect(transport.kind))}>
                <Glyph name="link" size={16} /> {t('Reconnect', 'Reconectar')}
              </button>
            ) : (
              <button className={s.menuItem} onClick={() => (setOpen(false), void reloadFromDevice())}>
                <Glyph name="download" size={16} /> {t('Read again from the controller', 'Volver a leer del mando')}
              </button>
            )}
            <button className={s.menuItem} onClick={() => (setOpen(false), void disconnect())}>
              <Glyph name="unlink" size={16} /> {t('Disconnect', 'Desconectar')}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function SaveButton() {
  const t = useT()
  const count = useStore(dirtyCount)
  const status = useStore((st) => st.status)
  const transport = useStore((st) => st.transport)
  if (!transport) return null
  const saving = status === 'saving'
  const dirty = count > 0
  const title = transport.live
    ? t('Your changes already work. Save so they are not lost when the controller turns off. (Ctrl+S)', 'Tus cambios ya funcionan. Guarda para no perderlos al apagar el mando. (Ctrl+S)')
    : t('Sends your changes to the controller. (Ctrl+S)', 'Envía tus cambios al mando. (Ctrl+S)')
  return (
    <button className={s.save} data-dirty={dirty || undefined} disabled={!dirty || saving || status === 'lost'} onClick={() => void save()} title={title}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={saving ? 'saving' : dirty ? 'dirty' : 'clean'}
          className={s.saveInner}
          initial={{ y: 10, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -10, opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          {saving ? (
            <>
              <span className={s.spinner} /> {t('Saving…', 'Guardando…')}
            </>
          ) : dirty ? (
            <>
              {t('Save to controller', 'Guardar en el mando')}
              <motion.span key={count} className={s.count} initial={{ scale: 1.4 }} animate={{ scale: 1 }}>
                {count}
              </motion.span>
            </>
          ) : (
            <>
              <Glyph name="check" size={16} /> {t('All saved', 'Todo guardado')}
            </>
          )}
        </motion.span>
      </AnimatePresence>
    </button>
  )
}

export function Header() {
  const t = useT()
  const view = useStore((st) => st.view)
  const transport = useStore((st) => st.transport)
  const canUndo = useStore((st) => st.past.length > 0)
  const canRedo = useStore((st) => st.future.length > 0)
  const lang = useStore((st) => st.lang)

  return (
    <header className={s.header}>
      <div className={s.left}>
        <Logo />
      </div>
      {transport ? (
        <nav className={s.nav} aria-label={t('Sections', 'Secciones')}>
          {NAV.map((n) => (
            <button key={n.id} className={s.navItem} data-active={view === n.id || undefined} onClick={() => setView(n.id)}>
              {view === n.id && <motion.span layoutId="nav-bg" className={s.navBg} transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
              <span className={s.navLabel}>{t(n.en, n.es)}</span>
            </button>
          ))}
        </nav>
      ) : (
        <span />
      )}
      <div className={s.right}>
        <ThemeButton />
        {transport ? (
          <>
            <div className={s.history}>
              <button className={s.iconBtn} onClick={undo} disabled={!canUndo} title={t('Undo (Ctrl+Z)', 'Deshacer (Ctrl+Z)')} aria-label={t('Undo', 'Deshacer')}>
                <Glyph name="undo" size={17} />
              </button>
              <button className={s.iconBtn} onClick={redo} disabled={!canRedo} title={t('Redo', 'Rehacer')} aria-label={t('Redo', 'Rehacer')}>
                <Glyph name="redo" size={17} />
              </button>
            </div>
            <Connection />
            <SaveButton />
          </>
        ) : (
          <button className={s.lang} onClick={() => useStore.setState({ lang: lang === 'es' ? 'en' : 'es' })}>
            {lang === 'es' ? 'English' : 'Español'}
          </button>
        )}
      </div>
    </header>
  )
}
