// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useSpindle } from '../store'
import { memoryApi, memoryWorld } from '../cloud/memoryApi'
import { initCloud, resetCloud, useCloud } from '../cloud/cloudStore'
import { CloudSheet } from '../hud/CloudSheet'

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))))

async function signIn(email: string) {
  await act(() => useCloud.getState().sendLink(email))
  await act(() => useCloud.getState().verifyCode('123456'))
  if (useCloud.getState().choosePassword) act(() => useCloud.getState().skipPassword())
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
    expect(useCloud.getState().notInvited).toBe('stranger@example.com')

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

  it('lets someone ask to join, and the admin lets them in or turns them down', async () => {
    const world = memoryWorld()
    world.inviteList = new Set(['you@example.com'])
    window.history.replaceState(null, '', '/Spindle/')
    useSpindle.setState({ records: [] })
    resetCloud()
    await act(() => initCloud(memoryApi(world)))
    await signIn('you@example.com')
    world.admins.add(useCloud.getState().user!.id)
    await act(() => useCloud.getState().signOut())
    await settle()

    // Meera tries to sign in, isn't on the list, and asks to join
    resetCloud()
    await act(() => initCloud(memoryApi(world)))
    useCloud.getState().setOpen(true)
    render(<CloudSheet />)
    fireEvent.click(screen.getByText('First time, or forgot your password?'))
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'meera@example.com' } })
    await act(async () => fireEvent.click(screen.getByText('Email me a code')))
    await settle()
    expect(screen.getByTestId('ask-to-join').textContent).toContain('meera@example.com')
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Meera' } })
    fireEvent.change(screen.getByLabelText('A note (optional)'), { target: { value: 'Asha’s sister' } })
    await act(async () => fireEvent.click(screen.getByText('Ask to join')))
    await settle()
    expect(screen.getByTestId('request-sent').textContent).toContain('meera@example.com')
    // a pest asks too
    await act(() => memoryApi(world).requestAccess('pest@example.com', 'Pest', 'let me in'))
    cleanup()

    // the admin sees both, lets Meera in and turns the pest down
    resetCloud()
    await act(() => initCloud(memoryApi(world)))
    await signIn('you@example.com')
    await settle()
    expect(useCloud.getState().requests.map((r) => r.email).sort()).toEqual(['meera@example.com', 'pest@example.com'])
    useCloud.getState().setOpen(true)
    render(<CloudSheet />)
    const requests = screen.getByTestId('requests')
    expect(requests.textContent).toContain('Asha’s sister')
    const rows = requests.querySelectorAll('li')
    const meera = [...rows].find((li) => li.textContent?.includes('meera@example.com'))!
    await act(async () => fireEvent.click(meera.querySelector('button')!))
    await settle()
    expect(world.inviteList.has('meera@example.com')).toBe(true)
    expect(requests.textContent).toContain('meera@example.com can sign in now')
    await act(() => useCloud.getState().declineRequest('pest@example.com'))
    expect(useCloud.getState().requests).toHaveLength(0)
    cleanup()
    await act(() => useCloud.getState().signOut())
    await settle()

    // Meera gets in; the pest asking again changes nothing
    resetCloud()
    await act(() => initCloud(memoryApi(world)))
    await signIn('meera@example.com')
    expect(useCloud.getState().status).toBe('signed-in')
    await act(() => memoryApi(world).requestAccess('pest@example.com', 'Pest', 'please'))
    expect(world.inviteList.has('pest@example.com')).toBe(false)
    expect(world.requests.get('pest@example.com')?.declined).toBe(true)
  })
})
