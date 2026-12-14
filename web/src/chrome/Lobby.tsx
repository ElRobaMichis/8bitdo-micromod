import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { Controller } from '../keymap/Controller'
import { connect, openInstaller, useStore } from '../state/store'
import { ViaTransport } from '../transport/via'
import { Glyph } from '../ui/glyphs'
import { useT } from '../ui/i18n'
import s from './Lobby.module.css'

export function Lobby() {
  const t = useT()
  const status = useStore((x) => x.status)
  const [granted, setGranted] = useState<HIDDevice | null>(null)
  const [help, setHelp] = useState(false)
  const hasHid = typeof navigator !== 'undefined' && 'hid' in navigator
  const hasBt = typeof navigator !== 'undefined' && 'bluetooth' in navigator
  const busy = status === 'connecting' || status === 'syncing'

  useEffect(() => {
    if (!hasHid) return
    ViaTransport.granted()
      .then((list) => setGranted(list[0] ?? null))
      .catch(() => undefined)
  }, [hasHid])

  return (
    <div className={`${s.lobby} view`}>
      <motion.div className={s.preview} aria-hidden initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
        <div className={s.float}>
          <Controller bare />
        </div>
      </motion.div>

      <motion.div className={s.copy} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}>
        <h1 className={s.title}>{t('Make your 8BitDo Micro do anything', 'Haz que tu 8BitDo Micro haga lo que quieras')}</h1>
        <p className={s.lead}>{t('Keys, shortcuts, media, mouse and macros — one button at a time.', 'Teclas, atajos, multimedia, ratón y macros, botón a botón.')}</p>

        <div className={s.actions}>
          <button className="btn" data-tone="brass" data-size="lg" disabled={!hasHid || busy} onClick={() => void connect('via', granted ?? undefined)}>
            <Glyph name="link" size={18} />
            {granted ? t(`Reconnect ${granted.productName || 'my controller'}`, `Reconectar ${granted.productName || 'mi mando'}`) : t('Connect my controller', 'Conectar mi mando')}
          </button>
          <button className="btn" data-tone="ghost" data-size="lg" disabled={busy} onClick={() => void connect('demo')}>
            {t('Try it without a controller', 'Probar sin mando')}
          </button>
        </div>

        <p className={s.first}>
          {t('First time?', '¿Primera vez?')}{' '}
          <button className={s.link} onClick={openInstaller}>
            {t('Install MicroMod on your controller', 'Instala MicroMod en tu mando')}
          </button>
        </p>

        {!hasHid && <p className={s.warn}>{t('To connect, open this page in Chrome or Edge on a computer.', 'Para conectar, abre esta página en Chrome o Edge en un ordenador.')}</p>}

        <button className={s.helpToggle} onClick={() => setHelp((h) => !h)} aria-expanded={help}>
          {t('What do I need?', '¿Qué necesito?')}
          <motion.span animate={{ rotate: help ? 180 : 0 }} style={{ display: 'inline-flex' }}>
            <Glyph name="chevron-down" size={15} />
          </motion.span>
        </button>
        <AnimatePresence initial={false}>
          {help && (
            <motion.div className={s.help} initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }}>
              <ol className={s.steps}>
                <li>
                  <strong>{t('Install the MicroMod firmware once', 'Instala el firmware MicroMod una vez')}</strong>
                  <span>
                    {t('From this page, with a USB cable:', 'Desde esta página, con un cable USB:')}{' '}
                    <button className={s.link} onClick={openInstaller}>
                      {t('open the installer', 'abrir el instalador')}
                    </button>
                  </span>
                </li>
                <li>
                  <strong>{t('Pair it over Bluetooth in K mode', 'Emparéjalo por Bluetooth en modo K')}</strong>
                  <span>{t('Like any wireless keyboard.', 'Como cualquier teclado inalámbrico.')}</span>
                </li>
                <li>
                  <strong>{t('Press “Connect my controller”', 'Pulsa «Conectar mi mando»')}</strong>
                  <span>{t('and choose it in the list.', 'y elígelo en la lista.')}</span>
                </li>
              </ol>
              {hasBt && (
                <p className={s.alt}>
                  {t('Still on the original firmware?', '¿Sigues con el firmware original?')}{' '}
                  <button className={s.link} disabled={busy} onClick={() => void connect('ble')}>
                    {t('Connect over Bluetooth (no macros)', 'Conectar por Bluetooth (sin macros)')}
                  </button>
                </p>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  )
}
