import { describe, expect, it } from 'vitest'
import { readableInk, suggestCovers } from '../lib/covers'

describe('cover suggestions', () => {
  it('offers six different styles, the first in the record’s own colours', () => {
    const ideas = suggestCovers('First Light', 'The Spindle House Band', '#151517', '#c9a227')
    expect(ideas).toHaveLength(6)
    expect(new Set(ideas.map((d) => d.style)).size).toBe(6)
    expect(ideas[0].bg).toBe('#151517')
    expect(ideas[0].fg).toBe('#c9a227')
    expect(ideas.every((d) => d.title === 'First Light')).toBe(true)
  })

  it('suggests the same covers for the same song every time', () => {
    const a = suggestCovers('Song', 'Me', '#6d1220', '#f1d3b3')
    const b = suggestCovers('Song', 'Me', '#6d1220', '#f1d3b3')
    expect(a).toEqual(b)
  })

  it('picks lettering that reads on the background', () => {
    expect(readableInk('#151517')).toBe('#f6ecd8')
    expect(readableInk('#f2e3c6')).toBe('#1b1410')
  })
})
