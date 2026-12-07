import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { pressStarters, starterSongUrl, isStarterKey, STARTER_SONGS } from '../audio/starter'
import { useSpindle } from '../store'

describe('starter records', () => {
  it('serves each song with the site and credits it', async () => {
    expect(STARTER_SONGS).toHaveLength(5)
    const recs = await pressStarters(1000)
    for (const r of recs) {
      const key = r.sides.A[0].audioKey
      expect(isStarterKey(key)).toBe(true)
      expect(starterSongUrl(key)).toMatch(/starter\/[a-z-]+\.mp3$/)
      expect(r.starter).toBe(true)
      expect(r.credit).toMatch(/Kevin MacLeod \(incompetech\.com\) · Licensed under Creative Commons: By Attribution 4\.0/)
    }
  })

  it('puts them up once, after the records already there, and never twice', async () => {
    const recs = await pressStarters(1000)
    useSpindle.setState({ records: [] })
    useSpindle.getState().addRecordsAfter(recs)
    useSpindle.getState().addRecordsAfter(recs)
    expect(useSpindle.getState().records).toHaveLength(5)
    // a guest who takes one down doesn't get it back
    useSpindle.getState().deleteRecord(recs[0].id)
    expect(useSpindle.getState().records).toHaveLength(4)
  })
})
