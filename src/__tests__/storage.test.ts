import { describe, expect, it, vi } from 'vitest'

// an embedded frame where IndexedDB never answers
vi.mock('idb-keyval', () => {
  const never = () => new Promise(() => {})
  return { get: never, set: never, del: never }
})

describe('storage when IndexedDB hangs', () => {
  it('falls back to memory instead of waiting forever', async () => {
    const { localBrowserStorage } = await import('../lib/storage')
    const st = localBrowserStorage()
    const blob = new Blob(['song'])
    const t0 = Date.now()
    await st.putBlob('audio:x', blob)
    expect(Date.now() - t0).toBeLessThan(2500)
    // later calls skip IndexedDB entirely
    const t1 = Date.now()
    await st.putBlob('audio:y', blob)
    expect(Date.now() - t1).toBeLessThan(100)
    expect(await st.getBlob('audio:x')).toBe(blob)
    expect(await st.getBlob('audio:missing')).toBeUndefined()
  })
})
