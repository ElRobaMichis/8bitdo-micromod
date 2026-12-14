import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Bootloader, FlashError, HidBootLink } from '../flasher/bootloader'
import { loadCatalog, type Catalog } from '../flasher/catalog'
import { demoCatalog, syntheticStock } from '../flasher/demo'
import { inspect, install, type Inspection, type Installed, type Phase, type Step, type Target } from '../flasher/install'
import { browserMemory } from '../flasher/memory'
import { SimulatedBootLink } from '../flasher/simulator'
import type { ButtonId } from '../lib/buttons'
import { closeInstaller, connect, setInstalling } from '../state/store'
import { ButtonMark } from '../ui/ButtonMark'
import { Glyph, type GlyphName } from '../ui/glyphs'
import { useT, type Translator } from '../ui/i18n'
import s from './InstallView.module.css'

type Stage =
  | { name: 'start' }
  | { name: 'reading'; step: Step | null }
  | { name: 'choose'; controller: Inspection }
  | { name: 'installing'; target: Target; step: Step | null }
  | { name: 'done'; target: Target; demo: boolean }
  | { name: 'failed'; error: FlashError; changed: boolean }

/** Where each phase sits on the install's single progress bar, in percent. */
const SPAN: Record<Phase, [number, number]> = {
  read: [0, 100],
  prepare: [0, 2],
  erase: [2, 6],
  write: [6, 66],
  verify: [66, 96],
  finish: [96, 100],
}

const percent = (step: Step | null) => {
  if (!step) return 0
  const [from, to] = SPAN[step.phase]
  return from + (to - from) * (step.total ? step.done / step.total : 0)
}

const toFlashError = (err: unknown) => (err instanceof FlashError ? err : new FlashError('unknown', err instanceof Error ? err.message : String(err)))

const hasHid = typeof navigator !== 'undefined' && 'hid' in navigator

function phaseLabel(t: Translator, phase: Phase): string {
  switch (phase) {
    case 'read':
      return t('Reading your controller…', 'Leyendo tu mando…')
    case 'prepare':
      return t('Getting the firmware ready…', 'Preparando el firmware…')
    case 'erase':
      return t('Erasing the old firmware…', 'Borrando el firmware anterior…')
    case 'write':
      return t('Writing…', 'Escribiendo…')
    case 'verify':
      return t('Checking every byte…', 'Comprobando cada byte…')
    case 'finish':
      return t('Restarting the controller…', 'Reiniciando el mando…')
  }
}

function describeInstalled(t: Translator, installed: Installed): string {
  switch (installed.kind) {
    case 'stock':
      return t('the original firmware 1.05', 'el firmware original 1.05')
    case 'micromod':
      return `MicroMod ${installed.version ?? t('(unknown version)', '(versión desconocida)')}`
    case 'unfinished':
      return t('an install that didn’t finish', 'una instalación que no terminó')
  }
}

function explain(t: Translator, error: FlashError, changed: boolean): { title: string; body: string } {
  if (changed) {
    return {
      title: t('The install didn’t finish', 'La instalación no terminó'),
      body: t(
        'Nothing is broken: the controller stays in update mode. Plug it in again while holding L + R and run the install again.',
        'No pasa nada: el mando sigue en modo actualización. Vuelve a conectarlo manteniendo L + R y repite la instalación.',
      ),
    }
  }
  const unchanged = t('Nothing was changed.', 'No se ha cambiado nada.')
  switch (error.code) {
    case 'unsupported':
      return { title: t('This browser can’t reach the controller', 'Este navegador no puede conectar con el mando'), body: t('Open this page in Chrome or Edge on a computer.', 'Abre esta página en Chrome o Edge en un ordenador.') }
    case 'not-micro':
      return { title: t('That isn’t an 8BitDo Micro', 'Eso no es un 8BitDo Micro'), body: `${t('The installer only works with the 8BitDo Micro.', 'El instalador solo funciona con el 8BitDo Micro.')} ${unchanged}` }
    case 'unknown-firmware':
      return {
        title: t('Your controller needs firmware 1.05 first', 'Tu mando necesita antes el firmware 1.05'),
        body: `${t('MicroMod is built on 8BitDo’s official firmware 1.05. Install 1.05 with 8BitDo’s own updater, then come back.', 'MicroMod se monta sobre el firmware oficial 1.05 de 8BitDo. Instala la 1.05 con el actualizador oficial de 8BitDo y vuelve.')} ${unchanged}`,
      }
    case 'no-releases':
      return { title: t('There is nothing to install yet', 'Todavía no hay nada que instalar'), body: t('No MicroMod version has been published yet.', 'Aún no se ha publicado ninguna versión de MicroMod.') }
    case 'download':
      return { title: t('Couldn’t download MicroMod', 'No se pudo descargar MicroMod'), body: `${t('Check your connection and try again.', 'Comprueba tu conexión y vuelve a intentarlo.')} ${unchanged}` }
    case 'build':
      return { title: t('Couldn’t prepare the firmware', 'No se pudo preparar el firmware'), body: `${unchanged} ${t('Please report it on GitHub so it can be fixed.', 'Avisa en GitHub para que se pueda arreglar.')}` }
    case 'timeout':
    case 'disconnected':
      return {
        title: t('The controller stopped answering', 'El mando dejó de responder'),
        body: `${t('Unplug it, put it back in update mode and try again.', 'Desconéctalo, vuelve a ponerlo en modo actualización y reinténtalo.')} ${unchanged}`,
      }
    default:
      return { title: t('Something went wrong', 'Algo salió mal'), body: `${unchanged} ${t('Try again.', 'Vuelve a intentarlo.')}` }
  }
}

function formatDate(date: string, lang: string): string {
  const [y, m, d] = date.split('-').map(Number)
  if (!y || !m || !d) return date
  return new Date(y, m - 1, d).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' })
}

function Keys({ ids }: { ids: ButtonId[] }) {
  return (
    <span className={s.keys}>
      {ids.map((id, i) => (
        <span key={id} className={s.keysItem}>
          {i > 0 && <span className={s.plus}>+</span>}
          <span className={s.cap}>
            <ButtonMark id={id} size={14} />
          </span>
        </span>
      ))}
    </span>
  )
}

function Badge({ icon, tone }: { icon: GlyphName; tone?: 'ok' | 'warn' }) {
  return (
    <span className={s.badge} data-tone={tone}>
      <Glyph name={icon} size={26} />
    </span>
  )
}

function Bar({ value, label }: { value: number; label: string }) {
  return (
    <div className={s.progress}>
      <div className={s.progressText}>
        <span>{label}</span>
        <span className={s.pct}>{Math.floor(value)}%</span>
      </div>
      <div className={s.track} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(value)} aria-label={label}>
        <div className={s.fill} style={{ transform: `scaleX(${value / 100})` }} />
      </div>
    </div>
  )
}

export function InstallView() {
  const t = useT()
  const [stage, setStage] = useState<Stage>({ name: 'start' })
  const [catalog, setCatalog] = useState<Catalog | 'loading' | 'error'>('loading')
  const [choice, setChoice] = useState<Target | null>(null)
  const session = useRef<{ boot: Bootloader; catalog: Catalog; demo: boolean } | null>(null)
  const cancelled = useRef(false)
  const shown = useRef({ phase: '', pct: -1 })

  useEffect(() => {
    loadCatalog()
      .then(setCatalog)
      .catch(() => setCatalog('error'))
  }, [])

  useEffect(
    () => () => {
      cancelled.current = true
      void session.current?.boot.close()
    },
    [],
  )

  /** Progress arrives every 32 bytes; the screen only needs whole percents. */
  const show = (step: Step, update: (step: Step) => void) => {
    const pct = Math.floor(percent(step))
    if (step.phase === shown.current.phase && pct === shown.current.pct) return
    shown.current = { phase: step.phase, pct }
    update(step)
  }

  const endSession = async () => {
    const current = session.current
    session.current = null
    await current?.boot.close().catch(() => undefined)
  }

  const fail = (err: unknown, changed: boolean) => {
    const error = toFlashError(err)
    setStage(error.code === 'cancelled' && !changed ? { name: 'start' } : { name: 'failed', error, changed })
  }

  const begin = async (demo: boolean) => {
    const releases = demo ? demoCatalog() : catalog
    if (typeof releases === 'string') return
    cancelled.current = false
    shown.current = { phase: '', pct: -1 }
    try {
      const link = demo ? new SimulatedBootLink({ firmware: syntheticStock(), bytesPerSecond: 30_000 }) : await HidBootLink.request()
      session.current = { boot: new Bootloader(link), catalog: releases, demo }
      setStage({ name: 'reading', step: null })
      const onStep = (step: Step) => {
        if (cancelled.current) throw new FlashError('cancelled')
        show(step, (x) => setStage({ name: 'reading', step: x }))
      }
      const controller = await inspect(session.current.boot, releases, onStep, demo ? undefined : browserMemory)
      const newest = controller.releases.find((r) => !r.prerelease) ?? controller.releases[0]
      setChoice(newest ?? 'stock')
      setStage({ name: 'choose', controller })
    } catch (err) {
      await endSession()
      fail(err, false)
    }
  }

  const run = async (controller: Inspection, target: Target) => {
    const current = session.current
    if (!current) return
    let changed = false
    shown.current = { phase: '', pct: -1 }
    setInstalling(true)
    setStage({ name: 'installing', target, step: null })
    try {
      await install(current.boot, controller, target, current.catalog, (step) => {
        if (step.phase === 'erase') changed = true
        show(step, (x) => setStage({ name: 'installing', target, step: x }))
      })
      setStage({ name: 'done', target, demo: current.demo })
    } catch (err) {
      fail(err, changed)
    } finally {
      setInstalling(false)
      await endSession()
    }
  }

  const cancel = async () => {
    cancelled.current = true
    await endSession()
    setStage({ name: 'start' })
  }

  const ready = typeof catalog !== 'string'
  const latest = ready ? (catalog.releases.find((r) => !r.prerelease) ?? catalog.releases[0]) : undefined

  let body: ReactNode
  switch (stage.name) {
    case 'start':
      body = (
        <>
          <Badge icon="usb" />
          <h1 className={s.title}>{t('Install MicroMod on your controller', 'Instala MicroMod en tu mando')}</h1>
          <p className={s.lead}>{t('Right here in the browser, in about a minute. You can go back to the original firmware at any time.', 'Desde el navegador, en un minuto. Puedes volver al firmware original cuando quieras.')}</p>

          <ol className={s.steps}>
            <li>
              <strong>{t('Turn the controller off', 'Apaga el mando')}</strong>
              <span>
                {t('Hold', 'Mantén')} <Keys ids={['Heart']} /> {t('until the light goes out.', 'hasta que se apague la luz.')}
              </span>
            </li>
            <li>
              <strong>
                {t('Hold', 'Mantén pulsados')} <Keys ids={['L', 'R']} />
              </strong>
              <span>{t('Keep holding them for the next step.', 'Sin soltarlos, pasa al siguiente paso.')}</span>
            </li>
            <li>
              <strong>{t('Plug it into the computer', 'Conéctalo al ordenador')}</strong>
              <span>{t('With the USB cable. The light blinks green: it is ready.', 'Con el cable USB. La luz parpadea en verde: ya está listo.')}</span>
            </li>
          </ol>

          <div className={s.actions}>
            <button className="btn" data-tone="brass" data-size="lg" disabled={!hasHid || !ready || !catalog.releases.length} onClick={() => void begin(false)}>
              <Glyph name="usb" size={18} />
              {t('Find my controller', 'Buscar mi mando')}
            </button>
          </div>

          {!hasHid && <p className={s.warn}>{t('To install, open this page in Chrome or Edge on a computer.', 'Para instalar, abre esta página en Chrome o Edge en un ordenador.')}</p>}
          {catalog === 'error' && <p className={s.warn}>{t('Couldn’t load the list of versions. Check your connection.', 'No se pudo cargar la lista de versiones. Comprueba tu conexión.')}</p>}
          {ready && !catalog.releases.length && <p className={s.note}>{t('No MicroMod version has been published yet.', 'Aún no se ha publicado ninguna versión de MicroMod.')}</p>}
          {latest && (
            <p className={s.note}>
              {t('Latest version', 'Última versión')}: MicroMod {latest.version}
              {latest.notesUrl && (
                <>
                  {' · '}
                  <a href={latest.notesUrl} target="_blank" rel="noreferrer">
                    {t('What’s new', 'Novedades')}
                  </a>
                </>
              )}
            </p>
          )}
          <button className={s.textLink} onClick={() => void begin(true)}>
            {t('No controller at hand? Watch a demo', '¿No tienes el mando a mano? Mira una demostración')}
          </button>
        </>
      )
      break

    case 'reading':
      body = (
        <>
          <Badge icon="usb" />
          <h1 className={s.title}>{t('Reading your controller', 'Leyendo tu mando')}</h1>
          <p className={s.lead}>{t('Only reading: nothing changes until you choose what to install.', 'Solo lectura: no cambia nada hasta que elijas qué instalar.')}</p>
          <Bar value={percent(stage.step)} label={phaseLabel(t, 'read')} />
          <div className={s.actions}>
            <button className="btn" data-tone="ghost" onClick={() => void cancel()}>
              {t('Cancel', 'Cancelar')}
            </button>
          </div>
        </>
      )
      break

    case 'choose': {
      const { controller } = stage
      const now = describeInstalled(t, controller.installed)
      const isInstalled = (target: Target) =>
        target === 'stock' ? controller.installed.kind === 'stock' : controller.installed.kind === 'micromod' && controller.installed.version === target.version
      const newest = controller.releases.find((r) => !r.prerelease)
      const options: Target[] = [...controller.releases, 'stock']
      const selected = choice ?? options[0]
      const action =
        selected === 'stock'
          ? isInstalled(selected)
            ? t('Reinstall the original firmware', 'Reinstalar el firmware original')
            : t('Restore the original firmware', 'Restaurar el firmware original')
          : isInstalled(selected)
            ? t(`Reinstall MicroMod ${selected.version}`, `Reinstalar MicroMod ${selected.version}`)
            : t(`Install MicroMod ${selected.version}`, `Instalar MicroMod ${selected.version}`)

      body = (
        <>
          <h1 className={s.title}>{t('Choose what to install', 'Elige qué instalar')}</h1>
          <p className={s.lead}>
            {t('Your controller has', 'Tu mando tiene')} <strong>{now}</strong>.
          </p>
          <div className={s.options} role="radiogroup" aria-label={t('Firmware', 'Firmware')}>
            {options.map((target) => {
              const key = target === 'stock' ? 'stock' : target.version
              const on = selected === target
              return (
                <button key={key} className={s.option} role="radio" aria-checked={on} data-on={on || undefined} onClick={() => setChoice(target)}>
                  <span className={s.radio} />
                  <span className={s.optionText}>
                    <strong>{target === 'stock' ? t('Original 8BitDo firmware', 'Firmware original de 8BitDo') : `MicroMod ${target.version}`}</strong>
                    <span>
                      {target !== 'stock'
                        ? formatDate(target.date, t.lang)
                        : controller.installed.kind === 'micromod'
                          ? t('Version 1.05 · removes MicroMod', 'Versión 1.05 · quita MicroMod')
                          : t('Version 1.05', 'Versión 1.05')}
                    </span>
                  </span>
                  <span className={s.tags}>
                    {isInstalled(target) && <span className={s.tag}>{t('Installed', 'Instalado')}</span>}
                    {target === newest && <span className={s.tag} data-tone="strong">{t('Recommended', 'Recomendada')}</span>}
                    {target !== 'stock' && target.prerelease && <span className={s.tag}>Beta</span>}
                  </span>
                </button>
              )
            })}
          </div>
          {selected !== 'stock' && selected.notesUrl && (
            <p className={s.note}>
              <a href={selected.notesUrl} target="_blank" rel="noreferrer">
                {t(`What’s new in ${selected.version}`, `Novedades de la ${selected.version}`)}
              </a>
            </p>
          )}
          <div className={s.actions}>
            <button className="btn" data-tone="ghost" data-size="lg" onClick={() => void cancel()}>
              {t('Cancel', 'Cancelar')}
            </button>
            <button className="btn" data-tone="brass" data-size="lg" onClick={() => void run(controller, selected)}>
              {action}
            </button>
          </div>
        </>
      )
      break
    }

    case 'installing':
      body = (
        <>
          <Badge icon="usb" />
          <h1 className={s.title}>{stage.target === 'stock' ? t('Restoring the original firmware', 'Restaurando el firmware original') : t(`Installing MicroMod ${stage.target.version}`, `Instalando MicroMod ${stage.target.version}`)}</h1>
          <p className={s.lead}>{t('Don’t unplug the controller or close this page.', 'No desconectes el mando ni cierres esta página.')}</p>
          <Bar value={percent(stage.step)} label={phaseLabel(t, stage.step?.phase ?? 'prepare')} />
        </>
      )
      break

    case 'done': {
      const { demo } = stage
      body = (
        <>
          <Badge icon="check" tone="ok" />
          <h1 className={s.title}>{t('Done', 'Listo')}</h1>
          <p className={s.lead}>
            {stage.target === 'stock'
              ? t('Your controller has the original 8BitDo firmware again.', 'Tu mando vuelve a tener el firmware original de 8BitDo.')
              : t(
                  `MicroMod ${stage.target.version} is installed. Unplug the cable, turn the controller on in keyboard mode (K) and pair it over Bluetooth.`,
                  `MicroMod ${stage.target.version} está instalado. Desconecta el cable, enciende el mando en modo teclado (K) y emparéjalo por Bluetooth.`,
                )}
          </p>
          <div className={s.actions}>
            {stage.target === 'stock' ? (
              <button className="btn" data-tone="brass" data-size="lg" onClick={closeInstaller}>
                {t('Back to the start', 'Volver al inicio')}
              </button>
            ) : (
              <button
                className="btn"
                data-tone="brass"
                data-size="lg"
                onClick={() => {
                  closeInstaller()
                  if (demo) void connect('demo')
                }}
              >
                {t('Set up my controller', 'Configurar mi mando')}
              </button>
            )}
          </div>
          {demo && <p className={s.note}>{t('This was a demo: nothing was installed.', 'Era una demostración: no se ha instalado nada.')}</p>}
        </>
      )
      break
    }

    case 'failed': {
      const { title, body: text } = explain(t, stage.error, stage.changed)
      body = (
        <>
          <Badge icon="warn" tone="warn" />
          <h1 className={s.title}>{title}</h1>
          <p className={s.lead}>{text}</p>
          <div className={s.actions}>
            <button className="btn" data-tone="ghost" data-size="lg" onClick={closeInstaller}>
              {t('Back', 'Volver')}
            </button>
            <button className="btn" data-tone="brass" data-size="lg" onClick={() => setStage({ name: 'start' })}>
              {t('Try again', 'Reintentar')}
            </button>
          </div>
          {stage.error.message !== stage.error.code && <p className={s.detail}>{stage.error.message}</p>}
        </>
      )
      break
    }
  }

  const busy = stage.name === 'installing'
  return (
    <div className={`${s.screen} view`}>
      <div className={s.column}>
        <button className={s.back} onClick={closeInstaller} disabled={busy} style={{ visibility: busy ? 'hidden' : undefined }}>
          <Glyph name="back" size={16} />
          {t('Back', 'Volver')}
        </button>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={stage.name}
            className={s.stage}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            {body}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
