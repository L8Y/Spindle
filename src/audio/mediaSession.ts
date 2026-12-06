import { useEffect } from 'react'
import { useSpindle } from '../store'
import { allDecks, deck, type DeckEngine } from './engine'
import { blobUrl } from '../lib/db'
import { loadImage } from '../room/vinyl3d'
import { sleeveCanvas } from '../room/textures'
import type { VinylRecord } from '../types'

/**
 * The record on the turntable shows up where the phone or browser shows what's playing:
 * the lock screen, the notification shade, headphone and keyboard media keys.
 * Play and pause work from there. There is no next, previous or seek, because Spindle
 * has no skipping: you move through a song with the tonearm.
 */

type Action = MediaSessionAction

const NO_SKIPPING: Action[] = ['nexttrack', 'previoustrack', 'seekforward', 'seekbackward', 'seekto', 'skipad']

/** the deck the controls speak for: the one playing, else the one you started last that still has a record */
export function currentDeck(): { id: string; eng: DeckEngine; rec: VinylRecord } | undefined {
  const st = useSpindle.getState()
  let best: { id: string; eng: DeckEngine; rec: VinylRecord; score: number } | undefined
  for (const t of st.turntables) {
    const rec = st.records.find((r) => r.id === t.recordId)
    if (!rec) continue
    const eng = deck(t.id)
    const score = (eng.playing ? 1e15 : 0) + eng.startedAt + (t.id === st.activeTurntableId ? 1 : 0)
    if (!best || score > best.score) best = { id: t.id, eng, rec, score }
  }
  return best
}

/** a square picture of the sleeve: the cover if there is one, else the printed jacket */
async function artworkFor(rec: VinylRecord): Promise<string | undefined> {
  try {
    const url = rec.coverKey ? await blobUrl(rec.coverKey) : undefined
    const cover = url ? await loadImage(url) : undefined
    const image = sleeveCanvas(rec, cover).image as HTMLCanvasElement
    return image.toDataURL('image/png')
  } catch {
    return undefined
  }
}

function safely(fn: () => void) {
  try {
    fn()
  } catch {
    /* this browser doesn't know that action or value */
  }
}

/** keep the phone's and browser's media controls in step with the turntables */
export function useMediaSession() {
  useEffect(() => {
    const ms = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined
    if (!ms || typeof MediaMetadata === 'undefined') return

    for (const a of NO_SKIPPING) safely(() => ms.setActionHandler(a, null))
    safely(() =>
      ms.setActionHandler('play', () => {
        const cur = currentDeck()
        if (cur) cur.eng.start()
      }),
    )
    safely(() =>
      ms.setActionHandler('pause', () => {
        allDecks().forEach((d) => d.pauseInPlace())
      }),
    )
    safely(() =>
      ms.setActionHandler('stop', () => {
        allDecks().forEach((d) => d.stop())
      }),
    )

    let shownRec = ''
    let shownArt = ''
    let token = 0
    const sync = () => {
      const cur = currentDeck()
      if (!cur) {
        if (shownRec) {
          ms.metadata = null
          ms.playbackState = 'none'
          shownRec = ''
        }
        return
      }
      const { eng, rec, id: cur_id } = cur
      // the song under the needle is the title; the record and its side are the album
      const now = eng.current
      const side = useSpindle.getState().turntables.find((x) => x.id === cur_id)?.side ?? 'A'
      const song = now && now.track.title !== rec.title ? now.track.title : rec.title
      const key = `${rec.id}|${rec.title}|${rec.artist}|${rec.coverKey}|${rec.color}|${song}|${side}`
      if (key !== shownRec) {
        shownRec = key
        const mine = ++token
        const album = rec.sides.B.length ? `${rec.title} · Side ${side}` : rec.title
        const base = { title: song, artist: rec.artist || 'Unknown artist', album }
        ms.metadata = new MediaMetadata(base)
        void artworkFor(rec).then((src) => {
          if (mine !== token || !src || src === shownArt) return
          shownArt = src
          ms.metadata = new MediaMetadata({ ...base, artwork: [{ src, sizes: '512x512', type: 'image/png' }] })
        })
      }
      const playing = eng.playing
      ms.playbackState = playing ? 'playing' : 'paused'
      const duration = eng.duration
      if (duration > 0 && Number.isFinite(duration)) {
        const rate = Math.max(0.0625, eng.speed * eng.platter)
        safely(() =>
          ms.setPositionState({
            duration,
            playbackRate: playing ? rate : eng.speed,
            position: Math.min(duration, eng.progress * duration),
          }),
        )
      }
    }
    sync()
    const timer = setInterval(sync, 1000)
    const off = useSpindle.subscribe(sync)
    return () => {
      clearInterval(timer)
      off()
    }
  }, [])
}
