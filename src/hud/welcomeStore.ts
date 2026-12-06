import { create } from 'zustand'

const TOURED = 'spindle:toured'

const toured = () => {
  try {
    return localStorage.getItem(TOURED) === '1'
  } catch {
    return false
  }
}

interface WelcomeState {
  /** the record-sleeve first page, shown each time Spindle opens and nobody is signed in */
  open: boolean
  /** which side of the sleeve faces you: the cover, or the back with the sign-in form */
  side: 'cover' | 'back'
  /** the guest tour's step, or null when no tour is running */
  tour: number | null
  flip: (side: 'cover' | 'back') => void
  /** close the first page; a guest's first visit starts the tour */
  enter: (asGuest: boolean) => void
  next: (last: number) => void
  endTour: () => void
  startTour: () => void
}

export const useWelcome = create<WelcomeState>()((set, get) => ({
  open: true,
  side: 'cover',
  tour: null,
  flip: (side) => set({ side }),
  enter: (asGuest) => set({ open: false, side: 'cover', tour: asGuest && !toured() ? 0 : get().tour }),
  next: (last) => {
    const t = get().tour
    if (t === null) return
    if (t >= last) get().endTour()
    else set({ tour: t + 1 })
  },
  endTour: () => {
    try {
      localStorage.setItem(TOURED, '1')
    } catch {
      /* private mode: the tour may show again next time */
    }
    set({ tour: null })
  },
  startTour: () => set({ open: false, tour: 0 }),
}))
