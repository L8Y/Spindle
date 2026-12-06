import { useState } from 'react'
import { useSpindle } from '../store'
import type { VinylRecord } from '../types'
import { useCover } from '../lib/useCover'
import { VinylSvg } from './VinylSvg'
import { fmt } from './PressStudio'
import { deleteBlob } from '../lib/db'
import { deck } from '../audio/engine'
import { BODY_SWATCH } from './Desk'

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

function TurntablePicker({ rec, onClose }: { rec: VinylRecord; onClose: () => void }) {
  const { turntables, records, holdRecord, setActiveTurntable, setView } = useSpindle()
  function choose(id: string) {
    const on = turntables.find((t) => t.recordId === rec.id)
    if (on) deck(on.id).load(null)
    holdRecord(id, rec.id)
    setActiveTurntable(id)
    setView('desk')
  }
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Choose a turntable">
        <header>
          <VinylSvg color={rec.color} accent={rec.accent} finish={rec.finish} size={64} />
          <div>
            <small>Taking out</small>
            <h3>{rec.title}</h3>
          </div>
        </header>
        <p className="hint">Which turntable should it go to? It will wait on that desk for you to set it on the platter.</p>
        <div className="picker">
          {turntables.map((t) => {
            const on = records.find((r) => r.id === t.recordId)
            const e = deck(t.id)
            return (
              <button key={t.id} className="picker-deck" onClick={() => choose(t.id)}>
                <span className="mini-deck" style={{ background: BODY_SWATCH(t.body) }}>
                  <i className={e.platter > 0.05 ? 'spin' : ''} style={on ? { background: on.color } : undefined} />
                  <b />
                </span>
                <span className="picker-text">
                  <strong>{t.name}</strong>
                  <small>{on ? `${e.playing ? 'Playing' : 'Holding'} “${on.title}”` : 'Free'}</small>
                </span>
              </button>
            )
          })}
        </div>
        <button className="btn ghost small" onClick={onClose}>
          Leave it on the shelf
        </button>
      </div>
    </div>
  )
}

function Sleeve({ rec }: { rec: VinylRecord }) {
  const cover = useCover(rec.coverKey)
  const { turntables, setActiveTurntable, setView, deleteRecord, toast } = useSpindle()
  const on = turntables.find((t) => t.recordId === rec.id || t.heldRecordId === rec.id)
  const [picking, setPicking] = useState(false)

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
      {picking && <TurntablePicker rec={rec} onClose={() => setPicking(false)} />}
      <div className="sleeve-art" onClick={() => !on && setPicking(true)}>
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
          {on ? (
            <button
              className="btn small primary"
              onClick={() => {
                setActiveTurntable(on.id)
                setView('desk')
              }}
            >
              Go to {on.name}
            </button>
          ) : (
            <button className="btn small primary" onClick={() => setPicking(true)}>
              Choose vinyl
            </button>
          )}
          <button className={`btn small ghost ${armed ? 'danger' : 'icon'}`} title="Throw away" onClick={() => void remove()}>
            {armed ? 'Sure? Tap again' : '✕'}
          </button>
        </div>
      </div>
    </article>
  )
}

