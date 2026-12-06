import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useSpindle } from '../store'
import type { TurntableBody } from '../types'
import { deck, type Speed } from '../audio/engine'
import { blobUrl } from '../lib/db'
import { useCover } from '../lib/useCover'
import { TurntableScene } from '../three/TurntableScene'
import { fmt } from './PressStudio'
import { VinylSvg } from './VinylSvg'
import { overGrooves } from '../three/geometry'

const BODIES: { id: TurntableBody; label: string; swatch: string }[] = [
  { id: 'walnut', label: 'Walnut', swatch: '#6b3f22' },
  { id: 'onyx', label: 'Onyx', swatch: '#17171a' },
  { id: 'ivory', label: 'Ivory', swatch: '#e8e0cf' },
  { id: 'teal', label: 'Teal', swatch: '#1f5f5f' },
]

function useDeck(id: string) {
  const eng = deck(id)
  const ver = useRef(0)
  useSyncExternalStore(
    (cb) =>
      eng.subscribe(() => {
        ver.current++
        cb()
      }),
    () => ver.current,
  )
  return eng
}

function useTicker(fps = 12) {
  const [, set] = useState(0)
  useEffect(() => {
    const t = setInterval(() => set((n) => n + 1), 1000 / fps)
    return () => clearInterval(t)
  }, [fps])
}

export function Desks() {
  const { turntables, activeTurntableId, setActiveTurntable, addTurntable } = useSpindle()
  const records = useSpindle((s) => s.records)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [body, setBody] = useState<TurntableBody>('onyx')
  const active = turntables.find((t) => t.id === activeTurntableId) ?? turntables[0]
  useTicker(4)

  return (
    <section className="desks">
      <aside className="deck-list">
        <h3>Turntables</h3>
        {turntables.map((t) => {
          const rec = records.find((r) => r.id === t.recordId)
          const e = deck(t.id)
          return (
            <button key={t.id} className={`deck-card ${t.id === active.id ? 'on' : ''}`} onClick={() => setActiveTurntable(t.id)}>
              <i className="deck-swatch" style={{ background: BODIES.find((b) => b.id === t.body)?.swatch }} />
              <span>
                <b>{t.name}</b>
                <small>{rec ? `${e.playing ? '▶ Playing' : 'Holding'} “${rec.title}”` : 'Empty platter'}</small>
              </span>
            </button>
          )
        })}
        {adding ? (
          <form
            className="add-deck"
            onSubmit={(e) => {
              e.preventDefault()
              addTurntable(name.trim() || `Desk ${turntables.length + 1}`, body)
              setAdding(false)
              setName('')
            }}
          >
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Bedroom, studio…" />
            <div className="chips">
              {BODIES.map((b) => (
                <button type="button" key={b.id} className={body === b.id ? 'on' : ''} onClick={() => setBody(b.id)}>
                  <i style={{ background: b.swatch }} /> {b.label}
                </button>
              ))}
            </div>
            <div className="row tight">
              <button className="btn small primary" type="submit">
                Add turntable
              </button>
              <button className="btn small ghost" type="button" onClick={() => setAdding(false)}>
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button className="btn ghost small wide" onClick={() => setAdding(true)}>
            + Add a turntable
          </button>
        )}
      </aside>
      <DeskView key={active.id} deckId={active.id} />
    </section>
  )
}

function DeskView({ deckId }: { deckId: string }) {
  const t = useSpindle((s) => s.turntables.find((x) => x.id === deckId))!
  const rec = useSpindle((s) => s.records.find((r) => r.id === t.recordId))
  const records = useSpindle((s) => s.records)
  const turntables = useSpindle((s) => s.turntables)
  const { setLid, placeRecord, liftRecord, clean, setView, removeTurntable, toast } = useSpindle()
  const eng = useDeck(deckId)
  const cover = useCover(rec?.coverKey)
  const [brush, setBrush] = useState(false)
  const [armedRemove, setArmedRemove] = useState(false)
  useTicker(10)

  // load the record's audio into this deck
  useEffect(() => {
    if (!rec) {
      if (eng.recordId) eng.load(null)
      return
    }
    if (eng.recordId === rec.id) return
    void blobUrl(rec.audioKey).then((u) => eng.load(rec.id, u))
  }, [rec?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // batch cleaning so the store isn't hammered every frame
  const pending = useRef(0)
  useEffect(() => {
    const t = setInterval(() => {
      if (pending.current > 0 && rec) {
        const before = useSpindle.getState().records.find((r) => r.id === rec.id)?.dust ?? 0
        clean(rec.id, pending.current)
        pending.current = 0
        if (before > 0.02 && before - 0.02 <= 0.02) toast('Spotless. That record shines.')
      }
    }, 120)
    return () => clearInterval(t)
  }, [rec?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!t.lidOpen) setBrush(false)
  }, [t.lidOpen])

  const progress = eng.progress
  const elapsed = progress * (eng.duration || rec?.duration || 0)
  const total = eng.duration || rec?.duration || 0
  const canLift = !!rec && !eng.motorOn && eng.armParked
  const others = records.filter((r) => r.id !== rec?.id)
  const dustPct = Math.round((rec?.dust ?? 0) * 100)

  let hint = ''
  if (!rec) hint = 'Pick a record from your rack to put on the platter.'
  else if (brush) hint = 'Drag the brush across the grooves. Holding it on a spinning record works too.'
  else if (!t.lidOpen && !eng.motorOn) hint = 'Click the dust cover to open it.'
  else if (!eng.motorOn && eng.armParked) hint = 'Press Start, or drag the tonearm onto the record yourself.'
  else if (eng.dragging) hint = overGrooves(eng.armAngle) ? 'Let go to drop the needle here.' : 'Move over the grooves to drop the needle.'

  return (
    <div className="desk">
      <div className="stage">
        <TurntableScene
          deckId={deckId}
          body={t.body}
          record={rec}
          coverUrl={cover}
          lidOpen={t.lidOpen}
          brush={brush}
          onLid={() => setLid(deckId, !t.lidOpen)}
          onClean={(a) => (pending.current += a)}
        />
        {hint && <div className="stage-hint">{hint}</div>}
        <div className="stage-title">
          {t.name}
          {eng.playing && <span className="live">● {eng.speed}x</span>}
        </div>
      </div>

      <div className="console">
        {rec ? (
          <div className="now">
            <div className="now-art" style={cover ? { backgroundImage: `url(${cover})` } : { background: `linear-gradient(135deg, ${rec.color}, ${rec.accent})` }} />
            <div className="now-text">
              <b>{rec.title}</b>
              <span>{rec.artist}</span>
              <div className="groove">
                <div className="groove-bar">
                  <i style={{ width: `${progress * 100}%` }} />
                </div>
                <small>
                  {fmt(elapsed)} / {fmt(total)}
                </small>
              </div>
            </div>
          </div>
        ) : (
          <div className="now empty">
            <VinylSvg color="#222" accent="#444" finish="solid" size={56} />
            <div className="now-text">
              <b>Nothing on the platter</b>
              <span>Choose a record below.</span>
            </div>
          </div>
        )}

        <div className="transport">
          <button
            className={`btn big ${eng.motorOn ? 'stop' : 'primary'}`}
            disabled={!rec}
            onClick={() => (eng.motorOn ? eng.stop() : eng.start())}
          >
            {eng.motorOn ? '■ Stop' : '▶ Start'}
          </button>
          <button className="btn" disabled={!rec || (!eng.needleDown && !overGrooves(eng.armAngle))} onClick={() => eng.cue()}>
            {eng.needleDown ? '⤒ Lift needle' : '⤓ Lower needle'}
          </button>
          <button className="btn" onClick={() => setLid(deckId, !t.lidOpen)}>
            {t.lidOpen ? 'Close lid' : 'Open lid'}
          </button>
        </div>

        <div className="speed">
          <span>Speed</span>
          <div className="seg">
            {([1, 2, 3] as Speed[]).map((s) => (
              <button key={s} className={eng.speed === s ? 'on' : ''} onClick={() => eng.setSpeed(s)}>
                {s}x
              </button>
            ))}
          </div>
          <small>No skipping. Move the tonearm by hand to go somewhere else.</small>
        </div>

        {rec && (
          <div className="dust-box">
            <div className="dust-meter big">
              <i style={{ width: `${dustPct}%` }} />
              <em>{dustPct < 3 ? 'Spotless' : `${dustPct}% dust`}</em>
            </div>
            <button
              className={`btn ${brush ? 'primary' : ''}`}
              onClick={() => {
                if (!t.lidOpen) setLid(deckId, true)
                setBrush(!brush)
              }}
            >
              {brush ? 'Put the brush down' : '🧹 Pick up the brush'}
            </button>
          </div>
        )}

        <div className="swap">
          <div className="swap-head">
            <span>{rec ? 'Swap record' : 'From your rack'}</span>
            {rec && (
              <button
                className="btn small ghost"
                disabled={!canLift}
                title={canLift ? '' : 'Stop the platter and park the arm first'}
                onClick={() => {
                  eng.load(null)
                  liftRecord(deckId)
                }}
              >
                Back to the rack
              </button>
            )}
          </div>
          <div className="swap-list">
            {others.length === 0 && (
              <button className="btn small ghost" onClick={() => setView('press')}>
                Press a record
              </button>
            )}
            {others.map((r) => {
              const elsewhere = turntables.find((x) => x.recordId === r.id)
              return (
                <button
                  key={r.id}
                  className="swap-item"
                  disabled={!!rec && !canLift}
                  title={elsewhere ? `Currently on ${elsewhere.name}` : r.title}
                  onClick={() => {
                    if (elsewhere) deck(elsewhere.id).load(null)
                    eng.load(null)
                    placeRecord(deckId, r.id)
                  }}
                >
                  <VinylSvg color={r.color} accent={r.accent} finish={r.finish} size={40} />
                  <span>
                    <b>{r.title}</b>
                    <small>{elsewhere ? `on ${elsewhere.name}` : r.artist}</small>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
        {turntables.length > 1 && (
          <button
            className="btn small ghost danger"
            disabled={eng.motorOn}
            onClick={() => {
              if (!armedRemove) {
                setArmedRemove(true)
                setTimeout(() => setArmedRemove(false), 3000)
                return
              }
              eng.load(null)
              removeTurntable(deckId)
            }}
          >
            {armedRemove ? 'Sure? Its record goes back to the rack' : 'Remove this turntable'}
          </button>
        )}
      </div>
    </div>
  )
}
