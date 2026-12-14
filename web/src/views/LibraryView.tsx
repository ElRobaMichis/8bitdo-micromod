import { motion } from 'motion/react'
import { useRef } from 'react'
import { PRESETS, presetRecord, type Preset, type PresetTag } from '../lib/presets'
import { exportProfile, importProfile } from '../lib/profile'
import { askConfirm, replaceRecord, toast, useStore } from '../state/store'
import { Glyph, type GlyphName } from '../ui/glyphs'
import { useT } from '../ui/i18n'
import s from './LibraryView.module.css'

const TAG: Record<PresetTag, { glyph: GlyphName; en: string; es: string }> = {
  reading: { glyph: 'library', en: 'Reading', es: 'Lectura' },
  study: { glyph: 'pencil', en: 'Study', es: 'Estudio' },
  creative: { glyph: 'pencil', en: 'Drawing & photo', es: 'Dibujo y foto' },
  media: { glyph: 'music', en: 'Media', es: 'Multimedia' },
  stream: { glyph: 'rec', en: 'Streaming', es: 'Streaming' },
  fitness: { glyph: 'bolt', en: 'Fitness', es: 'Deporte' },
  power: { glyph: 'sparkline', en: 'Power user', es: 'Avanzado' },
  mouse: { glyph: 'mouse', en: 'Mouse', es: 'Ratón' },
  home: { glyph: 'house', en: 'Smart home', es: 'Domótica' },
  factory: { glyph: 'undo', en: 'Factory', es: 'De fábrica' },
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function LibraryView() {
  const t = useT()
  const transport = useStore((x) => x.transport)
  const fileRef = useRef<HTMLInputElement>(null)
  const ble = transport?.kind === 'ble'

  const use = (p: Preset) =>
    askConfirm({
      title: t(`Use “${p.name}”?`, `¿Usar «${p.name}»?`),
      body: t('Every button will be replaced by this profile. You can undo it with Ctrl+Z.', 'Todos los botones se cambiarán por este perfil. Puedes deshacerlo con Ctrl+Z.'),
      confirmLabel: t('Use profile', 'Usar perfil'),
      onConfirm: () => {
        replaceRecord(presetRecord(p))
        toast({ kind: 'success', title: t(`“${p.name}” is ready`, `«${p.name}» listo`), body: t('Remember to save it to the controller.', 'Recuerda guardarlo en el mando.') })
      },
    })

  const exportFile = () => {
    const st = useStore.getState()
    const json = exportProfile('My Micro', st.record, st.transport?.supportsMacros ? st.macros : undefined, st.macroNames)
    download('micromod-profile.json', JSON.stringify(json, null, 2))
  }

  const importFile = async (file: File) => {
    try {
      const res = importProfile(JSON.parse(await file.text()))
      askConfirm({
        title: t(`Open “${res.name}”?`, `¿Abrir «${res.name}»?`),
        body: t('Every button will be replaced by this file. You can undo it with Ctrl+Z.', 'Todos los botones se cambiarán por los de este archivo. Puedes deshacerlo con Ctrl+Z.'),
        confirmLabel: t('Open', 'Abrir'),
        onConfirm: () => {
          replaceRecord(res.record, res.macros, res.macroNames)
          if (res.errors.length) toast({ kind: 'info', title: t('Opened with warnings', 'Abierto con avisos'), body: res.errors.slice(0, 3).join(' · ') }, 6000)
        },
      })
    } catch (err) {
      toast({ kind: 'error', title: t('That file can’t be opened', 'No se puede abrir ese archivo'), body: err instanceof Error ? err.message : String(err) }, 6000)
    }
  }

  return (
    <div className={`view scroll ${s.view}`}>
      <div className={s.inner}>
        <header className={s.head}>
          <div>
            <h2 className={s.title}>{t('Profiles', 'Perfiles')}</h2>
            <p className={s.sub}>{t('Start from a ready-made setup, or keep yours in a file.', 'Empieza con una configuración lista o guarda la tuya en un archivo.')}</p>
          </div>
          <div className={s.fileActions}>
            <button className="btn" onClick={() => fileRef.current?.click()}>
              <Glyph name="upload" size={16} /> {t('Open file', 'Abrir archivo')}
            </button>
            <button className="btn" onClick={exportFile}>
              <Glyph name="download" size={16} /> {t('Save to a file', 'Guardar en archivo')}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void importFile(f)
                e.target.value = ''
              }}
            />
          </div>
        </header>

        <div className={s.grid}>
          {PRESETS.map((p, i) => {
            const tag = TAG[p.tag]
            const blocked = ble && p.micromod
            return (
              <motion.article
                key={p.id}
                className={s.card}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.025, duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              >
                <span className={s.tag}>
                  <Glyph name={tag.glyph} size={14} /> {t(tag.en, tag.es)}
                </span>
                <h3>{p.name}</h3>
                <p>{t.bi(p.blurb)}</p>
                <button className="btn" data-size="sm" disabled={blocked} onClick={() => use(p)} title={blocked ? t('Needs the MicroMod firmware', 'Necesita el firmware MicroMod') : undefined}>
                  {blocked ? t('Needs MicroMod', 'Necesita MicroMod') : t('Use this', 'Usar este')}
                </button>
              </motion.article>
            )
          })}
        </div>
      </div>
    </div>
  )
}
