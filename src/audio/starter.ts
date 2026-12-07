// Five free songs every room starts with, so a guest has records to play before pressing their own.
// All by Kevin MacLeod (incompetech.com), licensed under Creative Commons: By Attribution 4.0.
// The files are served with the site from public/starter; see public/starter/CREDITS.txt.
import type { VinylFinish, VinylRecord } from '../types'
import { putBlob } from '../lib/db'

export const STARTER_ARTIST = 'Kevin MacLeod'
export const STARTER_LICENCE = 'Creative Commons: By Attribution 4.0'
export const STARTER_LICENCE_URL = 'http://creativecommons.org/licenses/by/4.0/'
export const STARTER_CREDIT = `Kevin MacLeod (incompetech.com) · Licensed under ${STARTER_LICENCE}`

interface StarterSong {
  slug: string
  title: string
  /** seconds */
  duration: number
  color: string
  accent: string
  finish: VinylFinish
}

export const STARTER_SONGS: StarterSong[] = [
  { slug: 'cloud-dancer', title: 'Cloud Dancer', duration: 219.9, color: '#2a6f97', accent: '#f4d35e', finish: 'translucent' },
  { slug: 'skye-cuillin', title: 'Skye Cuillin', duration: 193.5, color: '#386641', accent: '#a7c957', finish: 'marble' },
  { slug: 'hillbilly-swing', title: 'Hillbilly Swing', duration: 167.2, color: '#bc4749', accent: '#f2cc8f', finish: 'solid' },
  { slug: 'club-seamus', title: 'Club Seamus', duration: 145.8, color: '#1d3557', accent: '#e63946', finish: 'splatter' },
  { slug: 'le-grand-chase', title: 'Le Grand Chase', duration: 100.8, color: '#5f0f40', accent: '#fb8b24', finish: 'marble' },
]

const KEY_PREFIX = 'starter:'
export const isStarterKey = (k: string) => k.startsWith(KEY_PREFIX)
const base = () => import.meta.env.BASE_URL || './'
/** where a starter song's sound lives, served with the site */
export const starterSongUrl = (key: string) => `${base()}starter/${key.slice(KEY_PREFIX.length)}.mp3`

/** the starter records, with their sleeves saved in this browser where the art can be fetched */
export async function pressStarters(now = Date.now()): Promise<VinylRecord[]> {
  return Promise.all(
    STARTER_SONGS.map(async (s, i): Promise<VinylRecord> => {
      const id = `starter-${s.slug}`
      let coverKey: string | undefined
      try {
        const res = await fetch(`${base()}starter/${s.slug}.jpg`)
        if (res.ok) {
          coverKey = `cover:${id}`
          await putBlob(coverKey, await res.blob())
        }
      } catch {
        coverKey = undefined
      }
      return {
        id,
        title: s.title,
        artist: STARTER_ARTIST,
        color: s.color,
        accent: s.accent,
        finish: s.finish,
        coverKey,
        sides: { A: [{ id: 'a1', title: s.title, audioKey: KEY_PREFIX + s.slug, duration: s.duration }], B: [] },
        dust: 0.1 + (i % 3) * 0.1,
        pressedAt: now - i,
        plays: 0,
        starter: true,
        credit: STARTER_CREDIT,
      }
    }),
  )
}
