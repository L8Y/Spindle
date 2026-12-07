// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

// the 3D room needs WebGL, which jsdom doesn't have
vi.mock('../room/Room', () => ({ Room: () => <div data-testid="room" />, hudLayout: { right: 0, bottom: 0 } }))
vi.mock('../audio/demo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../audio/demo')>()),
  makeDemoTrack: async () => new Blob(['x'], { type: 'audio/wav' }),
  makeDemoCover: async () => new Blob(['x'], { type: 'image/jpeg' }),
}))

import App from '../App'
import { useSpindle } from '../store'
import { useRoom } from '../room/roomStore'
import { collide, deckPose, wallSlot, OBSTACLES, DECK_SLOTS } from '../room/layout'
import { angleForProgress, progressForAngle, ARM_LEAD_IN, ARM_END, overGrooves } from '../three/geometry'

URL.createObjectURL = () => 'blob:x'
URL.revokeObjectURL = () => {}
HTMLMediaElement.prototype.load = () => {}
// pretend the browser can draw 3D, so the room guard lets the app through
const plainGetContext = HTMLCanvasElement.prototype.getContext
HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
  if (kind === 'webgl' || kind === 'webgl2') return {} as WebGLRenderingContext
  return (plainGetContext as (...a: unknown[]) => unknown).call(this, kind, ...rest)
} as typeof HTMLCanvasElement.prototype.getContext
HTMLMediaElement.prototype.pause = () => {}
globalThis.ResizeObserver ??= class {
  observe() {}
  disconnect() {}
  unobserve() {}
} as unknown as typeof ResizeObserver

describe('Spindle', () => {
  it('tonearm maths round-trips', () => {
    expect(ARM_END).toBeGreaterThan(ARM_LEAD_IN)
    for (const p of [0, 0.25, 0.5, 0.9, 1]) expect(progressForAngle(angleForProgress(p))).toBeCloseTo(p, 3)
    expect(overGrooves(angleForProgress(0.5))).toBe(true)
  })

  it('keeps the room tidy: no slot overlaps, nobody walks through furniture', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 51; i++) {
      const s = wallSlot(i)
      const k = `${s.x.toFixed(3)},${s.y.toFixed(3)}`
      expect(seen.has(k)).toBe(false)
      seen.add(k)
    }
    for (const b of OBSTACLES) {
      const c = collide((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)
      const inside = c.x > b.x0 && c.x < b.x1 && c.z > b.z0 && c.z < b.z1
      expect(inside).toBe(false)
    }
    // the deck camera looks at the deck from the room side
    for (let i = 0; i < DECK_SLOTS.length; i++) expect(deckPose(i).dir[0]).toBeLessThan(0)
  })

  it('carries a record from the wall to a turntable', async () => {
    render(<App />)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
    // the house band's record and the five free starter records, each credited
    await waitFor(() => expect(useSpindle.getState().records.length).toBe(6))
    const st = useSpindle.getState()
    expect(st.records.filter((r) => r.demo)).toHaveLength(1)
    const starters = st.records.filter((r) => r.starter)
    expect(starters.map((r) => r.title)).toEqual(['Cloud Dancer', 'Skye Cuillin', 'Hillbilly Swing', 'Club Seamus', 'Le Grand Chase'])
    for (const r of starters) {
      expect(r.credit).toContain('Kevin MacLeod (incompetech.com)')
      expect(r.credit).toContain('Creative Commons: By Attribution 4.0')
      expect(r.sides.A[0].audioKey).toBe(`starter:${r.id.replace('starter-', '')}`)
    }
    expect(st.startersSeeded).toBe(true)
    expect(screen.queryByText(/skip/i)).toBeNull()

    // walk to the pressing table
    await act(async () => useRoom.getState().setMode('press'))
    expect(screen.getByText('Add songs to Side A')).toBeTruthy()
    expect(screen.getByText('Add songs to Side B')).toBeTruthy()
    expect(screen.getByTestId('audio-input')).toBeTruthy()
    // every side shows its slots, filled and free
    expect(screen.getByTestId('slots-A').textContent).toContain('0 of 4 · 4 slots left')
    expect(screen.getByText(/A record holds 8 songs, 4 on each side/)).toBeTruthy()
    // five songs onto Side A: four fill it, the fifth goes on Side B
    const songs = Array.from({ length: 5 }, (_, i) => new File(['x'], `song ${i + 1}.mp3`, { type: 'audio/mpeg' }))
    await act(async () => {
      fireEvent.change(screen.getByTestId('audio-input'), { target: { files: songs } })
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(screen.getByTestId('slots-A').textContent).toContain('4 of 4 · full')
    expect(screen.getByTestId('slots-B').textContent).toContain('1 of 4 · 3 slots left')
    expect(screen.getByText(/5 of 8 slots filled. 3 still free/)).toBeTruthy()
    expect(screen.queryByText('Add more to Side A')).toBeNull()

    // the wall lists the demo record; bring it to your hands
    await act(async () => useRoom.getState().setMode('wall'))
    expect(screen.getAllByText('First Light').length).toBeGreaterThan(0)
    // the starter records hang there too, credited under the list
    expect(screen.getByTestId('starter-credit').textContent).toMatch(/Kevin MacLeod \(incompetech\.com\) · Licensed under Creative Commons: By Attribution 4\.0/)
    const demoRow = screen.getByText('First Light', { selector: '.row-text b' }).closest('li') as HTMLElement
    await act(async () => within(demoRow).getByText('Bring to me').click())
    const recId = st.records[0].id
    expect(st.records[0].demo).toBe(true)
    expect(useSpindle.getState().carrying).toBe(recId)
    expect(screen.getByText('In your hands', { selector: 'small' })).toBeTruthy()

    // lid closed: it won't go on
    expect(useSpindle.getState().putOnPlatter('deck-1')).toMatch(/lid/)
    await act(async () => useRoom.getState().setMode('deck', 0))
    expect(screen.getByText(/no skip button/i)).toBeTruthy()
    await act(async () => screen.getByText('Open the lid').click())
    await act(async () => void useSpindle.getState().putOnPlatter('deck-1'))
    expect(useSpindle.getState().turntables[0].recordId).toBe(recId)
    expect(useSpindle.getState().carrying).toBeNull()

    // the demo record has two sides: flip it over and back
    expect(useSpindle.getState().records[0].sides.B.length).toBe(1)
    await act(async () => screen.getByText('Flip to Side B').click())
    expect(useSpindle.getState().turntables[0].side).toBe('B')
    await act(async () => screen.getByText('Flip to Side A').click())
    expect(useSpindle.getState().turntables[0].side).toBe('A')

    // lift it back off and add a second turntable
    await act(async () => screen.getByText('Lift the record off').click())
    expect(useSpindle.getState().carrying).toBe(recId)
    await act(async () => screen.getByText('Add a turntable').click())
    await act(async () => useRoom.getState().setMode('deck', 1))
    await act(async () => screen.getByText('Add turntable').click())
    expect(useSpindle.getState().turntables.length).toBe(2)
  })
})
