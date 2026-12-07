import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { SideId, Turntable, TurntableBody, VinylRecord } from './types'
import { otherSide, upgradeRecord } from './lib/sides'
import { uid } from './lib/db'
import { storage } from './lib/storage'

interface Toast { id: number; text: string }

interface SpindleState {
  records: VinylRecord[]
  turntables: Turntable[]
  activeTurntableId: string
  lastSeen: number
  seeded: boolean
  /** the free starter records have been put on the wall once */
  startersSeeded: boolean
  toasts: Toast[]

  addRecord: (r: VinylRecord) => void
  /** put records on the wall after the ones already there */
  addRecordsAfter: (rs: VinylRecord[]) => void
  updateRecord: (id: string, patch: Partial<VinylRecord>) => void
  deleteRecord: (id: string) => void
  addDust: (id: string, amount: number) => void
  clean: (id: string, amount: number) => void

  addTurntable: (name: string, body: TurntableBody) => string
  removeTurntable: (id: string) => void
  setActiveTurntable: (id: string) => void
  placeRecord: (turntableId: string, recordId: string) => void
  liftRecord: (turntableId: string) => void
  setLid: (turntableId: string, open: boolean) => void
  /** turn the record on a platter over */
  flipRecord: (turntableId: string) => SideId | null

  /** the record in your hands, if any */
  carrying: string | null
  /** take a record into your hands, from the wall or off a platter; anything already held goes back to the wall */
  pickUp: (recordId: string) => void
  /** set the record in your hands down on a platter; returns why not, or null when it landed */
  putOnPlatter: (turntableId: string) => string | null
  /** lift a platter's record into your hands */
  takeFromPlatter: (turntableId: string) => void
  /** slide the record in your hands back onto the wall */
  putBack: () => void

  toast: (text: string) => void
  dismissToast: (id: number) => void
  markSeen: () => void
  markSeeded: () => void
  markStartersSeeded: () => void
}

export const MAX_TURNTABLES = 4

const firstDeck: Turntable = { id: 'deck-1', name: 'Living room', body: 'walnut', recordId: null, side: 'A', lidOpen: false }

export const clamp01 = (n: number) => Math.max(0, Math.min(1, n))

export const useSpindle = create<SpindleState>()(
  persist(
    (set, get) => ({
      records: [],
      turntables: [firstDeck],
      activeTurntableId: firstDeck.id,
      lastSeen: Date.now(),
      seeded: false,
      startersSeeded: false,
      toasts: [],
      carrying: null,

      addRecord: (r) => set((s) => ({ records: [r, ...s.records] })),
      addRecordsAfter: (rs) => set((s) => ({ records: [...s.records, ...rs.filter((r) => !s.records.some((x) => x.id === r.id))] })),
      updateRecord: (id, patch) =>
        set((s) => ({ records: s.records.map((r) => (r.id === id ? { ...r, ...patch } : r)) })),
      deleteRecord: (id) =>
        set((s) => ({
          carrying: s.carrying === id ? null : s.carrying,
          records: s.records.filter((r) => r.id !== id),
          turntables: s.turntables.map((t) => ({
            ...t,
            recordId: t.recordId === id ? null : t.recordId,
            heldRecordId: t.heldRecordId === id ? null : t.heldRecordId,
          })),
        })),
      addDust: (id, amount) =>
        set((s) => ({ records: s.records.map((r) => (r.id === id ? { ...r, dust: clamp01(r.dust + amount) } : r)) })),
      clean: (id, amount) =>
        set((s) => ({ records: s.records.map((r) => (r.id === id ? { ...r, dust: clamp01(r.dust - amount) } : r)) })),

      addTurntable: (name, body) => {
        if (get().turntables.length >= MAX_TURNTABLES) return get().activeTurntableId
        const id = 'deck-' + uid()
        set((s) => ({ turntables: [...s.turntables, { id, name, body, recordId: null, side: 'A', lidOpen: false }], activeTurntableId: id }))
        return id
      },
      removeTurntable: (id) =>
        set((s) => {
          const left = s.turntables.filter((t) => t.id !== id)
          if (!left.length) return s
          return { turntables: left, activeTurntableId: s.activeTurntableId === id ? left[0].id : s.activeTurntableId }
        }),
      setActiveTurntable: (id) => set({ activeTurntableId: id }),
      placeRecord: (turntableId, recordId) =>
        set((s) => ({
          turntables: s.turntables.map((t) => {
            if (t.id === turntableId) return { ...t, recordId, side: 'A', lidOpen: true }
            if (t.recordId === recordId) return { ...t, recordId: null }
            return t
          }),
        })),
      liftRecord: (turntableId) =>
        set((s) => ({ turntables: s.turntables.map((t) => (t.id === turntableId ? { ...t, recordId: null } : t)) })),
      setLid: (turntableId, open) =>
        set((s) => ({ turntables: s.turntables.map((t) => (t.id === turntableId ? { ...t, lidOpen: open } : t)) })),
      flipRecord: (turntableId) => {
        const t = get().turntables.find((x) => x.id === turntableId)
        if (!t?.recordId) return null
        const side = otherSide(t.side ?? 'A')
        set((s) => ({ turntables: s.turntables.map((x) => (x.id === turntableId ? { ...x, side } : x)) }))
        return side
      },

      pickUp: (recordId) =>
        set((s) => ({
          carrying: recordId,
          turntables: s.turntables.map((t) => (t.recordId === recordId ? { ...t, recordId: null } : t)),
        })),
      putOnPlatter: (turntableId) => {
        const s = get()
        const t = s.turntables.find((x) => x.id === turntableId)
        if (!t) return 'That turntable is gone.'
        if (!s.carrying) return 'Your hands are empty. Pick a record off the wall first.'
        if (!t.lidOpen) return 'Open the lid first.'
        if (t.recordId) return 'There’s already a record on this platter. Lift it off first.'
        const rec = s.carrying
        set((st) => ({
          carrying: null,
          activeTurntableId: turntableId,
          turntables: st.turntables.map((x) => (x.id === turntableId ? { ...x, recordId: rec, side: 'A' } : x)),
        }))
        return null
      },
      takeFromPlatter: (turntableId) =>
        set((s) => {
          const t = s.turntables.find((x) => x.id === turntableId)
          if (!t?.recordId) return s
          return {
            carrying: t.recordId,
            turntables: s.turntables.map((x) => (x.id === turntableId ? { ...x, recordId: null } : x)),
          }
        }),
      putBack: () => set({ carrying: null }),

      toast: (text) => {
        const id = Date.now() + Math.random()
        set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text }] }))
        setTimeout(() => get().dismissToast(id), 4200)
      },
      dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
      markSeen: () => set({ lastSeen: Date.now() }),
      markSeeded: () => set({ seeded: true }),
      markStartersSeeded: () => set({ startersSeeded: true }),
    }),
    {
      name: 'spindle',
      storage: createJSONStorage(() => ({
        getItem: (k) => storage().getItem(k),
        setItem: (k, v) => storage().setItem(k, v),
        removeItem: (k) => storage().removeItem(k),
      })),
      partialize: (s) => ({
        records: s.records,
        turntables: s.turntables,
        activeTurntableId: s.activeTurntableId,
        lastSeen: s.lastSeen,
        seeded: s.seeded,
        startersSeeded: s.startersSeeded,
        carrying: s.carrying,
      }),
      version: 4,
      // round 2 kept a record "on the desk" beside a deck; now it is simply in your hands.
      // v3: a first visit whose demo pressing never got saved should get one now.
      // v4: records have a Side A and a Side B; an older record's one song becomes Side A.
      // whatever version it was saved at, every record comes back with both sides
      merge: (saved, cur) => {
        const p = (saved ?? {}) as Partial<SpindleState>
        return { ...cur, ...p, records: (p.records ?? cur.records).map(upgradeRecord) }
      },
      migrate: (old) => {
        const o = (old ?? {}) as { turntables?: Turntable[]; carrying?: string | null; records?: unknown[]; seeded?: boolean }
        const held = o.turntables?.find((t) => t.heldRecordId)?.heldRecordId ?? null
        return {
          ...o,
          records: ((o.records ?? []) as VinylRecord[]).map(upgradeRecord),
          seeded: o.records?.length ? o.seeded : false,
          carrying: o.carrying ?? held,
          turntables: (o.turntables ?? [firstDeck]).slice(0, MAX_TURNTABLES).map((t) => ({ ...t, heldRecordId: null, side: t.side ?? 'A' })),
        } as unknown as SpindleState
      },
    },
  ),
)

export const recordOn = (deck: Turntable | undefined) =>
  deck?.recordId ? useSpindle.getState().records.find((r) => r.id === deck.recordId) : undefined
