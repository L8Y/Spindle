import { create } from 'zustand'
import type { VinylFinish } from '../types'
import {
  CLEAN_SPOT,
  PRESS_SPOT,
  SPAWN,
  WALL_SPOT,
  deckSpot,
  type StationId,
} from './layout'

export type Mode = 'walk' | StationId

export type PressPhase = 'idle' | 'loaded' | 'heating' | 'pressing' | 'cooling' | 'pressed'

export interface PressDraft {
  color: string
  accent: string
  finish: VinylFinish
  title: string
  coverUrl?: string
  phase: PressPhase
}

interface Nav {
  x: number
  z: number
  h?: number
  then?: () => void
}

interface RoomState {
  mode: Mode
  deckIndex: number
  /** station you're standing next to while walking */
  near: { id: StationId; deckIndex: number } | null
  /** what the pointer is resting on, said in the prompt bar */
  hover: string | null
  nav: Nav | null
  press: PressDraft
  /** a record flying to your hands from somewhere in the room */
  fly: { recId: string; from: [number, number, number]; at: number } | null

  setMode: (m: Mode, deckIndex?: number) => void
  leave: () => void
  walkTo: (nav: Nav | null) => void
  go: (id: StationId, deckIndex?: number) => void
  setNear: (n: RoomState['near']) => void
  setHover: (h: string | null) => void
  setPress: (p: Partial<PressDraft>) => void
  flyIn: (recId: string, from: [number, number, number]) => void
}

const resetCursor = () => {
  if (typeof document !== 'undefined') document.body.style.cursor = ''
}

/** the character, mutated every frame (kept out of React state on purpose) */
export const player = { x: SPAWN.x, z: SPAWN.z, h: SPAWN.h, speed: 0, walk: 0, turning: 0 }

export const spotFor = (id: StationId, deckIndex = 0) =>
  id === 'press' ? PRESS_SPOT : id === 'clean' ? CLEAN_SPOT : id === 'wall' ? { ...WALL_SPOT, x: Math.max(-2.2, Math.min(2.2, player.x)) } : deckSpot(deckIndex)

export const useRoom = create<RoomState>()((set, get) => ({
  mode: 'walk',
  deckIndex: 0,
  near: null,
  hover: null,
  nav: null,
  press: { color: '#151517', accent: '#c9a227', finish: 'solid', title: '', phase: 'idle' },
  fly: null,

  setMode: (mode, deckIndex) => {
    resetCursor()
    set((s) => ({ mode, deckIndex: deckIndex ?? s.deckIndex, nav: null, hover: null }))
  },
  leave: () => {
    resetCursor()
    set({ mode: 'walk', nav: null, hover: null })
  },
  walkTo: (nav) => set({ nav }),
  go: (id, deckIndex = 0) => {
    const spot = spotFor(id, deckIndex)
    const enter = () => get().setMode(id, deckIndex)
    // already standing there, or sliding along the console: just step up
    if (Math.hypot(player.x - spot.x, player.z - spot.z) < 0.12 || (id === 'deck' && get().mode === 'deck')) {
      player.x = spot.x
      player.z = spot.z
      player.h = spot.h
      enter()
      return
    }
    set({ mode: 'walk', nav: { x: spot.x, z: spot.z, h: spot.h, then: enter }, hover: null })
  },
  setNear: (near) => {
    const cur = get().near
    if (cur?.id === near?.id && cur?.deckIndex === near?.deckIndex) return
    set({ near })
  },
  setHover: (hover) => get().hover !== hover && set({ hover }),
  setPress: (p) => set((s) => ({ press: { ...s.press, ...p } })),
  flyIn: (recId, from) => set({ fly: { recId, from, at: performance.now() } }),
}))
