import { useSpindle } from '../store'
import { useRoom } from '../room/roomStore'
import { DustMeter } from './DustMeter'

export function CleanPanel() {
  const rec = useSpindle((s) => s.records.find((r) => r.id === s.carrying))
  if (!rec)
    return (
      <div className="stack">
        <p className="note">Your hands are empty. Bring a record from the wall, or lift one off a turntable, and clean it here.</p>
        <div className="actions">
          <button className="btn primary" onClick={() => useRoom.getState().go('wall')}>
            Go to the wall
          </button>
        </div>
      </div>
    )
  return (
    <div className="stack">
      <div className="deck-head">
        <span className="deck-name">
          <b>{rec.title}</b>
          <small>On the cleaning machine</small>
        </span>
      </div>
      <DustMeter dust={rec.dust} />
      <p className="note">Hold the brush down on the spinning record and sweep across the grooves.</p>
      <div className="actions">
        <button className="btn primary" onClick={() => useRoom.getState().leave()}>
          Done
        </button>
      </div>
    </div>
  )
}
