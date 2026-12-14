import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { lazy, Suspense, useRef, type ReactNode } from 'react'
import { useAppEffects } from './app/useAppEffects'
import s from './App.module.css'
import { Header } from './chrome/Header'
import { Lobby } from './chrome/Lobby'
import { ConfirmDialog, PickerHint, SyncOverlay, Toasts } from './chrome/Overlays'
import { KeymapView } from './keymap/KeymapView'
import { useStore, type View } from './state/store'
import { DeviceView } from './views/DeviceView'
import { LibraryView } from './views/LibraryView'
import { MacrosView } from './views/MacrosView'

/** The installer is only downloaded when someone opens it. */
const InstallView = lazy(() => import('./views/InstallView').then((m) => ({ default: m.InstallView })))

const ORDER: View[] = ['keymap', 'macros', 'library', 'device']

const VIEWS: Record<View, () => ReactNode> = {
  keymap: () => <KeymapView />,
  macros: () => <MacrosView />,
  library: () => <LibraryView />,
  device: () => <DeviceView />,
}

/** Rooms sit side by side: moving between sections slides horizontally. */
function Rooms() {
  const view = useStore((x) => x.view)
  const prev = useRef(view)
  const dir = ORDER.indexOf(view) >= ORDER.indexOf(prev.current) ? 1 : -1
  prev.current = view
  return (
    <AnimatePresence mode="popLayout" initial={false} custom={dir}>
      <motion.div
        key={view}
        className={s.room}
        custom={dir}
        variants={{
          enter: (d: number) => ({ x: 40 * d, opacity: 0 }),
          center: { x: 0, opacity: 1 },
          exit: (d: number) => ({ x: -40 * d, opacity: 0 }),
        }}
        initial="enter"
        animate="center"
        exit="exit"
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
      >
        {VIEWS[view]()}
      </motion.div>
    </AnimatePresence>
  )
}

export function App() {
  useAppEffects()
  const transport = useStore((x) => x.transport)
  const installer = useStore((x) => x.installer)
  return (
    // People who ask their computer for less motion get fades instead of slides.
    <MotionConfig reducedMotion="user">
      <div className={s.app}>
        <Header />
        <main className={s.main}>
          <AnimatePresence mode="wait" initial={false}>
            {installer ? (
              <motion.div key="install" className={s.room} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
                <Suspense fallback={null}>
                  <InstallView />
                </Suspense>
              </motion.div>
            ) : transport ? (
              <motion.div key="rooms" className={s.room} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
                <Rooms />
              </motion.div>
            ) : (
              <motion.div key="lobby" className={s.room} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.99 }} transition={{ duration: 0.3 }}>
                <Lobby />
              </motion.div>
            )}
          </AnimatePresence>
        </main>
        <SyncOverlay />
        <PickerHint />
        <Toasts />
        <ConfirmDialog />
      </div>
    </MotionConfig>
  )
}
