import { useSpindle } from '../store'
import { allDecks } from '../audio/engine'

/** which turntable to walk you to: a free one when your hands are full, else the one playing, else the last used */
export function bestDeck() {
  const { turntables, carrying, activeTurntableId } = useSpindle.getState()
  if (carrying) {
    const free = turntables.findIndex((t) => !t.recordId)
    if (free >= 0) return free
  }
  const playing = turntables.findIndex((t) => allDecks().get(t.id)?.playing)
  if (playing >= 0) return playing
  return Math.max(0, turntables.findIndex((t) => t.id === activeTurntableId))
}
