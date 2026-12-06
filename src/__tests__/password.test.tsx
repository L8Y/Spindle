// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useSpindle } from '../store'
import { memoryApi, memoryWorld } from '../cloud/memoryApi'
import { initCloud, resetCloud, useCloud } from '../cloud/cloudStore'
import { CloudSheet } from '../hud/CloudSheet'

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))))

describe('password sign-in', () => {
  afterEach(cleanup)

  it('signs in by email once, sets a password, then signs in with it', async () => {
    const world = memoryWorld()
    world.inviteList = new Set(['you@example.com'])
    window.history.replaceState(null, '', '/Spindle/')
    useSpindle.setState({ records: [] })
    resetCloud()
    await act(() => initCloud(memoryApi(world)))

    // no password yet: the email link is the way in
    await act(() => useCloud.getState().signInWithPassword('you@example.com', 'guess-guess'))
    expect(useCloud.getState().status).not.toBe('signed-in')
    expect(useCloud.getState().error).toMatch(/don’t match/)
    await act(() => useCloud.getState().sendLink('you@example.com'))
    await act(() => useCloud.getState().verifyCode('123456'))
    await settle()
    expect(useCloud.getState().status).toBe('signed-in')

    // straight after the code, Spindle asks for a password
    expect(useCloud.getState().choosePassword).toBe(true)
    act(() => useCloud.getState().setOpen(true))
    render(<CloudSheet />)
    const box = await screen.findByLabelText('New password')
    fireEvent.change(box, { target: { value: 'short' } })
    expect((screen.getByRole('button', { name: 'Save password' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(box, { target: { value: 'turntable-42' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save password' }))
    await settle()
    expect(world.passwords.get('you@example.com')).toBe('turntable-42')
    expect(useCloud.getState().error).toBeNull()
    expect(screen.queryByTestId('choose-password')).toBeNull()
    expect(screen.getByTestId('password-form')).toBeTruthy()

    await act(() => useCloud.getState().signOut())
    await settle()
    expect(useCloud.getState().status).not.toBe('signed-in')

    // wrong password, then the right one, through the sign-in form
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'You@Example.com' } })
    fireEvent.change(screen.getByPlaceholderText('Your password'), { target: { value: 'nope-nope' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await settle()
    expect(useCloud.getState().status).not.toBe('signed-in')
    fireEvent.change(screen.getByPlaceholderText('Your password'), { target: { value: 'turntable-42' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await settle()
    expect(useCloud.getState().status).toBe('signed-in')
    expect(useCloud.getState().user?.email).toBe('you@example.com')
  })
})
