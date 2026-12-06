import { useEffect, useMemo, useState } from 'react'
import { groupOf, onWall, useLibrary, type LibSong } from '../library/libraryStore'
import { canPickFolder, pickFolder, pickSongs, type PickedFile } from '../library/pick'
import { useSpindle } from '../store'
import { SLOTS } from '../lib/sides'

/** the button beside the account button: the guest's own music */
export function LibraryButton() {
  const count = useLibrary((s) => s.songs.length)
  return (
    <button
      className="account-btn library-btn"
      onClick={() => useLibrary.getState().setOpen(true)}
      aria-label={count ? `Your music, ${count} songs` : 'Your music: play songs from this device'}
    >
      <span className="account-face" aria-hidden>
        ♫
      </span>
      <span className="account-label">My music</span>
    </button>
  )
}

const mins = (s: number) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '')

export function LibrarySheet() {
  const open = useLibrary((s) => s.open)
  const busy = useLibrary((s) => s.busy)
  const songs = useLibrary((s) => s.songs)
  const auto = useLibrary((s) => s.auto)
  const records = useSpindle((s) => s.records)
  const [picked, setPicked] = useState<string[]>([])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && useLibrary.getState().setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  const groups = useMemo(() => {
    const m = new Map<string, LibSong[]>()
    for (const s of songs) m.set(groupOf(s), [...(m.get(groupOf(s)) ?? []), s])
    for (const list of m.values()) list.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }))
    return [...m.entries()]
  }, [songs])
  if (!open) return null
  const loose = songs.filter((s) => !onWall(s, records)).length
  const take = async (get: () => Promise<PickedFile[] | null>) => {
    const files = await get()
    if (files) await useLibrary.getState().addFiles(files)
  }
  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= SLOTS ? p : [...p, id]))
  const close = () => useLibrary.getState().setOpen(false)
  return (
    <div className="sheet-backdrop" onClick={close}>
      <aside className="panel cloud-sheet library-sheet" aria-label="Your music" onClick={(e) => e.stopPropagation()}>
        <header className="panel-head">
          <h2>Your music</h2>
          <button className="btn small ghost" onClick={close}>
            Close
          </button>
        </header>
        <div className="panel-body">
          {!songs.length && (
            <p className="note">
              Point Spindle at the music on this device. Your songs stay in this browser and nothing is uploaded.
            </p>
          )}
          <div className="share-row">
            {canPickFolder() && (
              <button className="btn primary" disabled={!!busy} onClick={() => void take(pickFolder)}>
                Pick a music folder
              </button>
            )}
            <button className={`btn ${canPickFolder() ? '' : 'primary'}`} disabled={!!busy} onClick={() => void take(pickSongs)}>
              Pick songs
            </button>
          </div>
          <fieldset className="lib-mode">
            <legend>New songs</legend>
            <label>
              <input type="radio" name="lib-mode" checked={auto} onChange={() => useLibrary.getState().setAuto(true)} />
              <span>
                <b>Put them on the wall by themselves</b>
                <small>Grouped into records by album or folder, with their cover art.</small>
              </span>
            </label>
            <label>
              <input type="radio" name="lib-mode" checked={!auto} onChange={() => useLibrary.getState().setAuto(false)} />
              <span>
                <b>I’ll press them by hand</b>
                <small>Pick songs below and make your own record at the pressing table.</small>
              </span>
            </label>
          </fieldset>
          {busy && (
            <p className="cloud-busy" role="status">
              <span className="spin-dot" aria-hidden /> {busy}
            </p>
          )}
          {!!songs.length && (
            <>
              <p className="note" data-testid="lib-summary">
                {songs.length} {songs.length === 1 ? 'song' : 'songs'}, {songs.length - loose} on the wall.
              </p>
              <div className="share-row">
                {!!loose && (
                  <button className="btn" disabled={!!busy} onClick={() => void useLibrary.getState().fillWall()}>
                    Put the other {loose} on the wall
                  </button>
                )}
                <button
                  className="btn primary"
                  disabled={!picked.length || !!busy}
                  onClick={() => void useLibrary.getState().pressByHand(picked).then(() => setPicked([]))}
                >
                  {picked.length ? `Press ${picked.length} by hand` : 'Tick songs to press by hand'}
                </button>
              </div>
              <p className="fine">A record holds {SLOTS} songs, four a side.</p>
              {groups.map(([name, list]) => (
                <section key={name} className="lib-group">
                  <h3 className="sheet-h">{name}</h3>
                  <ul className="pl-records">
                    {list.map((s) => (
                      <li key={s.id}>
                        <label className="lib-song">
                          <input
                            type="checkbox"
                            checked={picked.includes(s.id)}
                            disabled={!picked.includes(s.id) && picked.length >= SLOTS}
                            onChange={() => toggle(s.id)}
                          />
                          <span className="pl-title">
                            {s.title}
                            <small>
                              {[s.artist, mins(s.duration), onWall(s, records) ? 'on the wall' : ''].filter(Boolean).join(' · ')}
                            </small>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </>
          )}
        </div>
      </aside>
    </div>
  )
}
