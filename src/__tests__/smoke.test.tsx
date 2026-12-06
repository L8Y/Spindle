// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'

vi.mock('../three/TurntableScene', () => ({ TurntableScene: () => <div data-testid="scene" /> }))
vi.mock('../audio/demo', () => ({
  makeDemoTrack: async () => new Blob(['x'], { type: 'audio/wav' }),
  makeDemoCover: async () => new Blob(['x'], { type: 'image/jpeg' }),
}))

import App from '../App'
import { useSpindle } from '../store'
import { angleForProgress, progressForAngle, ARM_LEAD_IN, ARM_END, overGrooves } from '../three/geometry'

URL.createObjectURL = () => 'blob:x'
HTMLMediaElement.prototype.load = () => {}
HTMLMediaElement.prototype.pause = () => {}

describe('Spindle', () => {
  it('tonearm maths round-trips', () => {
    expect(ARM_END).toBeGreaterThan(ARM_LEAD_IN)
    for (const p of [0, 0.25, 0.5, 0.9, 1]) expect(progressForAngle(angleForProgress(p))).toBeCloseTo(p, 3)
    expect(overGrooves(angleForProgress(0.5))).toBe(true)
  })

  it('seeds a demo record and walks the wall, press and desk', async () => {
    render(<App />)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
    expect(useSpindle.getState().records.length).toBe(1)
    expect(screen.getAllByText('First Light').length).toBeGreaterThan(0)
    expect(screen.queryByText(/skip/i)).toBeNull()

    await act(async () => screen.getByText('Pressing plant').click())
    expect(screen.getByText('Drop a song here')).toBeTruthy()

    await act(async () => screen.getByText('The wall').click())
    await act(async () => screen.getByText('Choose vinyl').click())
    expect(screen.getByRole('dialog')).toBeTruthy()
    await act(async () => screen.getByText('Living room').click())
    expect(screen.getByTestId('scene')).toBeTruthy()
    expect(screen.getByText('3x')).toBeTruthy()
    expect(screen.queryByText(/skip/i)?.textContent ?? '').toMatch(/No skipping/)
    const st = useSpindle.getState()
    const recId = st.records[0].id
    expect(st.turntables[0].heldRecordId).toBe(recId)
    expect(st.turntables[0].recordId).toBeNull()
    // lid closed: the record can't go on yet
    expect(st.dropOnPlatter('deck-1')).toBe(false)
    await act(async () => st.setLid('deck-1', true))
    await act(async () => void useSpindle.getState().dropOnPlatter('deck-1'))
    expect(useSpindle.getState().turntables[0].recordId).toBe(recId)
    expect(useSpindle.getState().turntables[0].heldRecordId).toBeNull()

    await act(async () => screen.getByText('+ Add a turntable').click())
    await act(async () => screen.getByText('Add turntable').click())
    expect(useSpindle.getState().turntables.length).toBe(2)
  })
})
