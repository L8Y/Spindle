// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  ;(globalThis as Record<string, unknown>).requestAnimationFrame ??= () => 0
})

import { deck } from '../audio/engine'

/** a deck with Web Audio wiring left out, which jsdom doesn't have */
function quietDeck(id: string) {
  const eng = deck(id)
  ;(eng as unknown as { wire: () => void }).wire = () => {}
  return eng
}

describe('pressing Start before the sound has loaded', () => {
  it('keeps the deck going once the sound arrives', () => {
    const eng = quietDeck('early-start')
    eng.recordId = 'rec-1'
    eng.start()
    eng.load('rec-1', 'rec-1:A', [{ title: 'One', duration: 10, url: 'blob:sound' }])
    expect(eng.motorOn).toBe(true)
  })
  it('does not start a deck nobody started', () => {
    const eng = quietDeck('no-start')
    eng.recordId = 'rec-2'
    eng.load('rec-2', 'rec-2:A', [{ title: 'One', duration: 10, url: 'blob:sound' }])
    expect(eng.motorOn).toBe(false)
  })
})
