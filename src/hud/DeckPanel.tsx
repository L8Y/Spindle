import { useEffect, useState } from 'react'
import { MAX_TURNTABLES, useSpindle } from '../store'
import { useRoom } from '../room/roomStore'
import { BODY, pressDeckButton } from '../room/Deck3D'
import { bringToMe } from '../room/RecordWall'
import { deck } from '../audio/engine'
import { overGrooves } from '../three/geometry'
import { VuMeter } from '../components/VuMeter'
import { fmt } from '../room/presets'
import { otherSide, recordLength, sideLength, sidesSummary } from '../lib/sides'
import type { TurntableBody, VinylRecord } from '../types'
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
  const [picking, setPicking] = useState(false)
  useTicker(8)
  if (!t) return null
  const eng = deck(t.id)

  const side = t.side ?? 'A'
  const sideTracks = rec ? rec.sides[side] : []
  const total = eng.duration || sideLength(sideTracks)
  const elapsed = eng.progress * total
  const cur = rec ? eng.current : null
  const flipTo = otherSide(side)
  const canFlip = !!rec && rec.sides[flipTo].length > 0

  let hint = ''
  if (!rec && !carried) hint = 'Bring a record from the wall first. Tap one and it comes to your hands.'
  else if (!rec && !t.lidOpen) hint = 'Open the lid: tap the clear cover, or the button below.'
  else if (!rec && carried) hint = 'Drag the record from its sleeve onto the platter, or press Put it on the platter.'
  else if (eng.dragging) hint = overGrooves(eng.armAngle) ? 'Let go to drop the needle here.' : 'Move over the grooves to drop the needle.'
  else if (!sideTracks.length) hint = `Side ${side} has no music. Flip the record over.`
  else if (!eng.motorOn) hint = 'Press Start, here or on the front of the deck. The arm drops in by itself, or carry it there by hand.'
  else if (eng.playing) hint = 'Speed it up with 2× or 3×. To move through the song, lift the arm and set it down by hand.'

  function liftOff() {
    if (!rec) return
    eng.hardStop()
    useSpindle.getState().takeFromPlatter(t.id)
  }

  /** set the record in your hands on this platter; a record already there goes back to the wall */
  function putOn() {
    const st = useSpindle.getState()
    if (!t.lidOpen) st.setLid(t.id, true)
    if (rec) {
      eng.hardStop()
      st.liftRecord(t.id)
    }
    const why = st.putOnPlatter(t.id)
    if (why) st.toast(why)
    else if (rec) st.toast(`“${rec.title}” is back on the wall.`)
  }

  /** the record on the platter, or the one in your hands, goes back in its slot on the wall */
  function backToWall() {
    const st = useSpindle.getState()
    const which = rec ?? carried
    if (!which) return
    if (rec) {
      eng.hardStop()
      st.liftRecord(t.id)
    } else st.putBack()
    st.toast(`“${which.title}” is back on the wall.`)
  }

  /** lift the arm, turn the record over and set it back down: the other side faces up */
  function flip() {
    if (!rec) return
    eng.hardStop()
    const to = useSpindle.getState().flipRecord(t.id)
    if (to) useSpindle.getState().toast(`Side ${to} of “${rec.title}” is up. Press Start to play it.`)
  }

  const press = (id: string) => pressDeckButton(t.id, id, !!rec, (text) => useSpindle.getState().toast(text))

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
          <small>
            {rec
              ? `${eng.playing ? 'Playing' : 'On the platter'} · Side ${side}${cur && cur.count > 1 ? ` · ${side}${cur.index + 1} of ${cur.count}` : ''}`
              : 'Empty platter'}
          </small>
          <b>{rec ? (cur && (eng.needleDown || eng.motorOn) ? cur.track.title : rec.title) : carried ? `“${carried.title}” in your hands` : 'Nothing yet'}</b>
          {rec && cur && (eng.needleDown || eng.motorOn) && cur.track.title !== rec.title && <span className="now-album">from {rec.title}</span>}
          {rec && (
            <span className="time">
              {fmt(elapsed)} / {fmt(total)}
              {eng.speed > 1 && <em>{eng.speed}×</em>}
            </span>
          )}
        </div>
      </div>

      {hint && <p className="note">{hint}</p>}

      {carried && (
        <button className="btn primary wide" onClick={putOn}>
          {rec ? `Swap in “${carried.title}”` : 'Put it on the platter'}
        </button>
      )}

      <div className="transport" role="group" aria-label="Play controls">
        <button className={`btn key ${eng.motorOn ? 'lit' : ''}`} aria-pressed={eng.motorOn} onClick={() => press('start')}>
          Start
        </button>
        <button className="btn key stop" onClick={() => press('stop')}>
          Stop
        </button>
        <span className="speeds" role="group" aria-label="Speed">
          {[1, 2, 3].map((n) => (
            <button key={n} className={`btn key ${eng.speed === n ? 'lit' : ''}`} aria-pressed={eng.speed === n} onClick={() => press(String(n))}>
              {n}×
            </button>
          ))}
        </span>
      </div>

      {rec && (
        <div className="side-row">
          <SideTracks tracks={sideTracks} side={side} at={cur && eng.needleDown ? cur.index : -1} />
          <button className="btn flip" disabled={!canFlip} onClick={flip} title={canFlip ? undefined : `Side ${flipTo} is blank`}>
            Flip to Side {flipTo}
          </button>
        </div>
      )}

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

      {(rec || carried) && (
        <button className="btn wide" onClick={backToWall}>
          Put “{(rec ?? carried)!.title}” back on the wall
        </button>
      )}

      {rec && <DustMeter dust={rec.dust} />}

      <button className="btn small ghost" aria-expanded={picking} onClick={() => setPicking(!picking)}>
        {picking ? 'Hide the records' : rec || carried ? 'Pick another record' : 'Pick a record'}
      </button>
      {picking && <Picker onPick={() => setPicking(false)} />}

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

/** the records still on the wall, so you can choose one without walking back */
function Picker({ onPick }: { onPick: () => void }) {
  const records = useSpindle((s) => s.records)
  const turntables = useSpindle((s) => s.turntables)
  const carrying = useSpindle((s) => s.carrying)
  const out = new Set(turntables.map((x) => x.recordId))
  const wall = records.filter((r) => !out.has(r.id) && r.id !== carrying).sort((a, b) => b.pressedAt - a.pressedAt)
  if (!wall.length) return <p className="note">Every record is off the wall already. Press a new one at the pressing table.</p>
  return (
    <ul className="rows">
      {wall.map((r) => (
        <PickRow key={r.id} rec={r} onPick={onPick} />
      ))}
    </ul>
  )
}

function PickRow({ rec, onPick }: { rec: VinylRecord; onPick: () => void }) {
  return (
    <li className="row-item">
      <i className="dot" style={{ background: rec.color }} />
      <span className="row-text">
        <b>{rec.title}</b>
        <small>
          {rec.artist} · {sidesSummary(rec)} · {fmt(recordLength(rec))}
        </small>
      </span>
      <span className="row-act">
        <button
          className="btn small primary"
          onClick={() => {
            bringToMe(rec)
            onPick()
          }}
        >
          Bring here
        </button>
      </span>
    </li>
  )
}

/** the songs on the side facing up, with the one under the needle lit */
function SideTracks({ tracks, side, at }: { tracks: { id: string; title: string; duration: number }[]; side: string; at: number }) {
  if (!tracks.length) return <p className="note side-empty">Side {side} is blank.</p>
  return (
    <ol className="side-tracks" aria-label={`Side ${side}`}>
      {tracks.map((tr, i) => (
        <li key={tr.id} className={i === at ? 'on' : ''}>
          <span className="track-no">
            {side}
            {i + 1}
          </span>
          <span className="track-title">{tr.title}</span>
          <span className="track-time">{fmt(tr.duration)}</span>
        </li>
      ))}
    </ol>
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
