// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useSpindle } from '../store'
import { memoryApi, memoryWorld } from '../cloud/memoryApi'
import { NOT_INVITED } from '../cloud/api'
import { initCloud, resetCloud, useCloud } from '../cloud/cloudStore'
import { CloudSheet } from '../hud/CloudSheet'

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))))

async function signIn(email: string) {
  await act(() => useCloud.getState().sendLink(email))
  await act(() => useCloud.getState().verifyCode('123456'))
  await settle()
}

describe('invite-only sign-in', () => {
  afterEach(cleanup)

  it('turns away strangers, and lets in whoever the admin invites', async () => {
    const world = memoryWorld()
    world.inviteList = new Set(['you@example.com'])
    window.history.replaceState(null, '', '/Spindle/')
    useSpindle.setState({ records: [] })

    // the person who runs Spindle signs in and is the admin
    resetCloud()
    await act(() => initCloud(memoryApi(world)))
    await signIn('you@example.com')
    expect(useCloud.getState().status).toBe('signed-in')
    world.admins.add(useCloud.getState().user!.id)
    await act(() => useCloud.getState().signOut())
    await settle()

    // a stranger can't get a sign-in link
    resetCloud()
    await act(() => initCloud(memoryApi(world)))
    await act(() => useCloud.getState().sendLink('stranger@example.com'))
    expect(useCloud.getState().linkSentTo).toBeNull()
    expect(useCloud.getState().error).toBe(NOT_INVITED)

    // the admin invites Ravi from the account sheet
    resetCloud()
    await act(() => initCloud(memoryApi(world)))
    await signIn('you@example.com')
    expect(useCloud.getState().admin).toBe(true)
    useCloud.getState().setOpen(true)
    render(<CloudSheet />)
    const list = screen.getByTestId('invite-list')
    fireEvent.change(list.querySelector('input')!, { target: { value: 'Ravi@Example.com' } })
    await act(async () => fireEvent.click(screen.getByText('Invite')))
    await settle()
    expect(world.inviteList.has('ravi@example.com')).toBe(true)
    expect(list.textContent).toContain('ravi@example.com')
    expect(screen.getByText(/Tell ravi on WhatsApp/i)).toBeTruthy()
    cleanup()
    await act(() => useCloud.getState().signOut())
    await settle()

    // now Ravi gets in, and he isn't an admin
    resetCloud()
    await act(() => initCloud(memoryApi(world)))
    await signIn('ravi@example.com')
    expect(useCloud.getState().status).toBe('signed-in')
    expect(useCloud.getState().admin).toBe(false)
    useCloud.getState().setOpen(true)
    render(<CloudSheet />)
    expect(screen.queryByTestId('invite-list')).toBeNull()
  })
})
