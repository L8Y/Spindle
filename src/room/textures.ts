import type { CoverImage } from '../three/recordTexture'
import * as THREE from 'three'
import type { VinylRecord } from '../types'

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return { c, g: c.getContext('2d')! }
}

function tex(c: HTMLCanvasElement, repeat?: [number, number]) {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(...repeat)
  }
  return t
}

// a cheap seeded random so the room looks the same every visit
function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
}

let floorTex: THREE.Texture | undefined
/** oiled oak planks */
export function floorTexture() {
  if (floorTex) return floorTex
  const { c, g } = canvas(1024, 1024)
  const r = rng(7)
  const plankW = 1024 / 6
  for (let i = 0; i < 6; i++) {
    let y = -r() * 400
    while (y < 1024) {
      const len = 380 + r() * 420
      const base = 92 + r() * 26
      g.fillStyle = `hsl(${26 + r() * 6}, ${42 + r() * 10}%, ${base / 4.2}%)`
      g.fillRect(i * plankW, y, plankW, len)
      // grain
      for (let k = 0; k < 26; k++) {
        g.strokeStyle = `rgba(30,14,6,${0.05 + r() * 0.08})`
        g.lineWidth = 1 + r() * 1.5
        g.beginPath()
        const x = i * plankW + r() * plankW
        g.moveTo(x, y)
        g.bezierCurveTo(x + (r() - 0.5) * 14, y + len * 0.3, x + (r() - 0.5) * 14, y + len * 0.7, x + (r() - 0.5) * 8, y + len)
        g.stroke()
      }
      g.fillStyle = 'rgba(12,6,2,0.55)'
      g.fillRect(i * plankW, y, plankW, 2)
      y += len
    }
    g.fillStyle = 'rgba(12,6,2,0.6)'
    g.fillRect(i * plankW, 0, 2, 1024)
  }
  floorTex = tex(c, [3, 3])
  return floorTex
}

let wallTex: THREE.Texture | undefined
/** 1970s wallpaper: warm stripes with a small brass motif */
export function wallpaperTexture() {
  if (wallTex) return wallTex
  const { c, g } = canvas(512, 512)
  g.fillStyle = '#5a3a22'
  g.fillRect(0, 0, 512, 512)
  for (let x = 0; x < 512; x += 64) {
    g.fillStyle = '#6a4529'
    g.fillRect(x, 0, 30, 512)
    g.fillStyle = 'rgba(214,170,98,0.16)'
    g.fillRect(x + 30, 0, 3, 512)
    g.fillRect(x + 60, 0, 1, 512)
  }
  g.fillStyle = 'rgba(224,180,110,0.22)'
  for (let y = 32; y < 512; y += 64) {
    for (let x = 15; x < 512; x += 64) {
      g.beginPath()
      g.ellipse(x, y, 5, 9, 0, 0, Math.PI * 2)
      g.fill()
    }
  }
  wallTex = tex(c, [5, 1.6])
  return wallTex
}

let rugTex: THREE.Texture | undefined
/** a worn rug in rust, ink and cream */
export function rugTexture() {
  if (rugTex) return rugTex
  const { c, g } = canvas(1024, 640)
  const W = 1024
  const H = 640
  g.fillStyle = '#7a2a1b'
  g.fillRect(0, 0, W, H)
  const band = (inset: number, w: number, col: string) => {
    g.strokeStyle = col
    g.lineWidth = w
    g.strokeRect(inset, inset, W - inset * 2, H - inset * 2)
  }
  band(22, 18, '#1f2a3a')
  band(46, 6, '#e2c99a')
  band(64, 14, '#c26a2c')
  band(86, 4, '#e2c99a')
  g.save()
  g.translate(W / 2, H / 2)
  for (let k = 0; k < 4; k++) {
    g.fillStyle = ['#1f2a3a', '#e2c99a', '#c26a2c', '#1f2a3a'][k]
    const s = 1 - k * 0.22
    g.beginPath()
    g.moveTo(0, -200 * s)
    g.lineTo(300 * s, 0)
    g.lineTo(0, 200 * s)
    g.lineTo(-300 * s, 0)
    g.closePath()
    g.fill()
  }
  g.restore()
  const r = rng(3)
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(${r() > 0.5 ? '255,240,220' : '0,0,0'},${r() * 0.06})`
    g.fillRect(r() * W, r() * H, 2, 2)
  }
  rugTex = tex(c)
  return rugTex
}

/** an engraved plate: light text on a dark brushed ground (or the other way) */
export function plateTexture(text: string, fg = '#e9dfc7', bg = '#2b2620', w = 512, h = 128, font = 'mono') {
  const { c, g } = canvas(w, h)
  const grd = g.createLinearGradient(0, 0, 0, h)
  grd.addColorStop(0, bg)
  grd.addColorStop(1, shade(bg, -16))
  g.fillStyle = grd
  g.fillRect(0, 0, w, h)
  for (let x = 0; x < w; x += 2) {
    g.fillStyle = `rgba(255,255,255,${(x * 7) % 5 === 0 ? 0.05 : 0.018})`
    g.fillRect(x, 0, 1, h)
  }
  g.fillStyle = fg
  g.font = font === 'mono' ? `700 ${Math.round(h * 0.42)}px "Courier New", monospace` : `${Math.round(h * 0.5)}px Georgia, serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, w / 2, h / 2 + 2)
  return tex(c)
}

export function shade(hex: string, amt: number) {
  if (!hex.startsWith('#')) return hex
  const n = parseInt(hex.slice(1), 16)
  const ch = (v: number) => Math.max(0, Math.min(255, v + amt))
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`
}

/** sleeve art: the cover if there is one, otherwise a printed jacket in the record's colours */
export function sleeveCanvas(rec: VinylRecord, cover?: CoverImage) {
  const { c, g } = canvas(512, 512)
  if (cover) {
    g.drawImage(cover, 0, 0, 512, 512)
  } else {
    g.fillStyle = '#e9dcc0'
    g.fillRect(0, 0, 512, 512)
    g.fillStyle = rec.color
    g.beginPath()
    g.arc(330, 300, 170, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = rec.accent
    g.beginPath()
    g.arc(330, 300, 62, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#2b2118'
    g.font = '52px Georgia, serif'
    g.textBaseline = 'top'
    wrap(g, rec.title, 34, 34, 440, 58)
    g.font = '700 22px "Courier New", monospace'
    g.fillText(rec.artist.toUpperCase(), 36, 462)
  }
  // ring wear and edge shading so it reads as cardboard
  g.strokeStyle = 'rgba(0,0,0,0.12)'
  g.lineWidth = 10
  g.beginPath()
  g.arc(256, 256, 226, 0, Math.PI * 2)
  g.stroke()
  const edge = g.createLinearGradient(0, 0, 512, 0)
  edge.addColorStop(0, 'rgba(0,0,0,0.12)')
  edge.addColorStop(0.08, 'rgba(0,0,0,0)')
  edge.addColorStop(0.92, 'rgba(0,0,0,0)')
  edge.addColorStop(1, 'rgba(0,0,0,0.18)')
  g.fillStyle = edge
  g.fillRect(0, 0, 512, 512)
  return tex(c)
}

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number) {
  const words = text.split(/\s+/)
  let line = ''
  let lines = 0
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (g.measureText(test).width > max && line) {
      g.fillText(line, x, y + lines * lh)
      line = w
      if (++lines >= 3) return
    } else line = test
  }
  g.fillText(line, x, y + lines * lh)
}

let posterTex: THREE.Texture | undefined
/** a framed concert poster for the door wall */
export function posterTexture() {
  if (posterTex) return posterTex
  const { c, g } = canvas(360, 512)
  g.fillStyle = '#e7d6b0'
  g.fillRect(0, 0, 360, 512)
  for (let i = 0; i < 6; i++) {
    g.fillStyle = ['#c2410c', '#e08a2c', '#f2c14e', '#3f7f6f', '#1f4e79', '#7a2a1b'][i]
    g.beginPath()
    g.arc(180, 250, 150 - i * 22, Math.PI, 0)
    g.fill()
  }
  g.fillStyle = '#2b2118'
  g.font = '44px Georgia, serif'
  g.textAlign = 'center'
  g.fillText('Spindle', 180, 330)
  g.font = '700 16px "Courier New", monospace'
  g.fillText('LIVE AT THE RECORD ROOM', 180, 362)
  g.fillText('ONE NIGHT ONLY · 1974', 180, 470)
  posterTex = tex(c)
  return posterTex
}
