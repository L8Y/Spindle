// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useSpindle } from '../store'
import { memoryApi, memoryWorld } from '../cloud/memoryApi'
import { initCloud, resetCloud, useCloud } from '../cloud/cloudStore'
import { Welcome } from '../hud/Welcome'
import { Tour } from '../hud/Tour'
import { useWelcome } from '../hud/welcomeStore'
import { player, useRoom } from '../room/roomStore'

const settle = (ms = 30) => act(async () => void (await new Promise((r) => setTimeout(r, ms))))

const fresh = async (online = true) => {
  const world = memoryWorld()
  world.inviteList = new Set(['you@example.com'])
  window.history.replaceState(null, '', '/Spindle/')
  useSpindle.setState({ records: [] })
  useWelcome.setState({ open: true, side: 'cover', tour: null })
  resetCloud()
  if (online) await act(() => initCloud(memoryApi(world)))
  else useCloud.setState({ status: 'off' })
  render(
    <>
      <Tour />
      <Welcome />
    </>,
  )
}

describe('first page', () => {
  afterEach(() => {
    cleanup()
    localStorage.clear()
  })

  it('opens on a record sleeve, and its back signs you in', async () => {
    await fresh()
    expect(screen.getByTestId('welcome-cover')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByTestId('welcome-back')).toBeTruthy()
    fireEvent.click(screen.getByText('First time, or forgot your password?'))
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'you@example.com' } })
    await act(async () => fireEvent.click(screen.getByText('Email me a code')))
    fireEvent.change(screen.getByLabelText('Code from the email'), { target: { value: '123456' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sign in' })))
    await settle()
    // right after the code: choose a password, still on the sleeve
    expect(screen.getByTestId('choose-password')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'turntable-42' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save password' })))
    await settle()
    expect(useWelcome.getState().open).toBe(false)
    expect(screen.queryByTestId('welcome-back')).toBeNull()
    // signed-in people get no tour
    expect(screen.queryByTestId('tour')).toBeNull()
  })

  it('lets a guest in with a tour of the four stations, once', async () => {
    await fresh()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Continue as guest' })))
    await settle(500)
    expect(screen.queryByTestId('welcome-cover')).toBeNull()
    const tour = screen.getByTestId('tour')
    expect(tour.textContent).toContain('1 of 6')
    const stood: string[] = []
    for (let i = 0; i < 5; i++) {
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      await settle()
      stood.push(`${player.x.toFixed(2)},${player.z.toFixed(2)}`)
    }
    expect(screen.getByTestId('tour').textContent).toContain('6 of 6')
    // a different spot for each of the four stations
    expect(new Set(stood.slice(0, 4)).size).toBe(4)
    expect(useRoom.getState().mode).toBe('walk')
    fireEvent.click(screen.getByRole('button', { name: 'Start playing' }))
    expect(screen.queryByTestId('tour')).toBeNull()
    expect(screen.queryByText(/skip/i)).toBeNull()

    // next visit: the sleeve again, but no second tour
    cleanup()
    await fresh()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Continue as guest' })))
    await settle(500)
    expect(screen.queryByTestId('tour')).toBeNull()
  })

  it('offers only the guest way in when the site has no accounts', async () => {
    await fresh(false)
    expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Continue as guest' }))
    await settle(500)
    fireEvent.click(screen.getByRole('button', { name: 'End tour' }))
    expect(useWelcome.getState().tour).toBeNull()
  })
})
