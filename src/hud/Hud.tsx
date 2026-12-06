import { LibraryButton, LibrarySheet } from './LibrarySheet'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useSpindle } from '../store'
import { useRoom, type Mode } from '../room/roomStore'
import { hudLayout } from '../room/Room'
import type { StationId } from '../room/layout'
import { allDecks } from '../audio/engine'
import { useCover } from '../lib/useCover'
import { VinylSvg } from '../components/VinylSvg'
import { PressPanel } from './PressPanel'
import { WallPanel } from './WallPanel'
import { DeckPanel } from './DeckPanel'
import { CleanPanel } from './CleanPanel'
import { bestDeck } from './bestDeck'
import { AccountButton, CloudSheet } from './CloudSheet'
import { Welcome } from './Welcome'
import { Tour } from './Tour'
import { useWelcome } from './welcomeStore'

const STATIONS: { id: StationId; label: string; icon: React.ReactNode }[] = [
  {
    id: 'press',
    label: 'Press',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M5 4h14v3H5zM8 7v5M16 7v5M6 12h12v2H6zM4 18h16v2H4zM7 14l1 4M17 14l-1 4" />
      </svg>
    ),
  },
  {
    id: 'wall',
    label: 'Records',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M3 5h18M3 12h18M3 19h18M5 5v-0M6 3v2M10 3v2M14 3v2M7 10v2M12 10v2M17 10v2M6 17v2M11 17v2" />
      </svg>
    ),
  },
  {
    id: 'deck',
    label: 'Turntables',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden>
        <rect x="3" y="6" width="18" height="12" rx="1.5" />
        <circle cx="10" cy="12" r="4" />
        <circle cx="10" cy="12" r="0.6" />
        <path d="M18 8.5l-2.5 6" />
      </svg>
    ),
  },
  {
    id: 'clean',
    label: 'Clean',
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M4 15h11v3H4zM6 15v-2h7v2M15 16.5l5-6M18 5l.6 1.4L20 7l-1.4.6L18 9l-.6-1.4L16 7l1.4-.6z" />
      </svg>
    ),
  },
]

const TITLES: Record<Exclude<Mode, 'walk'>, string> = {
  press: 'The pressing table',
  wall: 'The wall',
  deck: 'The turntables',
  clean: 'The cleaning table',
}

export function Hud() {
  const mode = useRoom((s) => s.mode)
  const panelOpen = mode !== 'walk'
  return (
    <div className={`hud ${panelOpen ? 'has-panel' : ''}`}>
      <Brand />
      <Carrying />
      <Toasts />
      {panelOpen ? <Panel mode={mode} /> : <Reset />}
      <Prompt />
      <Dock />
      <Help />
      <CloudSheet />
      <LibrarySheet />
      <Tour />
      <Welcome />
    </div>
  )
}

function Reset() {
  useLayoutEffect(() => {
    hudLayout.right = 0
    hudLayout.bottom = 0
  }, [])
  return null
}

function Brand() {
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    const t = setInterval(() => setPlaying([...allDecks().values()].some((d) => d.playing)), 500)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="plaque brand">
      <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden>
        <circle cx="16" cy="16" r="15" fill="#111" stroke="#f2a516" strokeWidth="1.5" />
        <circle cx="16" cy="16" r="10" fill="none" stroke="#333" />
        <circle cx="16" cy="16" r="5" fill="#ef6a52" />
        <circle cx="16" cy="16" r="1.2" fill="#111" />
      </svg>
      <span className="brand-name">
        Spindle
        <small>THE RECORD ROOM</small>
      </span>
      {playing && <em className="onair">on air</em>}
      <LibraryButton />
      <AccountButton />
    </div>
  )
}

function Carrying() {
  const rec = useSpindle((s) => s.records.find((r) => r.id === s.carrying))
  const cover = useCover(rec?.coverKey)
  if (!rec) return null
  return (
    <div className="plaque carrying" aria-live="polite">
      <VinylSvg color={rec.color} accent={rec.accent} finish={rec.finish} labelUrl={cover} labelText={rec.title} size={32} />
      <span className="carrying-text">
        <small>In your hands</small>
        <b>{rec.title}</b>
      </span>
      <button
        className="btn small ghost"
        onClick={() => {
          useSpindle.getState().putBack()
          useSpindle.getState().toast(`“${rec.title}” is back on the wall.`)
        }}
      >
        Put back
      </button>
    </div>
  )
}

/** when the station panel sits along the bottom instead of the right (keep in step with index.css) */
const SHEET_QUERY = '(max-width: 720px), (orientation: portrait) and (max-width: 1100px)'

function Panel({ mode }: { mode: Exclude<Mode, 'walk'> }) {
  const ref = useRef<HTMLElement>(null)
  // tell the camera how much of the screen the panel takes
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const narrow = window.matchMedia ? window.matchMedia(SHEET_QUERY).matches : window.innerWidth <= 720
      // offsetLeft/offsetTop ignore the slide-in animation's transform
      hudLayout.right = narrow ? 0 : window.innerWidth - el.offsetLeft
      hudLayout.bottom = narrow ? window.innerHeight - el.offsetTop : 0
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])
  return (
    <aside ref={ref} className="panel" aria-label={TITLES[mode]}>
      <header className="panel-head">
        <h2>{TITLES[mode]}</h2>
        <button className="btn small ghost" onClick={() => useRoom.getState().leave()} title="Esc">
          Step back
        </button>
      </header>
      <div className="panel-body">
        {mode === 'press' && <PressPanel />}
        {mode === 'wall' && <WallPanel />}
        {mode === 'deck' && <DeckPanel />}
        {mode === 'clean' && <CleanPanel />}
      </div>
    </aside>
  )
}

function Prompt() {
  const mode = useRoom((s) => s.mode)
  const near = useRoom((s) => s.near)
  const hover = useRoom((s) => s.hover)
  const nav = useRoom((s) => s.nav)
  const decks = useSpindle((s) => s.turntables)
  if (hover) return <div className="prompt">{hover}</div>
  if (mode !== 'walk' || !near || nav) return null
  const what =
    near.id === 'press'
      ? 'Use the pressing table'
      : near.id === 'wall'
        ? 'Browse the wall'
        : near.id === 'clean'
          ? 'Use the cleaning table'
          : decks[near.deckIndex]
            ? `Step up to ${decks[near.deckIndex].name}`
            : 'Set up a new turntable'
  return (
    <button className="prompt" onClick={() => useRoom.getState().go(near.id, near.deckIndex)}>
      <kbd>E</kbd>
      {what}
    </button>
  )
}

function Dock() {
  const mode = useRoom((s) => s.mode)
  const nav = useRoom((s) => s.nav)
  return (
    <nav className="dock" aria-label="Walk to">
      {STATIONS.map((s) => (
        <button
          key={s.id}
          className={mode === s.id ? 'on' : ''}
          aria-current={mode === s.id ? 'true' : undefined}
          onClick={() => useRoom.getState().go(s.id, s.id === 'deck' ? bestDeck() : 0)}
        >
          {s.icon}
          <span>{s.label}</span>
        </button>
      ))}
      {nav && <span className="walking">Walking…</span>}
    </nav>
  )
}

function Help() {
  const mode = useRoom((s) => s.mode)
  const busy = useRoom((s) => !!s.near || !!s.hover)
  const touring = useWelcome((s) => s.open || s.tour !== null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setSeen(true), 25000)
    return () => clearTimeout(t)
  }, [])
  if (mode !== 'walk' || seen || busy || touring) return null
  const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
  return (
    <div className="help" onClick={() => setSeen(true)}>
      {touch ? (
        <>Tap the floor to walk there · drag to look around · tap anything to use it</>
      ) : (
        <>
          <kbd>W</kbd>
          <kbd>A</kbd>
          <kbd>S</kbd>
          <kbd>D</kbd> walk · drag to look · click the floor to go there · <kbd>E</kbd> use
        </>
      )}
    </div>
  )
}

function Toasts() {
  const toasts = useSpindle((s) => s.toasts)
  const dismiss = useSpindle((s) => s.dismissToast)
  return (
    <div className="toasts" role="status">
      {toasts.map((t) => (
        <div key={t.id} className="toast" onClick={() => dismiss(t.id)}>
          {t.text}
        </div>
      ))}
    </div>
  )
}
