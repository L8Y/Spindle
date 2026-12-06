import * as THREE from 'three'
import type { SideId, VinylRecord } from '../types'
import { LABEL_R, LEAD_IN_R, RECORD_R, RUN_OUT_R } from './geometry'
import { hash, readableInk } from '../lib/covers'
import { sideTimeline } from '../lib/sides'

function rng(seed: number) {
  seed = Math.max(1, seed % 2147483646)
  return () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
}

/** cover art, decoded either way the browser allows */
export type CoverImage = HTMLImageElement | ImageBitmap

/** what one face of a record looks like to the light */
export interface RecordFace {
  /** colour: vinyl, grooves, track bands and the printed label */
  map: THREE.Texture
  /** shiny bands between songs, matt paper label (green channel) */
  rough: THREE.Texture
}

const S = 2048
const RS = 512

/** where a point on a side's timeline sits on the disc, in texture pixels from the centre */
function radiusPx(R: number) {
  const k = R / RECORD_R
  return (p: number) => (LEAD_IN_R + (RUN_OUT_R - LEAD_IN_R) * p) * k
}

/** the songs on this side as fractions of its length: where each starts and ends */
function bandsFor(rec: VinylRecord, side: SideId) {
  const tracks = rec.sides?.[side] ?? []
  if (!tracks.length) return { songs: [] as [number, number][], blank: true }
  const known = tracks.every((t) => t.duration > 0)
  const list = known ? tracks : tracks.map(() => ({ duration: 180 }))
  const { starts, total } = sideTimeline(list)
  return {
    songs: list.map((t, i) => [starts[i] / total, (starts[i] + t.duration) / total] as [number, number]),
    blank: false,
  }
}

function fmtTime(s: number) {
  if (!s || !Number.isFinite(s)) return ''
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}

function fit(g: CanvasRenderingContext2D, text: string, max: number) {
  if (g.measureText(text).width <= max) return text
  let t = text
  while (t.length > 1 && g.measureText(t + '…').width > max) t = t.slice(0, -1)
  return t + '…'
}

/**
 * Paints one face of a record: the vinyl and its finish, the smooth lead-in rim, a groove
 * band for every song with a shiny gap between them (spaced by how long each song runs),
 * the run-out with its etched matrix number, and a printed paper label that names the side.
 */
export function makeRecordTexture(rec: VinylRecord, side: SideId = 'A', cover?: CoverImage): RecordFace {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  const C = S / 2
  const R = C - 2
  const seed = hash(rec.id + side)
  const rand = rng(seed)
  const at = radiusPx(R)
  const labelPx = (LABEL_R / RECORD_R) * R
  const { songs, blank } = bandsFor(rec, side)
  const ring = (r: number, style: string, w: number) => {
    g.strokeStyle = style
    g.lineWidth = w
    g.beginPath()
    g.arc(C, C, r, 0, Math.PI * 2)
    g.stroke()
  }

  // --- the vinyl itself
  g.save()
  g.beginPath()
  g.arc(C, C, R, 0, Math.PI * 2)
  g.clip()
  g.fillStyle = rec.color
  g.fillRect(0, 0, S, S)
  if (rec.finish === 'marble') {
    g.filter = 'blur(30px)'
    for (let i = 0; i < 34; i++) {
      g.fillStyle = i % 5 ? rec.accent : '#ffffff'
      g.globalAlpha = 0.2 + rand() * 0.45
      g.beginPath()
      const a = rand() * Math.PI * 2
      const r = rand() * R
      g.ellipse(C + Math.cos(a) * r, C + Math.sin(a) * r, 40 + rand() * 200, 14 + rand() * 60, a + Math.PI / 2, 0, Math.PI * 2)
      g.fill()
    }
    g.filter = 'none'
    g.globalAlpha = 1
  }
  if (rec.finish === 'splatter') {
    for (let i = 0; i < 260; i++) {
      g.fillStyle = i % 3 ? rec.accent : '#ffffff'
      const a = rand() * Math.PI * 2
      const r = rand() * R
      g.beginPath()
      g.arc(C + Math.cos(a) * r, C + Math.sin(a) * r, 3 + rand() * 16, 0, Math.PI * 2)
      g.fill()
    }
  }

  // --- grooves: a fine spiral of ridges inside each song, each song with its own "loudness" texture
  const outer = at(0)
  const inner = at(1)
  const inSong = (r: number) => songs.findIndex(([a, b]) => r <= at(a) + 0.5 && r >= at(b) - 0.5)
  const loud = songs.map(() => 0.6 + rand() * 0.5)
  const step = 1.25
  // a blank side is left smooth, as on a one-sided pressing
  if (!blank) for (let r = inner; r <= outer; r += step) {
    const i = inSong(r)
    if (i < 0) continue
    // quieter and louder passages show as lighter and darker rings, like on a real pressing
    const swell = loud[i] * (0.75 + 0.25 * Math.sin(r * 0.11 + i * 2.3) * Math.sin(r * 0.031 + i))
    const odd = Math.round(r / step) % 2 === 1
    g.strokeStyle = odd ? `rgba(255,255,255,${0.05 + 0.08 * swell})` : `rgba(0,0,0,${0.1 + 0.1 * swell})`
    g.lineWidth = 0.9
    g.beginPath()
    g.arc(C, C, r, 0, Math.PI * 2)
    g.stroke()
  }
  // the quiet bands between songs: smooth, darker, glossy
  for (let i = 0; i < songs.length - 1; i++) {
    const r0 = at(songs[i][1])
    const r1 = at(songs[i + 1][0])
    const mid = (r0 + r1) / 2
    // drawn a little wider than the 2.5 s it lasts, so it reads the way the eye sees it on a real disc
    const w = Math.max(9, Math.abs(r0 - r1))
    ring(mid, 'rgba(0,0,0,0.55)', w)
    ring(mid, 'rgba(255,255,255,0.04)', w * 0.3)
    ring(mid - w / 2, 'rgba(255,255,255,0.16)', 1.2)
    ring(mid + w / 2, 'rgba(255,255,255,0.12)', 1.2)
  }
  // lead-in rim: smooth vinyl with a slight raised bead at the edge
  ring((R + outer) / 2 + 2, 'rgba(0,0,0,0.12)', R - outer - 4)
  ring(R - 3, 'rgba(255,255,255,0.12)', 2)
  // run-out: smooth, a few wide spiral turns and the locked groove by the label
  const runOut = labelPx + 6
  for (let k = 0; k < 4; k++) ring(inner - 10 - k * ((inner - runOut - 40) / 4), 'rgba(0,0,0,0.25)', 1.2)
  ring(runOut + 18, 'rgba(0,0,0,0.45)', 2)
  ring(runOut + 20, 'rgba(255,255,255,0.12)', 1)
  // the matrix number scratched into the run-out
  g.save()
  g.translate(C, C)
  g.rotate(-0.6 + rand() * 0.4)
  g.font = `italic 15px "Courier Prime", "Courier New", monospace`
  g.fillStyle = 'rgba(255,255,255,0.22)'
  const matrix = `SPN-${(seed % 9000) + 1000}-${side}1  ✶`
  const rr = (runOut + inner) / 2 + 8
  let ang = 0
  for (const ch of matrix) {
    g.save()
    g.rotate(ang)
    g.translate(0, -rr)
    g.fillText(ch, 0, 0)
    g.restore()
    ang += (g.measureText(ch).width + 1) / rr
  }
  g.restore()
  g.restore()

  // --- the printed paper label
  paintLabel(g, C, labelPx, rec, side, cover, rand)

  // spindle hole
  g.fillStyle = '#050505'
  g.beginPath()
  g.arc(C, C, 0.0036 / RECORD_R * R, 0, Math.PI * 2)
  g.fill()

  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  return { map, rough: roughMap(songs, labelPx / R) }
}

/** green channel: how rough each ring is. Bands and rim shine, grooves are a little hazier, paper is matt. */
function roughMap(songs: [number, number][], labelFrac: number) {
  const c = document.createElement('canvas')
  c.width = c.height = RS
  const g = c.getContext('2d')!
  const C = RS / 2
  const R = C - 1
  const at = radiusPx(R)
  const tone = (v: number) => `rgb(${Math.round(v * 255)},${Math.round(v * 255)},${Math.round(v * 255)})`
  g.fillStyle = tone(0.22)
  g.fillRect(0, 0, RS, RS)
  const disc = (r: number, v: number) => {
    g.fillStyle = tone(v)
    g.beginPath()
    g.arc(C, C, r, 0, Math.PI * 2)
    g.fill()
  }
  disc(R, 0.14)
  disc(at(0), 0.36)
  for (let i = 0; i < songs.length - 1; i++) {
    g.strokeStyle = tone(0.12)
    g.lineWidth = Math.max((9 * RS) / S, at(songs[i][1]) - at(songs[i + 1][0]))
    g.beginPath()
    g.arc(C, C, (at(songs[i][1]) + at(songs[i + 1][0])) / 2, 0, Math.PI * 2)
    g.stroke()
  }
  disc(at(1), 0.16)
  disc(labelFrac * R, 0.82)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.NoColorSpace
  return t
}

function paintLabel(
  g: CanvasRenderingContext2D,
  C: number,
  L: number,
  rec: VinylRecord,
  side: SideId,
  cover: CoverImage | undefined,
  rand: () => number,
) {
  const paper = rec.accent
  const ink = readableInk(paper)
  const faint = ink === '#1b1410' ? 'rgba(27,20,16,0.62)' : 'rgba(246,236,216,0.7)'
  g.save()
  g.beginPath()
  g.arc(C, C, L, 0, Math.PI * 2)
  g.clip()
  g.fillStyle = paper
  g.fillRect(C - L, C - L, L * 2, L * 2)
  // paper grain
  for (let i = 0; i < 900; i++) {
    g.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)'
    g.fillRect(C - L + rand() * L * 2, C - L + rand() * L * 2, 2, 2)
  }
  // printed border: two rules with a row of small petals between
  const rule = (r: number, w: number) => {
    g.strokeStyle = ink
    g.lineWidth = w
    g.beginPath()
    g.arc(C, C, r, 0, Math.PI * 2)
    g.stroke()
  }
  rule(L - 9, 3)
  rule(L - 30, 1.5)
  g.fillStyle = ink
  const petals = 56
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * Math.PI * 2
    g.save()
    g.translate(C + Math.cos(a) * (L - 19.5), C + Math.sin(a) * (L - 19.5))
    g.rotate(a)
    g.beginPath()
    g.ellipse(0, 0, 5.5, 2.4, 0, 0, Math.PI * 2)
    g.fill()
    g.restore()
  }

  // the arched window at the top: the cover, or a painted peacock-feather eye
  const aw = L * 0.44
  const top = C - L * 0.8
  const bottom = C - L * 0.2
  const arch = () => {
    g.beginPath()
    g.moveTo(C - aw, bottom)
    g.lineTo(C - aw, top + aw)
    g.arc(C, top + aw, aw, Math.PI, 0)
    g.lineTo(C + aw, bottom)
    g.closePath()
  }
  g.save()
  arch()
  g.clip()
  if (cover) {
    const s = Math.max((aw * 2) / cover.width, (bottom - top) / cover.height)
    const w = cover.width * s
    const h = cover.height * s
    g.drawImage(cover, C - w / 2, (top + bottom) / 2 - h / 2, w, h)
  } else {
    g.fillStyle = '#141a3f'
    g.fillRect(C - aw, top, aw * 2, bottom - top)
    // white dots along the inside of the arch
    g.fillStyle = '#fbf3e2'
    for (let i = 0; i <= 14; i++) {
      const a = Math.PI + (i / 14) * Math.PI
      g.beginPath()
      g.arc(C + Math.cos(a) * (aw - 9), top + aw + Math.sin(a) * (aw - 9), 2.2, 0, Math.PI * 2)
      g.fill()
    }
    const cy = (top + bottom) / 2 + 14
    const cols = ['#0d7f7a', '#f2a516', '#ef6a52', '#141a3f', '#fbf3e2']
    cols.forEach((col, i) => {
      const k = 1 - i * 0.19
      g.fillStyle = col
      g.beginPath()
      g.moveTo(C, cy - 96 * k)
      g.bezierCurveTo(C + 72 * k, cy - 30 * k, C + 60 * k, cy + 56 * k, C, cy + 60 * k)
      g.bezierCurveTo(C - 60 * k, cy + 56 * k, C - 72 * k, cy - 30 * k, C, cy - 96 * k)
      g.fill()
    })
  }
  g.restore()
  arch()
  g.strokeStyle = ink
  g.lineWidth = 3
  g.stroke()

  g.textAlign = 'center'
  g.textBaseline = 'middle'
  // SIDE A on the left of the hole, the speed on the right
  g.fillStyle = ink
  g.font = `600 15px Jost, Futura, sans-serif`
  g.fillText('S I D E', C - L * 0.5, C - 20)
  g.font = `76px "DM Serif Display", Georgia, serif`
  g.fillText(side, C - L * 0.5, C + 28)
  g.font = `600 22px Jost, Futura, sans-serif`
  g.fillText('33⅓', C + L * 0.5, C - 6)
  g.font = `600 13px Jost, Futura, sans-serif`
  g.fillText('R P M  ·  S T E R E O', C + L * 0.5, C + 20)
  // a small rule either side of the hole
  g.fillRect(C - L * 0.24, C - 1, L * 0.12, 2)
  g.fillRect(C + L * 0.12, C - 1, L * 0.12, 2)

  // title and artist
  g.font = `34px "DM Serif Display", Georgia, serif`
  g.fillText(fit(g, rec.title, L * 1.35), C, C + L * 0.26)
  g.fillStyle = faint
  g.font = `500 19px Jost, Futura, sans-serif`
  g.fillText(fit(g, (rec.artist || '').toUpperCase(), L * 1.2), C, C + L * 0.37)

  // the songs on this side, in groove order
  const tracks = rec.sides?.[side] ?? []
  g.fillStyle = ink
  const lines = tracks.length ? tracks.slice(0, 5) : []
  const y0 = C + L * 0.48
  const lh = 21
  g.font = `15px "Courier Prime", "Courier New", monospace`
  if (!lines.length) {
    g.fillStyle = faint
    g.fillText('— this side is blank —', C, y0 + 8)
  }
  // one column, as wide as the label allows at its lowest line
  const lastY = y0 + (Math.min(lines.length, 5) - 1) * lh
  const half = Math.min(L * 0.62, Math.sqrt(Math.max(0, (L - 38) ** 2 - (lastY - C + 10) ** 2)))
  const left = C - half
  const right = C + half
  lines.forEach((tr, i) => {
    const y = y0 + i * lh
    g.textAlign = 'left'
    const no = `${side}${i + 1}`
    g.fillText(no, left, y)
    const time = fmtTime(tr.duration)
    g.textAlign = 'right'
    g.fillText(time, right, y)
    g.textAlign = 'left'
    const room = right - left - g.measureText(no).width - g.measureText(time).width - 20
    g.fillText(fit(g, tr.title, room), left + g.measureText(no).width + 10, y)
  })
  if (tracks.length > 5) {
    g.textAlign = 'center'
    g.fillText(`+ ${tracks.length - 5} more`, C, y0 + 5 * lh)
  }
  g.textAlign = 'center'
  g.fillStyle = faint
  g.font = `600 11px Jost, Futura, sans-serif`
  g.fillText('S P I N D L E   P R E S S I N G S', C, C + L - 44)
  g.restore()
}

/**
 * Which way the grooves run at each point: round and round. Used by the clear-coat sheen so
 * the light streaks across the record in the bright wedge you see on real vinyl.
 */
let grooveDirs: THREE.Texture | undefined
export function grooveDirectionMap() {
  if (grooveDirs) return grooveDirs
  const N = 256
  const c = document.createElement('canvas')
  c.width = c.height = N
  const g = c.getContext('2d')!
  const img = g.createImageData(N, N)
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const dx = x + 0.5 - N / 2
      const dy = y + 0.5 - N / 2
      const a = Math.atan2(dy, dx)
      // tangent to the circle through this point
      const tx = -Math.sin(a)
      const ty = Math.cos(a)
      const o = (y * N + x) * 4
      img.data[o] = Math.round((tx * 0.5 + 0.5) * 255)
      img.data[o + 1] = Math.round((ty * 0.5 + 0.5) * 255)
      img.data[o + 2] = Math.hypot(dx, dy) < N * 0.17 ? 0 : 255
      img.data[o + 3] = 255
    }
  g.putImageData(img, 0, 0)
  grooveDirs = new THREE.CanvasTexture(c)
  grooveDirs.colorSpace = THREE.NoColorSpace
  return grooveDirs
}
