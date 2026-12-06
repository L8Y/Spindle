// "Your music": songs a guest points Spindle at. Each is kept in this browser once,
// and either goes on the wall by itself (grouped into records by album or folder)
// or waits to be pressed by hand at the pressing table.
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { useSpindle } from '../store'
import { useRoom } from '../room/roomStore'
import { getBlob, putBlob, uid } from '../lib/db'
import { storage } from '../lib/storage'
import { readTags } from '../lib/id3'
import { suggestCovers } from '../lib/covers'
import { PRESETS } from '../room/presets'
import { SLOTS, SLOTS_PER_SIDE } from '../lib/sides'
import type { Track, VinylRecord } from '../types'
import { isAudio, isImage, type PickedFile } from './pick'

export interface LibSong {
  id: string
  /** where the song's file is kept in this browser */
  key: string
  /** its place in the folder it came from */
  path: string
  folder: string
  title: string
  artist: string
  album: string
  duration: number
  /** to notice the same file picked twice */
  sig: string
  /** art that came inside the song, or the folder's cover picture */
  artKey?: string
  /** the record it went onto by itself, if it did */
  recordId?: string
  addedAt: number
}

interface LibraryState {
  songs: LibSong[]
  /** new songs go on the wall by themselves (otherwise they wait to be pressed by hand) */
  auto: boolean
  open: boolean
  busy: string | null
  setOpen: (open: boolean) => void
  setAuto: (auto: boolean) => void
  /** keep these songs in this browser, then fill the wall if that's switched on */
  addFiles: (picked: PickedFile[]) => Promise<void>
  /** every song that isn't on a record yet goes onto the wall, grouped by album or folder */
  fillWall: () => Promise<number>
  /** carry chosen songs to the pressing table */
  pressByHand: (ids: string[]) => Promise<void>
}

/** keys this store owns; deleting a record leaves them be */
export const LIB_PREFIX = 'lib'
export const isLibraryKey = (k: string) => k.startsWith('lib:') || k.startsWith('lib-art:')

const baseName = (p: string) => p.split('/').pop() ?? p
const folderOf = (p: string) => p.split('/').slice(0, -1).join('/')
const tidy = (name: string) => name.replace(/\.[^.]+$/, '').replace(/^\d{1,3}[\s._-]+/, '').replace(/[_]+/g, ' ').trim()
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

function durationOf(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob)
    const a = new Audio()
    const done = (n: number) => {
      clearTimeout(t)
      URL.revokeObjectURL(url)
      resolve(Number.isFinite(n) ? n : 0)
    }
    const t = setTimeout(() => done(0), 4000)
    a.preload = 'metadata'
    a.addEventListener('loadedmetadata', () => done(a.duration))
    a.addEventListener('error', () => done(0))
    a.src = url
  })
}

/** which record a song belongs on: its album, else its folder, else the singles */
export function groupOf(s: LibSong) {
  if (s.album) return `${s.album}`
  const f = baseName(s.folder)
  return f || 'Singles'
}

export function onWall(s: LibSong, records: VinylRecord[]) {
  return !!s.recordId && records.some((r) => r.id === s.recordId)
}

export const useLibrary = create<LibraryState>()(
  persist(
    (set, get) => ({
      songs: [],
      auto: true,
      open: false,
      busy: null,
      setOpen: (open) => set({ open }),
      setAuto: (auto) => set({ auto }),

      async addFiles(picked) {
        const toast = useSpindle.getState().toast
        const known = new Set(get().songs.map((s) => s.sig))
        const audio = picked.filter((p) => isAudio(p.file))
        const images = picked.filter((p) => isImage(p.file) && !isAudio(p.file))
        // a folder's cover picture: cover.jpg / folder.jpg / front.jpg, else any picture in it
        const folderArt = new Map<string, PickedFile>()
        for (const im of images) {
          const f = folderOf(im.path)
          const best = /^(cover|folder|front|album|albumart)/i.test(baseName(im.path))
          if (best || !folderArt.has(f)) folderArt.set(f, im)
        }
        const savedArt = new Map<string, string>()
        const fresh = audio.filter((p) => !known.has(`${p.path}|${p.file.size}`))
        if (!fresh.length) {
          toast(audio.length ? 'Those songs are already in your music.' : 'No song files in there. Try mp3, m4a, wav, ogg or flac.')
          return
        }
        let added = 0
        try {
          for (const p of fresh) {
            set({ busy: `Adding your music… ${added + 1} of ${fresh.length}` })
            const id = uid()
            const key = `lib:${id}`
            const tags = await readTags(p.file).catch(() => ({}) as Awaited<ReturnType<typeof readTags>>)
            await putBlob(key, p.file)
            let artKey: string | undefined
            if (tags.cover) {
              artKey = `lib-art:${id}`
              await putBlob(artKey, tags.cover)
            } else {
              const folder = folderOf(p.path)
              const im = folderArt.get(folder)
              if (im) {
                if (!savedArt.has(folder)) {
                  const k = `lib-art:${uid()}`
                  await putBlob(k, im.file)
                  savedArt.set(folder, k)
                }
                artKey = savedArt.get(folder)
              }
            }
            const song: LibSong = {
              id,
              key,
              path: p.path,
              folder: folderOf(p.path),
              title: tags.title || tidy(baseName(p.path)) || 'Untitled',
              artist: tags.artist || '',
              album: tags.album || '',
              duration: await durationOf(p.file),
              sig: `${p.path}|${p.file.size}`,
              artKey,
              addedAt: Date.now(),
            }
            set((s) => ({ songs: [...s.songs, song] }))
            added++
          }
        } catch (e) {
          console.error('Spindle could not keep a song', e)
          toast(
            added
              ? `This browser ran out of room after ${added} songs. Those are in; try fewer at a time.`
              : 'This browser wouldn’t keep those songs. It may be out of room, or in private browsing.',
          )
        } finally {
          set({ busy: null })
        }
        if (!added) return
        if (get().auto) {
          const n = await get().fillWall()
          toast(`${added} ${added === 1 ? 'song' : 'songs'} added, as ${n} ${n === 1 ? 'record' : 'records'} on the wall.`)
        } else toast(`${added} ${added === 1 ? 'song is' : 'songs are'} in your music. Pick some to press by hand.`)
      },

      async fillWall() {
        const records = useSpindle.getState().records
        const loose = get().songs.filter((s) => !onWall(s, records))
        if (!loose.length) return 0
        const groups = new Map<string, LibSong[]>()
        for (const s of loose) {
          const g = groupOf(s)
          groups.set(g, [...(groups.get(g) ?? []), s])
        }
        let made = 0
        const placed = new Map<string, string>()
        const now = Date.now()
        for (const [name, list] of groups) {
          list.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }))
          const parts = Math.ceil(list.length / SLOTS)
          for (let part = 0; part < parts; part++) {
            set({ busy: `Pressing your records… ${made + 1}` })
            const chunk = list.slice(part * SLOTS, (part + 1) * SLOTS)
            const id = uid()
            const title = (parts > 1 ? `${name} · ${part + 1}` : name).slice(0, 80)
            const artists = [...new Set(chunk.map((s) => s.artist).filter(Boolean))]
            const artist = artists.length === 1 ? artists[0] : artists.length ? 'Various artists' : 'Unknown artist'
            const look = PRESETS[hash(title) % PRESETS.length]
            const track = (s: LibSong, i: number, side: 'a' | 'b'): Track => ({
              id: `${side}${i + 1}`,
              title: s.title,
              audioKey: s.key,
              duration: s.duration,
            })
            let coverKey = chunk.find((s) => s.artKey)?.artKey
            if (!coverKey) {
              try {
                const { renderCover } = await import('../hud/CoverDesigner')
                const ideas = suggestCovers(title, artist, look.color, look.accent)
                // a cover that won't draw shouldn't hold the whole folder up
                const blob = await Promise.race([
                  renderCover(ideas[hash(name) % ideas.length]),
                  new Promise<never>((_, no) => setTimeout(() => no(new Error('cover took too long')), 6000)),
                ])
                coverKey = `cover:${id}`
                await putBlob(coverKey, blob)
              } catch {
                coverKey = undefined
              }
            }
            useSpindle.getState().addRecord({
              id,
              title,
              artist,
              color: look.color,
              accent: look.accent,
              finish: look.finish,
              coverKey,
              sides: {
                A: chunk.slice(0, SLOTS_PER_SIDE).map((s, i) => track(s, i, 'a')),
                B: chunk.slice(SLOTS_PER_SIDE).map((s, i) => track(s, i, 'b')),
              },
              dust: 0,
              // keep the folder's order on the wall: first group first
              pressedAt: now - made,
              plays: 0,
            })
            for (const s of chunk) placed.set(s.id, id)
            made++
          }
        }
        set((st) => ({ busy: null, songs: st.songs.map((s) => (placed.has(s.id) ? { ...s, recordId: placed.get(s.id) } : s)) }))
        return made
      },

      async pressByHand(ids) {
        const chosen = get().songs.filter((s) => ids.includes(s.id)).slice(0, SLOTS)
        const files: File[] = []
        for (const s of chosen) {
          const blob = await getBlob(s.key)
          if (!blob) continue
          const ext = baseName(s.path).match(/\.[^.]+$/)?.[0] ?? '.mp3'
          files.push(new File([blob], `${s.title}${ext}`, { type: blob.type || 'audio/mpeg' }))
        }
        if (!files.length) return useSpindle.getState().toast('Those songs aren’t in this browser any more. Add them again.')
        const { addSongsToPress } = await import('../hud/PressPanel')
        await addSongsToPress(files, 'A')
        set({ open: false })
        useRoom.getState().go('press')
      },
    }),
    {
      name: 'spindle-library',
      storage: createJSONStorage(() => ({
        getItem: (k) => storage().getItem(k),
        setItem: (k, v) => storage().setItem(k, v),
        removeItem: (k) => storage().removeItem(k),
      })),
      partialize: (s) => ({ songs: s.songs, auto: s.auto }),
      version: 1,
    },
  ),
)
