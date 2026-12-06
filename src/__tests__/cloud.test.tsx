// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useSpindle } from '../store'
import { getBlob, putBlob } from '../lib/db'
import { memoryApi, memoryWorld } from '../cloud/memoryApi'
import { initCloud, resetCloud, useCloud } from '../cloud/cloudStore'
import { CloudSheet } from '../hud/CloudSheet'
import type { VinylRecord } from '../types'

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))))

const pressed = (id: string, title: string): VinylRecord => ({
  id,
  title,
  artist: 'Asha',
  color: '#141a3f',
  accent: '#f2a516',
  finish: 'solid',
  sides: { A: [{ id: 'a1', title: 'Saffron Road', audioKey: `audio:${id}:a1`, duration: 180 }], B: [] },
  dust: 0,
  pressedAt: Date.now(),
  plays: 0,
})

describe('online mode', () => {
  afterEach(cleanup)

  it('stays a guest with nothing sent anywhere when the site has no backend', async () => {
    resetCloud()
    await initCloud(null)
    expect(useCloud.getState().status).toBe('off')
    useCloud.getState().setOpen(true)
    render(<CloudSheet />)
    expect(screen.getByText(/Online accounts aren’t switched on for this site yet/)).toBeTruthy()
  })

  it('keeps records online and shares a playlist by link with a friend', async () => {
    const world = memoryWorld()
    window.history.replaceState(null, '', '/Spindle/')

    // Asha signs in with the emailed code, and her pressing goes online
    resetCloud()
    useSpindle.setState({ records: [] })
    await act(() => initCloud(memoryApi(world)))
    expect(useCloud.getState().status).toBe('guest')
    await putBlob('audio:rec-1:a1', new Blob(['song'], { type: 'audio/mpeg' }))
    useSpindle.getState().addRecord(pressed('rec-1', 'Truck Stop Tapes'))
    await act(() => useCloud.getState().sendLink('asha@example.com'))
    expect(useCloud.getState().linkSentTo).toBe('asha@example.com')
    await act(() => useCloud.getState().verifyCode('123456'))
    await settle()
    expect(useCloud.getState().status).toBe('signed-in')
    expect(world.records.get('rec-1')?.title).toBe('Truck Stop Tapes')
    const ashaId = useCloud.getState().user!.id
    expect(world.files.has(`${ashaId}/rec-1/a1`)).toBe(true)
    expect(useSpindle.getState().records[0].cloud?.mine).toBe(true)

    // she starts a playlist, puts the record on it, and makes a share link
    await act(() => useCloud.getState().createPlaylist('Truck stop mix'))
    const pl = useCloud.getState().playlists[0]
    await act(() => useCloud.getState().addToPlaylist(pl.id, 'rec-1'))
    expect(useCloud.getState().playlists[0].records.map((r) => r.id)).toEqual(['rec-1'])
    const link = await useCloud.getState().shareLink(pl.id)
    expect(link).toMatch(/\/Spindle\/\?join=\w+/)

    // Bala opens the link in his own browser, as a guest
    resetCloud()
    useSpindle.setState({ records: [] })
    window.history.replaceState(null, '', new URL(link!).pathname + new URL(link!).search)
    await act(() => initCloud(memoryApi(world)))
    const st = useCloud.getState()
    expect(st.open).toBe(true)
    expect(st.invite).toMatchObject({ name: 'Truck stop mix', ownerName: 'asha', records: 1 })
    render(<CloudSheet />)
    expect(screen.getByTestId('join-card').textContent).toContain('Sign in below to join it')
    // nothing of Asha's is readable before he joins
    expect(useSpindle.getState().records).toHaveLength(0)

    fireEvent.click(screen.getByText('First time, or forgot your password?'))
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'bala@example.com' } })
    await act(async () => fireEvent.click(screen.getByText('Email me a code')))
    fireEvent.change(screen.getByLabelText('Code from the email'), { target: { value: '123456' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sign in' })))
    await settle()
    expect(useCloud.getState().status).toBe('signed-in')
    await act(async () => fireEvent.click(screen.getByText('Join the playlist')))
    await settle()
    // he can choose a password now or later
    expect(screen.getByTestId('choose-password')).toBeTruthy()
    fireEvent.click(screen.getByText('Skip for now'))

    // her record is on his wall, marked as hers, and its song comes down when played
    const got = useSpindle.getState().records.find((r) => r.id === 'rec-1')
    expect(got?.cloud).toMatchObject({ mine: false, ownerName: 'asha', pulled: true })
    const blob = await getBlob(got!.sides.A[0].audioKey)
    expect(await blob?.text()).toBe('song')
    expect(window.location.search).toBe('')
    expect(screen.getByText('Truck stop mix')).toBeTruthy()
    expect(screen.getByText(/from asha/)).toBeTruthy()

    // he can't put her record on another playlist of his
    await act(() => useCloud.getState().createPlaylist('Bala’s'))
    const his = useCloud.getState().playlists.find((p) => p.name === 'Bala’s')!
    await act(() => useCloud.getState().addToPlaylist(his.id, 'rec-1'))
    expect(useCloud.getState().playlists.find((p) => p.id === his.id)?.records).toHaveLength(0)

    // leaving takes her record off his wall; signing out leaves nothing of hers behind
    await act(() => useCloud.getState().leavePlaylist(pl.id))
    expect(useSpindle.getState().records.find((r) => r.id === 'rec-1')).toBeUndefined()
    await act(() => useCloud.getState().signOut())
    await settle()
    expect(useCloud.getState().status).toBe('guest')
  })
})
