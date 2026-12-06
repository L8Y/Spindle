import { useEffect } from 'react'
import { useSpindle } from './store'
import { PressStudio } from './components/PressStudio'
import { Rack } from './components/Rack'
import { Desks } from './components/Desk'
import { allDecks, deck } from './audio/engine'
import { makeDemoCover, makeDemoTrack } from './audio/demo'
import { putBlob, uid } from './lib/db'
import type { View } from './types'

const NAV: { id: View; label: string }[] = [
  { id: 'rack', label: 'The wall' },
  { id: 'press', label: 'Pressing plant' },
  { id: 'desk', label: 'Turntables' },
]

function useDustAndDecks() {
  useEffect(() => {
    const s = useSpindle.getState()
    // time away gathers dust on records left out
    const hours = (Date.now() - s.lastSeen) / 3.6e6
    if (hours > 0.25) s.records.forEach((r) => s.addDust(r.id, Math.min(0.5, hours * 0.025)))
    s.markSeen()

    // first visit: press a demo record so there is something to play
    if (!s.seeded && s.records.length === 0) {
      s.markSeeded()
      void (async () => {
        const id = uid()
        const [audio, cover] = await Promise.all([makeDemoTrack(), makeDemoCover()])
        await putBlob(`audio:${id}`, audio)
        await putBlob(`cover:${id}`, cover)
        useSpindle.getState().addRecord({
          id,
          title: 'First Light',
          artist: 'The Spindle House Band',
          color: '#f59e0b',
          accent: '#7c2d12',
          finish: 'marble',
          audioKey: `audio:${id}`,
          coverKey: `cover:${id}`,
          duration: 16 * 4 * (60 / 84),
          dust: 0.45,
          pressedAt: Date.now(),
          plays: 0,
        })
      })()
    }

    let nextGust = Date.now() + 25000 + Math.random() * 30000
    const timer = setInterval(() => {
      const st = useSpindle.getState()
      for (const t of st.turntables) {
        const e = deck(t.id)
        const rec = st.records.find((r) => r.id === t.recordId)
        e.onFinished = (rid) => {
          const r = useSpindle.getState().records.find((x) => x.id === rid)
          if (r) useSpindle.getState().updateRecord(rid, { plays: r.plays + 1 })
        }
        if (!rec) continue
        e.dust = rec.dust
        let add = 0
        if (t.lidOpen) add += 0.0009
        if (e.playing) add += 0.0005
        if (add) st.addDust(rec.id, add)
      }
      // every so often, a little dust drifts in
      if (Date.now() > nextGust) {
        nextGust = Date.now() + 35000 + Math.random() * 50000
        const exposed = st.turntables.filter((t) => t.lidOpen && t.recordId)
        const pool = exposed.length && Math.random() < 0.7 ? exposed.map((t) => t.recordId!) : st.records.map((r) => r.id)
        const pick = pool[Math.floor(Math.random() * pool.length)]
        const rec = st.records.find((r) => r.id === pick)
        if (rec && rec.dust < 0.95) {
          st.addDust(rec.id, 0.06 + Math.random() * 0.14)
          st.toast(`A little dust settled on “${rec.title}”.`)
        }
      }
      st.markSeen()
    }, 1000)
    return () => clearInterval(timer)
  }, [])
}

export default function App() {
  const { view, setView, toasts, dismissToast } = useSpindle()
  const playing = [...allDecks().values()].some((d) => d.playing)
  useDustAndDecks()

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden>
            <circle cx="16" cy="16" r="15" fill="#111" stroke="#7a4f1d" strokeWidth="1.5" />
            <circle cx="16" cy="16" r="10" fill="none" stroke="#333" />
            <circle cx="16" cy="16" r="5" fill="#e08a2c" />
            <circle cx="16" cy="16" r="1.2" fill="#111" />
          </svg>
          <span>
            Spindle
            <small>HIGH FIDELITY RECORD ROOM</small>
          </span>
          {playing && <em className="onair">on air</em>}
        </div>
        <nav>
          {NAV.map((n) => (
            <button key={n.id} className={view === n.id ? 'on' : ''} onClick={() => setView(n.id)}>
              {n.label}
            </button>
          ))}
        </nav>
      </header>
      <main>
        {view === 'press' && <PressStudio />}
        {view === 'rack' && <Rack />}
        {view === 'desk' && <Desks />}
      </main>
      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className="toast" onClick={() => dismissToast(t.id)}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  )
}
