import { useEffect } from 'react'
import { player, spotFor, useRoom } from '../room/roomStore'
import { SPAWN } from '../room/layout'
import type { StationId } from '../room/layout'
import { bestDeck } from './bestDeck'
import { useWelcome } from './welcomeStore'

interface Step {
  at: StationId | null
  title: string
  text: string
}

const touch = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches

const STEPS = (): Step[] => [
  {
    at: null,
    title: 'Your record room',
    text: touch()
      ? 'Tap the floor to walk, drag to look around, and tap anything to use it. Let me show you the four stations.'
      : 'Walk with W A S D or click the floor, drag to look around, and press E to use things. Let me show you the four stations.',
  },
  {
    at: 'press',
    title: 'The pressing table',
    text: 'Pick a song from your phone or computer, choose the vinyl’s colours and stamp its label. Out comes your record.',
  },
  { at: 'wall', title: 'The wall', text: 'Every record you press hangs here. Pick one up to carry it around the room.' },
  { at: 'clean', title: 'The cleaning table', text: 'Records gather dust over time. Brush them clean here so they play without crackle.' },
  {
    at: 'deck',
    title: 'The turntables',
    text: 'Open the lid, put the record on and lower the needle by hand. Play it at 1x, 2x or 3x.',
  },
  {
    at: null,
    title: 'That’s the tour',
    text: 'As a guest, your records stay in this browser. Tap Guest at the top whenever you want to sign in.',
  },
]

/** a short walk round the room for a guest's first visit */
export function Tour() {
  const step = useWelcome((s) => s.tour)
  const steps = STEPS()
  const s = step === null ? null : steps[step]

  // walk to the station the step talks about
  useEffect(() => {
    if (step === null) return
    // step straight in front of the station, so it's in view right away (walking there takes a while)
    const at = steps[step].at
    const spot = at ? spotFor(at, at === 'deck' ? bestDeck() : 0) : SPAWN
    useRoom.getState().leave()
    player.x = spot.x
    player.z = spot.z
    player.h = spot.h
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  if (!s || step === null) return null
  const last = step === steps.length - 1
  return (
    <div className="tour-card" role="dialog" aria-label="Tour of the room" data-testid="tour">
      <small>
        Tour · {step + 1} of {steps.length}
      </small>
      <b>{s.title}</b>
      <p>{s.text}</p>
      <div className="tour-dots" aria-hidden>
        {steps.map((_, i) => (
          <i key={i} className={i === step ? 'on' : i < step ? 'done' : ''} />
        ))}
      </div>
      <div className="tour-actions">
        {!last && (
          <button className="btn small ghost" onClick={() => useWelcome.getState().endTour()}>
            End tour
          </button>
        )}
        <button className="btn small primary" onClick={() => useWelcome.getState().next(steps.length - 1)}>
          {last ? 'Start playing' : 'Next'}
        </button>
      </div>
    </div>
  )
}

/** is the tour pointing at the Guest button right now? */
export const tourPointsAtAccount = (step: number | null) => step === STEPS().length - 1
