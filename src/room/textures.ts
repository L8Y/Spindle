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
/** painted indigo boards, with a faint stencilled flower here and there */
export function wallpaperTexture() {
  if (wallTex) return wallTex
  const { c, g } = canvas(512, 512)
  const r = rng(11)
  const boards = 4
  const bw = 512 / boards
  for (let i = 0; i < boards; i++) {
    g.fillStyle = `hsl(${232 + r() * 6}, ${44 + r() * 8}%, ${19 + r() * 3}%)`
    g.fillRect(i * bw, 0, bw, 512)
    // brush strokes in the paint
    for (let k = 0; k < 40; k++) {
      g.strokeStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${0.02 + r() * 0.04})`
      g.lineWidth = 2 + r() * 5
      const x = i * bw + r() * bw
      g.beginPath()
      g.moveTo(x, r() * 512)
      g.lineTo(x + (r() - 0.5) * 6, r() * 512)
      g.stroke()
    }
    // seam between boards
    g.fillStyle = 'rgba(0,0,0,0.45)'
    g.fillRect(i * bw, 0, 2, 512)
    g.fillStyle = 'rgba(255,255,255,0.05)'
    g.fillRect(i * bw + 2, 0, 1, 512)
  }
  // a small stencilled flower on alternate boards
  const flower = (x: number, y: number, petal: string) => {
    g.save()
    g.translate(x, y)
    g.globalAlpha = 0.5
    for (let k = 0; k < 6; k++) {
      g.rotate(Math.PI / 3)
      g.fillStyle = petal
      g.beginPath()
      g.ellipse(0, -9, 4, 8, 0, 0, Math.PI * 2)
      g.fill()
    }
    g.fillStyle = '#fbf3e2'
    g.beginPath()
    g.arc(0, 0, 3, 0, Math.PI * 2)
    g.fill()
    g.restore()
  }
  flower(bw * 0.5, 128, '#f2a516')
  flower(bw * 2.5, 128, '#14a39b')
  flower(bw * 1.5, 384, '#ef6a52')
  flower(bw * 3.5, 384, '#f2a516')
  wallTex = tex(c, [6, 1.6])
  return wallTex
}

let friezeTex: THREE.Texture | undefined
/**
 * The painted band that runs round the top of the walls: oxblood, saffron rules, and a
 * row of lotus flowers and peacock eyes joined by white scrolls.
 */
export function friezeTexture() {
  if (friezeTex) return friezeTex
  const W = 512
  const H = 128
  const { c, g } = canvas(W, H)
  g.fillStyle = '#7a1c26'
  g.fillRect(0, 0, W, H)
  g.fillStyle = '#f2a516'
  g.fillRect(0, 6, W, 6)
  g.fillRect(0, H - 12, W, 6)
  g.fillStyle = '#fbf3e2'
  for (let x = 4; x < W; x += 16) {
    g.beginPath()
    g.arc(x, 20, 2, 0, Math.PI * 2)
    g.arc(x + 8, H - 20, 2, 0, Math.PI * 2)
    g.fill()
  }
  const mid = H / 2
  // lotus at 128, peacock eye at 384, scrolls between
  const lotus = (x: number) => {
    const petals: [number, string][] = [[-0.9, '#ef6a52'], [0.9, '#ef6a52'], [-0.45, '#f2a516'], [0.45, '#f2a516'], [0, '#ffc94a']]
    for (const [a, col] of petals) {
      g.save()
      g.translate(x, mid + 18)
      g.rotate(a)
      g.fillStyle = col
      g.beginPath()
      g.moveTo(0, 0)
      g.bezierCurveTo(14, -16, 10, -36, 0, -44)
      g.bezierCurveTo(-10, -36, -14, -16, 0, 0)
      g.fill()
      g.strokeStyle = '#fbf3e2'
      g.lineWidth = 1.2
      g.stroke()
      g.restore()
    }
  }
  const eye = (x: number) => {
    const cols = ['#0d7f7a', '#f2a516', '#141a3f', '#14a39b', '#fbf3e2']
    cols.forEach((col, i) => {
      const k = 1 - i * 0.2
      g.fillStyle = col
      g.beginPath()
      g.moveTo(x, mid - 34 * k)
      g.bezierCurveTo(x + 26 * k, mid - 10 * k, x + 22 * k, mid + 22 * k, x, mid + 24 * k)
      g.bezierCurveTo(x - 22 * k, mid + 22 * k, x - 26 * k, mid - 10 * k, x, mid - 34 * k)
      g.fill()
    })
  }
  const scroll = (x: number, flip: number) => {
    g.save()
    g.translate(x, mid)
    g.scale(flip, 1)
    g.strokeStyle = '#fbf3e2'
    g.lineWidth = 2.2
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(-60, 0)
    g.bezierCurveTo(-30, -26, 10, -26, 18, -4)
    g.bezierCurveTo(22, 8, 8, 14, 2, 6)
    g.bezierCurveTo(-2, 0, 4, -6, 9, -2)
    g.stroke()
    g.beginPath()
    g.moveTo(-60, 0)
    g.bezierCurveTo(-34, 22, -6, 20, 0, 12)
    g.stroke()
    g.fillStyle = '#14a39b'
    g.beginPath()
    g.ellipse(-30, -16, 7, 3.5, -0.4, 0, Math.PI * 2)
    g.fill()
    g.restore()
  }
  lotus(128)
  eye(384)
  scroll(256, 1)
  scroll(256, -1)
  scroll(0, 1)
  scroll(W, -1)
  friezeTex = tex(c)
  friezeTex.wrapS = THREE.RepeatWrapping
  return friezeTex
}

let rugTex: THREE.Texture | undefined
/** a dhurrie in indigo, oxblood, saffron and peacock teal */
export function rugTexture() {
  if (rugTex) return rugTex
  const { c, g } = canvas(1024, 640)
  const W = 1024
  const H = 640
  g.fillStyle = '#7a1c26'
  g.fillRect(0, 0, W, H)
  const band = (inset: number, w: number, col: string) => {
    g.strokeStyle = col
    g.lineWidth = w
    g.strokeRect(inset, inset, W - inset * 2, H - inset * 2)
  }
  band(26, 26, '#141a3f')
  band(48, 5, '#f2a516')
  band(64, 16, '#0d7f7a')
  band(80, 4, '#fbf3e2')
  // a row of small triangles inside the border
  g.fillStyle = '#f2a516'
  for (let x = 100; x < W - 100; x += 24) {
    for (const y of [96, H - 96]) {
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + 12, y + (y < H / 2 ? 12 : -12))
      g.lineTo(x + 24, y)
      g.fill()
    }
  }
  g.save()
  g.translate(W / 2, H / 2)
  const cols = ['#141a3f', '#f2a516', '#0d7f7a', '#ef6a52', '#fbf3e2', '#141a3f']
  cols.forEach((col, k) => {
    g.fillStyle = col
    const s = 1 - k * 0.15
    g.beginPath()
    // a stepped medallion
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      const rr = (i % 2 ? 150 : 200) * s
      g.lineTo(Math.cos(a) * rr * 1.4, Math.sin(a) * rr)
    }
    g.closePath()
    g.fill()
  })
  g.restore()
  const r = rng(3)
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(${r() > 0.5 ? '255,240,220' : '0,0,0'},${r() * 0.06})`
    g.fillRect(r() * W, r() * H, 2, 2)
  }
  rugTex = tex(c)
  return rugTex
}

let doorTex: THREE.Texture | undefined
/** a painted cabinet door: teal field, saffron frame, a white scroll and a coral flower */
export function doorPanelTexture() {
  if (doorTex) return doorTex
  const W = 256
  const H = 512
  const { c, g } = canvas(W, H)
  g.fillStyle = '#0d6f6b'
  g.fillRect(0, 0, W, H)
  g.strokeStyle = '#f2a516'
  g.lineWidth = 12
  g.strokeRect(10, 10, W - 20, H - 20)
  g.strokeStyle = '#fbf3e2'
  g.lineWidth = 2
  g.strokeRect(26, 26, W - 52, H - 52)
  // arch inside
  g.strokeStyle = '#fbf3e2'
  g.lineWidth = 3
  g.beginPath()
  g.moveTo(50, H - 60)
  g.lineTo(50, 150)
  g.arc(W / 2, 150, W / 2 - 50, Math.PI, 0)
  g.lineTo(W - 50, H - 60)
  g.stroke()
  // flower
  g.save()
  g.translate(W / 2, 200)
  for (let k = 0; k < 8; k++) {
    g.rotate(Math.PI / 4)
    g.fillStyle = k % 2 ? '#ef6a52' : '#f2a516'
    g.beginPath()
    g.ellipse(0, -26, 10, 22, 0, 0, Math.PI * 2)
    g.fill()
  }
  g.fillStyle = '#141a3f'
  g.beginPath()
  g.arc(0, 0, 12, 0, Math.PI * 2)
  g.fill()
  g.restore()
  // vine below
  g.strokeStyle = '#fbf3e2'
  g.lineWidth = 2.4
  g.beginPath()
  g.moveTo(W / 2, 240)
  for (let y = 240; y < H - 80; y += 40) g.quadraticCurveTo(W / 2 + (((y / 40) | 0) % 2 ? 30 : -30), y + 20, W / 2, y + 40)
  g.stroke()
  g.fillStyle = '#14a39b'
  for (let y = 260; y < H - 80; y += 40) {
    const side = ((y / 40) | 0) % 2 ? 1 : -1
    g.beginPath()
    g.ellipse(W / 2 + side * 26, y, 12, 6, side * 0.5, 0, Math.PI * 2)
    g.fill()
  }
  doorTex = tex(c)
  return doorTex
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
