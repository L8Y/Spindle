// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { useSpindle } from '../store'
import { getBlob } from '../lib/db'
import { useLibrary } from '../library/libraryStore'
import type { PickedFile } from '../library/pick'

const song = (path: string, bytes = 'x'): PickedFile => ({
  path,
  file: new File([bytes], path.split('/').pop()!, { type: 'audio/mpeg' }),
})

// jsdom plays no sound: a stand-in that knows every song is three minutes long
class FakeAudio extends EventTarget {
  duration = 180
  preload = ''
  set src(_: string) {
    queueMicrotask(() => this.dispatchEvent(new Event('loadedmetadata')))
  }
}
globalThis.Audio = FakeAudio as unknown as typeof Audio
// nor does it draw: a drawn cover comes out as a tiny stand-in picture
HTMLCanvasElement.prototype.getContext = (() => null) as never
HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback) {
  cb(new Blob(['drawn'], { type: 'image/png' }))
}

describe('your music', () => {
  beforeEach(() => {
    useSpindle.setState({ records: [] })
    useLibrary.setState({ songs: [], auto: true, busy: null, open: false })
  })

  it('puts a picked folder on the wall by itself, a record per folder', async () => {
    const picked = [
      song('Music/Rafi/01 Chaudhvin Ka Chand.mp3'),
      song('Music/Rafi/02 Kya Hua Tera Wada.mp3'),
      song('Music/Lata/01 Lag Ja Gale.mp3'),
      { path: 'Music/Lata/cover.jpg', file: new File(['img'], 'cover.jpg', { type: 'image/jpeg' }) },
    ]
    await useLibrary.getState().addFiles(picked)
    const { songs } = useLibrary.getState()
    expect(songs).toHaveLength(3)
    expect(songs[0].title).toBe('Chaudhvin Ka Chand')
    const records = useSpindle.getState().records
    expect(records.map((r) => r.title).sort()).toEqual(['Lata', 'Rafi'])
    const rafi = records.find((r) => r.title === 'Rafi')!
    expect(rafi.sides.A.map((t) => t.title)).toEqual(['Chaudhvin Ka Chand', 'Kya Hua Tera Wada'])
    expect(await (await getBlob(rafi.sides.A[0].audioKey))?.text()).toBe('x')
    // the folder's picture is the cover
    const lata = records.find((r) => r.title === 'Lata')!
    expect(await (await getBlob(lata.coverKey!))?.text()).toBe('img')
    expect(songs.every((s) => s.recordId)).toBe(true)

    // picking the same folder again adds nothing twice
    await useLibrary.getState().addFiles(picked)
    expect(useLibrary.getState().songs).toHaveLength(3)
    expect(useSpindle.getState().records).toHaveLength(2)
  })

  it('splits a big folder into records of eight', async () => {
    const picked = Array.from({ length: 11 }, (_, i) => song(`Hits/${String(i + 1).padStart(2, '0')} Song ${i + 1}.mp3`, `s${i}`))
    await useLibrary.getState().addFiles(picked)
    const titles = useSpindle.getState().records.map((r) => r.title).sort()
    expect(titles).toEqual(['Hits · 1', 'Hits · 2'])
    const first = useSpindle.getState().records.find((r) => r.title === 'Hits · 1')!
    expect(first.sides.A).toHaveLength(4)
    expect(first.sides.B).toHaveLength(4)
  })

  it('leaves the wall alone when they want to press by hand, until they ask', async () => {
    useLibrary.getState().setAuto(false)
    await useLibrary.getState().addFiles([song('a.mp3'), song('b.mp3', 'bb')])
    expect(useLibrary.getState().songs).toHaveLength(2)
    expect(useSpindle.getState().records).toHaveLength(0)
    const made = await useLibrary.getState().fillWall()
    expect(made).toBe(1)
    expect(useSpindle.getState().records[0].title).toBe('Singles')
  })
})
