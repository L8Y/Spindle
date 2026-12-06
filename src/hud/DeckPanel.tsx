import { useEffect, useState } from 'react'
import { MAX_TURNTABLES, useSpindle } from '../store'
import { useRoom } from '../room/roomStore'
import { BODY } from '../room/Deck3D'
import { deck } from '../audio/engine'
import { overGrooves } from '../three/geometry'
import { VuMeter } from '../components/VuMeter'
import { fmt } from '../room/presets'
import type { TurntableBody } from '../types'
import { DustMeter } from './DustMeter'

function useTicker(fps = 10) {
  const [, set] = useState(0)
  useEffect(() => {
    const t = setInterval(() => set((n) => n + 1), 1000 / fps)
    return () => clearInterval(t)
  }, [fps])
}

export function DeckPanel() {
  const i = useRoom((s) => s.deckIndex)
  const turntables = useSpindle((s) => s.turntables)
  const t = turntables[i]
  if (!t) return <AddDeck index={i} />
  return <DeckControls key={t.id} index={i} />
}

/** step along the console to the next turntable */
export function DeckSwitcher({ index, count }: { index: number; count: number }) {
  const go = (n: number) => useRoom.getState().go('deck', n)
  const max = Math.min(MAX_TURNTABLES, count + 1)
  if (max <= 1) return null
  return (
    <div className="switcher" role="group" aria-label="Turntables">
      <button className="btn small icon" aria-label="Previous turntable" disabled={index <= 0} onClick={() => go(index - 1)}>
        ‹
      </button>
      <span>
        {index + 1} of {count}
        {index >= count ? ' + new' : ''}
      </span>
      <button className="btn small icon" aria-label="Next turntable" disabled={index >= max - 1} onClick={() => go(index + 1)}>
        ›
      </button>
    </div>
  )
}

function DeckControls({ index }: { index: number }) {
  const t = useSpindle((s) => s.turntables[index])
  const count = useSpindle((s) => s.turntables.length)
  const rec = useSpindle((s) => s.records.find((r) => r.id === t?.recordId))
  const carried = useSpindle((s) => s.records.find((r) => r.id === s.carrying))
  const [armed, setArmed] = useState(false)
  useTicker(8)
  if (!t) return null
  const eng = deck(t.id)

  const total = eng.duration || rec?.duration || 0
  const elapsed = eng.progress * total

  let hint = ''
  if (!rec && !carried) hint = 'Bring a record from the wall first. Tap one and it comes to your hands.'
  else if (!rec && !t.lidOpen) hint = 'Open the lid: tap the clear cover, or the button below.'
  else if (!rec && carried) hint = 'Lift the record out of its sleeve on the left and drag it onto the platter.'
  else if (eng.dragging) hint = overGrooves(eng.armAngle) ? 'Let go to drop the needle here.' : 'Move over the grooves to drop the needle.'
  else if (!eng.motorOn) hint = 'Press START on the front of the deck. The arm drops in by itself, or carry it there by hand.'
  else if (eng.playing) hint = 'Speed it up with 2× or 3× on the deck. To move through the song, lift the arm and set it down by hand.'

  function liftOff() {
    if (!rec) return
    eng.hardStop()
    useSpindle.getState().takeFromPlatter(t.id)
  }

  return (
    <div className="stack">
      <div className="deck-head">
        <i className="dot" style={{ background: BODY[t.body].color }} />
        <span className="deck-name">
          <b>{t.name}</b>
          <small>{BODY[t.body].label} deck</small>
        </span>
        <DeckSwitcher index={index} count={count} />
      </div>

      <div className="now">
        <VuMeter eng={eng} label={eng.motorOn ? `VU · ${eng.speed}×` : 'VU'} />
        <div className="now-text">
          <small>{rec ? (eng.playing ? 'Playing' : 'On the platter') : 'Empty platter'}</small>
          <b>{rec ? rec.title : carried ? `“${carried.title}” in your hands` : 'Nothing yet'}</b>
          {rec && (
            <span className="time">
              {fmt(elapsed)} / {fmt(total)}
              {eng.speed > 1 && <em>{eng.speed}×</em>}
            </span>
          )}
        </div>
      </div>

      {hint && <p className="note">{hint}</p>}

      <div className="actions grid2">
        <button className="btn" onClick={() => useSpindle.getState().setLid(t.id, !t.lidOpen)}>
          {t.lidOpen ? 'Close the lid' : 'Open the lid'}
        </button>
        <button className="btn" disabled={!rec || (!eng.needleDown && !overGrooves(eng.armAngle))} onClick={() => eng.cue()}>
          {eng.needleDown ? 'Cue up' : 'Cue down'}
        </button>
        <button className="btn" disabled={!rec} onClick={liftOff}>
          {eng.motorOn ? 'Stop and lift off' : 'Lift the record off'}
        </button>
        <button
          className="btn"
          disabled={!rec}
          onClick={() => {
            liftOff()
            useRoom.getState().go('clean')
          }}
        >
          Take it to clean
        </button>
      </div>

      {rec && <DustMeter dust={rec.dust} />}

      <p className="fine">There’s no skip button. Use the speed keys, or move the arm by hand.</p>

      <div className="actions end">
        {count > 1 && (
          <button
            className={`btn small ${armed ? 'danger' : 'ghost'}`}
            onBlur={() => setArmed(false)}
            onClick={() => {
              if (!armed) return setArmed(true)
              eng.load(null)
              useSpindle.getState().removeTurntable(t.id)
              useRoom.getState().setMode('deck', Math.max(0, index - 1))
            }}
          >
            {armed ? 'Sure? Tap again' : 'Remove this turntable'}
          </button>
        )}
        {count < MAX_TURNTABLES && (
          <button className="btn small ghost" onClick={() => useRoom.getState().go('deck', count)}>
            Add a turntable
          </button>
        )}
      </div>
    </div>
  )
}

function AddDeck({ index }: { index: number }) {
  const count = useSpindle((s) => s.turntables.length)
  const [name, setName] = useState('')
  const [body, setBody] = useState<TurntableBody>('onyx')
  if (count >= MAX_TURNTABLES) return <p className="note">The console is full: {MAX_TURNTABLES} turntables.</p>
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        useSpindle.getState().addTurntable(name.trim() || `Deck ${count + 1}`, body)
        useRoom.getState().setMode('deck', count)
      }}
    >
      <div className="deck-head">
        <span className="deck-name">
          <b>A new turntable</b>
          <small>Slot {index + 1} on the console</small>
        </span>
        <DeckSwitcher index={index} count={count} />
      </div>
      <label className="field">
        <span>Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Bedroom, studio, Dad’s deck…" />
      </label>
      <div className="field">
        <span>Body</span>
        <div className="chips">
          {(Object.keys(BODY) as TurntableBody[]).map((b) => (
            <button type="button" key={b} className={body === b ? 'on' : ''} onClick={() => setBody(b)}>
              <i style={{ background: BODY[b].color }} /> {BODY[b].label}
            </button>
          ))}
        </div>
      </div>
      <div className="actions">
        <button className="btn primary" type="submit">
          Add turntable
        </button>
      </div>
    </form>
  )
}
