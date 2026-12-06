import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { Turntable, TurntableBody, View, VinylRecord } from './types'
import { uid } from './lib/db'
import { storage } from './lib/storage'

interface Toast { id: number; text: string }

interface SpindleState {
  records: VinylRecord[]
  turntables: Turntable[]
  activeTurntableId: string
  view: View
  lastSeen: number
  seeded: boolean
  toasts: Toast[]

  setView: (v: View) => void
  addRecord: (r: VinylRecord) => void
  updateRecord: (id: string, patch: Partial<VinylRecord>) => void
  deleteRecord: (id: string) => void
  addDust: (id: string, amount: number) => void
  clean: (id: string, amount: number) => void

  addTurntable: (name: string, body: TurntableBody) => string
  removeTurntable: (id: string) => void
  setActiveTurntable: (id: string) => void
  placeRecord: (turntableId: string, recordId: string) => void
  liftRecord: (turntableId: string) => void
  /** take a record out of the rack and lay it on a turntable's desk */
  holdRecord: (turntableId: string, recordId: string) => void
  /** move the record on the desk onto the platter */
  dropOnPlatter: (turntableId: string) => boolean
  /** lift the platter record back onto the desk (or the rack if the desk is taken) */
  liftToDesk: (turntableId: string) => void
  /** sleeve the desk record and put it back in the rack */
  returnHeld: (turntableId: string) => void
  setLid: (turntableId: string, open: boolean) => void

  toast: (text: string) => void
  dismissToast: (id: number) => void
  markSeen: () => void
  markSeeded: () => void
}

const firstDeck: Turntable = { id: 'deck-1', name: 'Living room', body: 'walnut', recordId: null, lidOpen: false }

export const clamp01 = (n: number) => Math.max(0, Math.min(1, n))

export const useSpindle = create<SpindleState>()(
  persist(
    (set, get) => ({
      records: [],
      turntables: [firstDeck],
      activeTurntableId: firstDeck.id,
      view: 'rack',
      lastSeen: Date.now(),
      seeded: false,
      toasts: [],

      setView: (view) => set({ view }),
      addRecord: (r) => set((s) => ({ records: [r, ...s.records] })),
      updateRecord: (id, patch) =>
        set((s) => ({ records: s.records.map((r) => (r.id === id ? { ...r, ...patch } : r)) })),
      deleteRecord: (id) =>
        set((s) => ({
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
        const id = 'deck-' + uid()
        set((s) => ({ turntables: [...s.turntables, { id, name, body, recordId: null, lidOpen: false }], activeTurntableId: id }))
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
            if (t.id === turntableId) return { ...t, recordId, lidOpen: true }
            if (t.recordId === recordId) return { ...t, recordId: null }
            return t
          }),
        })),
      holdRecord: (turntableId, recordId) =>
        set((s) => ({
          turntables: s.turntables.map((t) => {
            const clear = {
              recordId: t.recordId === recordId ? null : t.recordId,
              heldRecordId: t.heldRecordId === recordId ? null : t.heldRecordId,
            }
            if (t.id === turntableId) return { ...t, ...clear, heldRecordId: recordId }
            return { ...t, ...clear }
          }),
        })),
      dropOnPlatter: (turntableId) => {
        const t = get().turntables.find((x) => x.id === turntableId)
        if (!t?.heldRecordId || t.recordId || !t.lidOpen) return false
        set((s) => ({
          turntables: s.turntables.map((x) => (x.id === turntableId ? { ...x, recordId: x.heldRecordId!, heldRecordId: null } : x)),
        }))
        return true
      },
      liftToDesk: (turntableId) =>
        set((s) => ({
          turntables: s.turntables.map((t) =>
            t.id === turntableId ? { ...t, recordId: null, heldRecordId: t.heldRecordId ?? t.recordId } : t,
          ),
        })),
      returnHeld: (turntableId) =>
        set((s) => ({ turntables: s.turntables.map((t) => (t.id === turntableId ? { ...t, heldRecordId: null } : t)) })),
      liftRecord: (turntableId) =>
        set((s) => ({ turntables: s.turntables.map((t) => (t.id === turntableId ? { ...t, recordId: null } : t)) })),
      setLid: (turntableId, open) =>
        set((s) => ({ turntables: s.turntables.map((t) => (t.id === turntableId ? { ...t, lidOpen: open } : t)) })),

      toast: (text) => {
        const id = Date.now() + Math.random()
        set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text }] }))
        setTimeout(() => get().dismissToast(id), 4200)
      },
      dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
      markSeen: () => set({ lastSeen: Date.now() }),
      markSeeded: () => set({ seeded: true }),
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
        view: s.view,
        lastSeen: s.lastSeen,
        seeded: s.seeded,
      }),
    },
  ),
)

export const recordOn = (deck: Turntable | undefined) =>
  deck?.recordId ? useSpindle.getState().records.find((r) => r.id === deck.recordId) : undefined
