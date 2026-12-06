import { describe, expect, it } from 'vitest'
import { BAND_GAP, recordLength, sideTimeline, sidesSummary, trackAt, upgradeRecord } from '../lib/sides'
import type { VinylRecord } from '../types'

const base = { id: 'r', title: 'Old', artist: 'X', color: '#000', accent: '#fff', finish: 'solid' as const, dust: 0, pressedAt: 0, plays: 0 }

describe('two-sided records', () => {
  it('lays songs out on a side with a quiet band between them', () => {
    const { starts, total } = sideTimeline([{ duration: 60 }, { duration: 30 }, { duration: 10 }])
    expect(starts).toEqual([0, 60 + BAND_GAP, 90 + 2 * BAND_GAP])
    expect(total).toBe(100 + 2 * BAND_GAP)
  })
  it('knows which song the needle is in, and when it is in a band', () => {
    const tracks = [{ duration: 60 }, { duration: 30 }]
    expect(trackAt(tracks, 10)).toEqual({ index: 0, into: 10, inBand: false })
    expect(trackAt(tracks, 61).inBand).toBe(true)
    expect(trackAt(tracks, 70).index).toBe(1)
  })
  it('turns a record saved before sides into a Side A', () => {
    const old = { ...base, audioKey: 'audio:r', duration: 42 } as unknown as VinylRecord
    const rec = upgradeRecord(old)
    expect(rec.sides.A).toEqual([{ id: 'a1', title: 'Old', audioKey: 'audio:r', duration: 42 }])
    expect(rec.sides.B).toEqual([])
    expect(sidesSummary(rec)).toBe('1 song')
    expect(recordLength(rec)).toBe(42)
    expect('audioKey' in rec).toBe(false)
  })
  it('sums both sides', () => {
    const rec: VinylRecord = {
      ...base,
      sides: {
        A: [{ id: 'a1', title: 'a', audioKey: 'k', duration: 10 }],
        B: [{ id: 'b1', title: 'b', audioKey: 'k', duration: 5 }, { id: 'b2', title: 'c', audioKey: 'k', duration: 5 }],
      },
    }
    expect(sidesSummary(rec)).toBe('Side A 1 · Side B 2')
    expect(recordLength(rec)).toBe(20 + BAND_GAP)
  })
})
