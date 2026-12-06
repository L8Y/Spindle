import type { SideId, VinylRecord } from '../types'

/** the quiet band between two songs on a side, in seconds, as on a real record */
export const BAND_GAP = 2.5

export const SIDES: SideId[] = ['A', 'B']

/** how many songs fit on one side: about what a side of a real LP holds */
export const SLOTS_PER_SIDE = 4
export const SLOTS = SLOTS_PER_SIDE * 2

/** a short line like "1 of 4 · 3 slots left" */
export function slotLine(filled: number) {
  const left = Math.max(0, SLOTS_PER_SIDE - filled)
  if (!left) return `${filled} of ${SLOTS_PER_SIDE} · full`
  return `${filled} of ${SLOTS_PER_SIDE} · ${left} ${left === 1 ? 'slot' : 'slots'} left`
}
export const otherSide = (s: SideId): SideId => (s === 'A' ? 'B' : 'A')

/** where each song starts on a side's timeline, and how long the side runs */
export function sideTimeline(tracks: { duration: number }[]) {
  const starts: number[] = []
  let t = 0
  tracks.forEach((tr, i) => {
    if (i > 0) t += BAND_GAP
    starts.push(t)
    t += Math.max(0, tr.duration || 0)
  })
  return { starts, total: t }
}

export const sideLength = (tracks: { duration: number }[]) => sideTimeline(tracks).total

/** both sides, start to finish */
export const recordLength = (rec: VinylRecord) => sideLength(rec.sides.A) + sideLength(rec.sides.B)

export const trackCount = (rec: VinylRecord) => rec.sides.A.length + rec.sides.B.length

/** every song on the record */
export const allTracks = (rec: VinylRecord) => [...rec.sides.A, ...rec.sides.B]

/** a short line like "Side A 3 · Side B 2" */
export function sidesSummary(rec: VinylRecord) {
  const a = rec.sides.A.length
  const b = rec.sides.B.length
  if (!b) return a === 1 ? '1 song' : `${a} songs`
  return `Side A ${a} · Side B ${b}`
}

/** which song (or band) a point on a side's timeline falls in */
export function trackAt(tracks: { duration: number }[], time: number) {
  const { starts } = sideTimeline(tracks)
  for (let i = tracks.length - 1; i >= 0; i--) {
    if (time >= starts[i]) {
      const into = time - starts[i]
      return { index: i, into, inBand: into >= (tracks[i].duration || 0) }
    }
  }
  return { index: 0, into: 0, inBand: false }
}

/** records saved before sides existed hold one song: it becomes Side A */
export function upgradeRecord(r: VinylRecord & { audioKey?: string; duration?: number }): VinylRecord {
  if (r.sides && Array.isArray(r.sides.A)) return { ...r, sides: { A: r.sides.A, B: r.sides.B ?? [] } }
  const { audioKey, duration, ...rest } = r
  return {
    ...rest,
    sides: { A: audioKey ? [{ id: 'a1', title: r.title, audioKey, duration: duration ?? 0 }] : [], B: [] },
  }
}
