import { useState } from 'react'
import { useSpindle } from '../store'
import type { VinylRecord } from '../types'
import { useCover } from '../lib/useCover'
import { VinylSvg } from './VinylSvg'
import { fmt } from './PressStudio'
import { deleteBlob } from '../lib/db'
import { deck } from '../audio/engine'

export function Rack() {
  const records = useSpindle((s) => s.records)
  const setView = useSpindle((s) => s.setView)
  return (
    <section className="rack">
      <header className="section-head">
        <div>
          <h2>The wall</h2>
          <p>{records.length ? `${records.length} record${records.length > 1 ? 's' : ''} on the shelves` : 'Your shelves are empty.'}</p>
        </div>
        <button className="btn primary" onClick={() => setView('press')}>
          + Press a record
        </button>
      </header>
      <div className="shelves">
        {records.map((r) => (
          <Sleeve key={r.id} rec={r} />
        ))}
        <button className="sleeve add" onClick={() => setView('press')}>
          <span>+</span>
          Press a new record
        </button>
      </div>
    </section>
  )
}

function Sleeve({ rec }: { rec: VinylRecord }) {
  const cover = useCover(rec.coverKey)
  const { turntables, placeRecord, setActiveTurntable, setView, deleteRecord, toast } = useSpindle()
  const on = turntables.find((t) => t.recordId === rec.id)
  const [target, setTarget] = useState(on?.id ?? turntables[0]?.id)

  function take() {
    const t = turntables.find((x) => x.id === target) ?? turntables[0]
    if (!t) return
    if (t.recordId && t.recordId !== rec.id) deck(t.id).hardStop()
    if (on && on.id !== t.id) deck(on.id).load(null)
    placeRecord(t.id, rec.id)
    setActiveTurntable(t.id)
    setView('desk')
  }

  const [armed, setArmed] = useState(false)
  async function remove() {
    if (!armed) {
      setArmed(true)
      setTimeout(() => setArmed(false), 3000)
      return
    }
    if (on) deck(on.id).load(null)
    deleteRecord(rec.id)
    await deleteBlob(rec.audioKey)
    if (rec.coverKey) await deleteBlob(rec.coverKey)
    toast(`“${rec.title}” is gone.`)
  }

  const dustPct = Math.round(rec.dust * 100)
  return (
    <article className={`sleeve ${on ? 'out' : ''}`}>
      <div className="sleeve-art">
        <div className="peek">
          <VinylSvg color={rec.color} accent={rec.accent} finish={rec.finish} labelUrl={cover} labelText={rec.title} size={150} />
        </div>
        <div
          className="jacket"
          style={
            cover
              ? { backgroundImage: `url(${cover})` }
              : { background: `linear-gradient(135deg, ${rec.color}, ${rec.accent})` }
          }
        >
          {!cover && (
            <div className="jacket-type">
              <b>{rec.title}</b>
              <span>{rec.artist}</span>
            </div>
          )}
          {on && <div className="badge">On {on.name}</div>}
          {rec.dust > 0.05 && <div className="dust-film" style={{ opacity: rec.dust * 0.9 }} />}
        </div>
      </div>
      <div className="sleeve-meta">
        <b title={rec.title}>{rec.title}</b>
        <span>
          {rec.artist} · {fmt(rec.duration)}
        </span>
        <div className="dust-meter" title={`${dustPct}% dusty`}>
          <i style={{ width: `${dustPct}%` }} />
          <em>{dustPct < 8 ? 'Clean' : dustPct < 40 ? 'A little dusty' : dustPct < 75 ? 'Dusty' : 'Needs a brush'}</em>
        </div>
        <div className="row tight">
          {turntables.length > 1 && (
            <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Turntable">
              {turntables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <button className="btn small primary" onClick={take}>
            {on && on.id === target ? 'Go to desk' : turntables.length > 1 ? 'Take it' : `Take to ${turntables[0]?.name}`}
          </button>
          <button className={`btn small ghost ${armed ? 'danger' : 'icon'}`} title="Throw away" onClick={() => void remove()}>
            {armed ? 'Sure? Tap again' : '✕'}
          </button>
        </div>
      </div>
    </article>
  )
}

