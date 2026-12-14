import { Fragment, type ReactNode } from 'react'
import type { ButtonId } from '../lib/buttons'
import { factoryRecord, getDisableSleep, getStealthLed } from '../lib/record'
import { askConfirm, disconnect, isDirty, replaceRecord, requestInstaller, revertToSaved, setSetting, useStore, type Shell, type Theme } from '../state/store'
import { ButtonMark } from '../ui/ButtonMark'
import { useT } from '../ui/i18n'
import s from './DeviceView.module.css'

function Row({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <div className={s.row}>
      <div className={s.rowText}>
        <strong>{title}</strong>
        {desc && <span>{desc}</span>}
      </div>
      <div className={s.rowControl}>{children}</div>
    </div>
  )
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button className="switch" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className={s.seg}>
      {options.map((o) => (
        <button key={o.id} data-on={value === o.id || undefined} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

function Combo({ keys, hold }: { keys: ButtonId[]; hold?: boolean }) {
  const t = useT()
  return (
    <span className={s.combo}>
      {keys.map((k, i) => (
        <Fragment key={k}>
          {i > 0 && <span className={s.plus}>+</span>}
          <span className={s.cap}>
            <ButtonMark id={k} size={15} />
          </span>
        </Fragment>
      ))}
      {hold && <span className={s.hold}>{t('hold', 'mantener')}</span>}
    </span>
  )
}

/** The colours the Micro is sold in. */
const SHELLS: { id: Shell; color: string; en: string; es: string }[] = [
  { id: 'blue', color: '#6c94fe', en: 'Blue', es: 'Azul' },
  { id: 'green', color: '#97e779', en: 'Green', es: 'Verde' },
  { id: 'pink', color: '#f6a9c9', en: 'Pink', es: 'Rosa' },
]

export function DeviceView() {
  const t = useT()
  const record = useStore((x) => x.record)
  const os = useStore((x) => x.os)
  const lang = useStore((x) => x.lang)
  const shell = useStore((x) => x.shell)
  const theme = useStore((x) => x.theme)
  const info = useStore((x) => x.info)
  const transport = useStore((x) => x.transport)
  const dirty = useStore(isDirty)

  return (
    <div className={`view scroll ${s.view}`}>
      <div className={s.inner}>
        <h2 className={s.title}>{t('Settings', 'Ajustes')}</h2>

        <section className={s.card}>
          <h3>{t('Controller', 'Mando')}</h3>
          <Row title={t('Never sleep', 'No dormir nunca')} desc={t('It won’t turn itself off. Uses more battery.', 'No se apagará solo. Gasta más batería.')}>
            <Switch on={getDisableSleep(record)} onChange={(v) => setSetting('sleep', v)} label={t('Never sleep', 'No dormir nunca')} />
          </Row>
          <Row title={t('Light off', 'Luz apagada')} desc={t('Keeps the status light dark.', 'Mantiene apagada la luz del mando.')}>
            <Switch on={getStealthLed(record)} onChange={(v) => setSetting('stealth', v)} label={t('Light off', 'Luz apagada')} />
          </Row>
        </section>

        <section className={s.card}>
          <h3>{t('This app', 'Esta app')}</h3>
          <Row title={t('Your computer', 'Tu ordenador')} desc={t('Changes how shortcuts are shown.', 'Cambia cómo se muestran los atajos.')}>
            <Segmented value={os} options={[{ id: 'win', label: 'Windows' }, { id: 'mac', label: 'Mac' }]} onChange={(v) => useStore.setState({ os: v })} />
          </Row>
          <Row title={t('Language', 'Idioma')}>
            <Segmented value={lang} options={[{ id: 'es', label: 'Español' }, { id: 'en', label: 'English' }]} onChange={(v) => useStore.setState({ lang: v })} />
          </Row>
          <Row title={t('Appearance', 'Apariencia')} desc={t('Automatic follows your computer.', 'Automático usa el mismo modo que tu ordenador.')}>
            <Segmented<Theme>
              value={theme}
              options={[
                { id: 'light', label: t('Light', 'Claro') },
                { id: 'dark', label: t('Dark', 'Oscuro') },
                { id: 'system', label: t('Automatic', 'Automático') },
              ]}
              onChange={(v) => useStore.setState({ theme: v })}
            />
          </Row>
          <Row title={t('Controller color', 'Color del mando')}>
            <div className={s.swatches}>
              {SHELLS.map((x) => (
                <button key={x.id} className={s.swatch} data-on={shell === x.id || undefined} style={{ background: x.color }} onClick={() => useStore.setState({ shell: x.id })} aria-label={t(x.en, x.es)} title={t(x.en, x.es)} />
              ))}
            </div>
          </Row>
        </section>

        <section className={s.card}>
          <h3>{t('Built-in combos', 'Combinaciones integradas')}</h3>
          <p className={s.cardSub}>{t('These always work with MicroMod, whatever your buttons do.', 'Funcionan siempre con MicroMod, hagan lo que hagan tus botones.')}</p>
          <Row title={t('Mouse mode on / off', 'Modo ratón encendido / apagado')}>
            <Combo keys={['Star', 'L2']} />
          </Row>
          <Row title={t('Swap hands (mirror left ↔ right)', 'Cambiar de mano (izquierda ↔ derecha)')}>
            <Combo keys={['Star', 'R2']} />
          </Row>
          <Row title={t('Light on / off', 'Luz encendida / apagada')}>
            <Combo keys={['Star', 'Minus']} />
          </Row>
          <Row title={t('Stay on the Fn layer', 'Quedarse en la capa Fn')}>
            <Combo keys={['Star', 'Plus']} hold />
          </Row>
          <Row title={t('Pocket lock (ignores every press)', 'Bloqueo de bolsillo (ignora todo)')} desc={t('Do it again to unlock.', 'Repítelo para desbloquear.')}>
            <Combo keys={['L', 'R', 'Star']} hold />
          </Row>
        </section>

        <section className={s.card}>
          <h3>{t('Start over', 'Empezar de nuevo')}</h3>
          <Row title={t('Discard unsaved changes', 'Descartar cambios sin guardar')} desc={t('Go back to what is saved on the controller.', 'Vuelve a lo que está guardado en el mando.')}>
            <button className="btn" disabled={!dirty} onClick={revertToSaved}>
              {t('Discard', 'Descartar')}
            </button>
          </Row>
          <Row title={t('Factory settings', 'Configuración de fábrica')} desc={t('Every button goes back to its original key.', 'Cada botón vuelve a su tecla original.')}>
            <button
              className="btn"
              data-tone="danger"
              onClick={() =>
                askConfirm({
                  title: t('Back to factory settings?', '¿Volver a la configuración de fábrica?'),
                  body: t('All your buttons will be reset. You can still undo before saving.', 'Se reiniciarán todos tus botones. Puedes deshacerlo antes de guardar.'),
                  confirmLabel: t('Reset', 'Restablecer'),
                  tone: 'danger',
                  onConfirm: () => replaceRecord(factoryRecord()),
                })
              }
            >
              {t('Reset', 'Restablecer')}
            </button>
          </Row>
        </section>

        <section className={s.card}>
          <h3>{t('Firmware', 'Firmware')}</h3>
          <Row title={t('Update MicroMod', 'Actualizar MicroMod')} desc={t('Install another version, or go back to the original firmware.', 'Instala otra versión o vuelve al firmware original.')}>
            <button className="btn" onClick={requestInstaller}>
              {t('Open the installer', 'Abrir el instalador')}
            </button>
          </Row>
        </section>

        <footer className={s.foot}>
          <span>
            {info?.productName} · {info?.firmwareLabel}
            {info?.btSlot ? ` · BT ${info.btSlot}` : ''}
            {info?.batteryPct != null ? ` · ${info.batteryPct}%${info.charging ? ' ⚡' : ''}` : ''} ·{' '}
            {transport?.kind === 'demo' ? t('Demo', 'Demo') : transport?.kind === 'ble' ? 'Bluetooth' : t('Live', 'En vivo')}
          </span>
          <button className="btn" data-tone="ghost" data-size="sm" onClick={() => void disconnect()}>
            {t('Disconnect', 'Desconectar')}
          </button>
        </footer>
      </div>
    </div>
  )
}
