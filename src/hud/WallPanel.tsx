import { useState } from 'react'
import { useSpindle } from '../store'
import { useRoom } from '../room/roomStore'
import { bringToMe } from '../room/RecordWall'
import { DECK_SLOTS, DECK_X, DECK_Y } from '../room/layout'
import { useCover } from '../lib/useCover'
import { VinylSvg } from '../components/VinylSvg'
import { fmt } from '../room/presets'
import type { VinylRecord } from '../types'
import { bestDeck } from './bestDeck'

export function WallPanel() {
  const records = useSpindle((s) => s.records)
  const carried = useSpindle((s) => s.records.find((r) => r.id === s.carrying))
  const sorted = [...records].sort((a, b) => b.pressedAt - a.pressedAt)
  return (
    <>
      {carried ? (
        <div className="next-step">
          <p className="note">“{carried.title}” is in your hands. Carry it to a turntable to play it.</p>
          <button className="btn primary" onClick={() => useRoom.getState().go('deck', bestDeck())}>
            Take it to a turntable
          </button>
        </div>
      ) : (
        <p className="note">Tap a sleeve on the wall, or pick one here, and it comes to your hands.</p>
      )}
      {sorted.length === 0 ? (
        <div className="empty">
          The wall is bare.
          <button className="btn primary small" onClick={() => useRoom.getState().go('press')}>
            Press your first record
          </button>
        </div>
      ) : (
        <ul className="rows">
          {sorted.map((r) => (
            <WallRow key={r.id} rec={r} />
          ))}
        </ul>
      )}
    </>
  )
}

function WallRow({ rec }: { rec: VinylRecord }) {
  const cover = useCover(rec.coverKey)
  const carrying = useSpindle((s) => s.carrying)
  const turntables = useSpindle((s) => s.turntables)
  const [armed, setArmed] = useState(false)
  const onDeck = turntables.findIndex((t) => t.recordId === rec.id)
  const inHands = carrying === rec.id
  const where = inHands ? 'In your hands' : onDeck >= 0 ? `On ${turntables[onDeck].name}` : 'On the wall'
  return (
    <li className="row-item">
      <VinylSvg color={rec.color} accent={rec.accent} finish={rec.finish} labelUrl={cover} labelText={rec.title} size={44} />
      <span className="row-text">
        <b>{rec.title}</b>
        <small>
          {rec.artist} · {fmt(rec.duration)} · {where}
        </small>
      </span>
      <span className="row-act">
        {inHands ? (
          <button className="btn small ghost" onClick={() => useSpindle.getState().putBack()}>
            Put back
          </button>
        ) : onDeck >= 0 ? (
          <button
            className="btn small"
            onClick={() => {
              useSpindle.getState().takeFromPlatter(turntables[onDeck].id)
              useRoom.getState().flyIn(rec.id, [DECK_X, DECK_Y + 0.1, DECK_SLOTS[onDeck]])
            }}
          >
            Take it
          </button>
        ) : (
          <button className="btn small primary" onClick={() => bringToMe(rec)}>
            Bring to me
          </button>
        )}
        <button
          className={`btn small icon ${armed ? 'danger' : 'ghost'}`}
          aria-label={armed ? `Sure? Tap again to delete ${rec.title}` : `Delete ${rec.title}`}
          title={armed ? 'Tap again to delete' : 'Delete'}
          onBlur={() => setArmed(false)}
          onClick={() => {
            if (!armed) return setArmed(true)
            useSpindle.getState().deleteRecord(rec.id)
            useSpindle.getState().toast(`“${rec.title}” is gone from your collection.`)
          }}
        >
          {armed ? 'Sure?' : '✕'}
        </button>
      </span>
    </li>
  )
}
