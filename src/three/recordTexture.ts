import * as THREE from 'three'
import type { VinylRecord } from '../types'
import { LABEL_R, RECORD_R } from './geometry'

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
}

/** Paints the playing surface: colour, finish, grooves and the centre label. */
/** cover art, decoded either way the browser allows */
export type CoverImage = HTMLImageElement | ImageBitmap

export function makeRecordTexture(rec: VinylRecord, cover?: CoverImage) {
  const S = 1024
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  const C = S / 2
  const R = C - 2
  const rand = rng(rec.id.split('').reduce((a, ch) => a + ch.charCodeAt(0), 7) * 97)

  g.save()
  g.beginPath()
  g.arc(C, C, R, 0, Math.PI * 2)
  g.clip()
  g.fillStyle = rec.color
  g.fillRect(0, 0, S, S)

  if (rec.finish === 'marble') {
    g.filter = 'blur(18px)'
    for (let i = 0; i < 26; i++) {
      g.fillStyle = rec.accent
      g.globalAlpha = 0.25 + rand() * 0.5
      g.beginPath()
      const a = rand() * Math.PI * 2
      const r = rand() * R
      g.ellipse(C + Math.cos(a) * r, C + Math.sin(a) * r, 20 + rand() * 90, 8 + rand() * 30, rand() * 3, 0, Math.PI * 2)
      g.fill()
    }
    g.filter = 'none'
    g.globalAlpha = 1
  }
  if (rec.finish === 'splatter') {
    for (let i = 0; i < 160; i++) {
      g.fillStyle = i % 3 ? rec.accent : '#ffffff'
      const a = rand() * Math.PI * 2
      const r = rand() * R
      g.beginPath()
      g.arc(C + Math.cos(a) * r, C + Math.sin(a) * r, 2 + rand() * 9, 0, Math.PI * 2)
      g.fill()
    }
  }

  // grooves
  const labelPx = (LABEL_R / RECORD_R) * R
  const tracks = 4 + Math.floor(rand() * 3)
  const gaps = Array.from({ length: tracks }, (_, i) => labelPx + 26 + ((R - 14 - labelPx - 26) * (i + 1)) / (tracks + 1))
  for (let r = labelPx + 22; r < R - 10; r += 1.6) {
    g.strokeStyle = Math.round(r * 3) % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)'
    g.lineWidth = 0.8
    g.beginPath()
    g.arc(C, C, r, 0, Math.PI * 2)
    g.stroke()
  }
  for (const gr of gaps) {
    g.strokeStyle = 'rgba(0,0,0,0.45)'
    g.lineWidth = 3.5
    g.beginPath()
    g.arc(C, C, gr, 0, Math.PI * 2)
    g.stroke()
    g.strokeStyle = 'rgba(255,255,255,0.1)'
    g.lineWidth = 1
    g.beginPath()
    g.arc(C, C, gr + 2.5, 0, Math.PI * 2)
    g.stroke()
  }
  // lead-in shine ring and smooth runout
  g.fillStyle = 'rgba(0,0,0,0.18)'
  g.beginPath()
  g.arc(C, C, labelPx + 20, 0, Math.PI * 2)
  g.fill()
  g.restore()

  // label
  g.save()
  g.beginPath()
  g.arc(C, C, labelPx, 0, Math.PI * 2)
  g.clip()
  g.fillStyle = rec.accent
  g.fillRect(0, 0, S, S)
  if (cover) {
    g.drawImage(cover, C - labelPx, C - labelPx, labelPx * 2, labelPx * 2)
  } else {
    g.fillStyle = 'rgba(0,0,0,0.75)'
    g.textAlign = 'center'
    g.font = 'bold 26px Georgia, serif'
    g.fillText(rec.title.slice(0, 20), C, C - 50)
    g.font = '20px Georgia, serif'
    g.fillText(rec.artist.slice(0, 24), C + 0, C + 66)
    g.font = '15px Georgia, serif'
    g.fillText('SPINDLE · 33⅓ RPM', C, C + 96)
  }
  g.restore()
  g.fillStyle = '#060606'
  g.beginPath()
  g.arc(C, C, 7, 0, Math.PI * 2)
  g.fill()

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}
