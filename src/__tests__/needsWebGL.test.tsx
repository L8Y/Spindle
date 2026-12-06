// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { RoomGuard } from '../components/NeedsWebGL'

describe('a browser without 3D graphics', () => {
  it('gets a plain notice instead of a black screen', () => {
    HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext
    render(
      <RoomGuard>
        <div>room</div>
      </RoomGuard>,
    )
    expect(screen.getByText('Spindle needs 3D graphics')).toBeTruthy()
    expect(screen.queryByText('room')).toBeNull()
  })
})
