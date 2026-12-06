// Sleeve art drawn in the browser: a handful of record-shop styles, suggested
// from the song's own title, artist and vinyl colours, or tuned by hand.

export type CoverStyle = 'sunburst' | 'stripes' | 'swiss' | 'gradient' | 'type' | 'waves' | 'photo'
export type CoverFont = 'serif' | 'sans' | 'mono'

export interface CoverDesign {
  style: CoverStyle
  /** background */
  bg: string
  /** shapes */
  fg: string
  /** lettering */
  ink: string
  font: CoverFont
  title: string
  artist: string
  seed: number
}

export type CoverPicture = CanvasImageSource & { width: number; height: number }

export const COVER_STYLES: { id: CoverStyle; label: string }[] = [
  { id: 'sunburst', label: 'Sunburst' },
  { id: 'stripes', label: '70s stripes' },
  { id: 'swiss', label: 'Swiss' },
  { id: 'gradient', label: 'Glow' },
  { id: 'type', label: 'Big type' },
  { id: 'waves', label: 'Waves' },
  { id: 'photo', label: 'Your photo' },
]

export const COVER_FONTS: { id: CoverFont; label: string; css: (px: number) => string }[] = [
  { id: 'serif', label: 'Classic', css: (px) => `${px}px "DM Serif Display", Georgia, serif` },
  { id: 'sans', label: 'Modern', css: (px) => `600 ${px}px Jost, "Helvetica Neue", Arial, sans-serif` },
  { id: 'mono', label: 'Typewriter', css: (px) => `700 ${px}px "Courier Prime", "Courier New", monospace` },
]

/** three-colour palettes a record shop would recognise: background, shapes, lettering */
const PALETTES: [string, string, string][] = [
  ['#f2e3c6', '#d9502f', '#2b1d14'],
  ['#1d2b3a', '#f2a541', '#f6ead6'],
  ['#e8d5b0', '#2f6f6a', '#1b1b1b'],
  ['#2a1a10', '#c9a227', '#f3e6c8'],
  ['#f4efe6', '#1f4e9c', '#101820'],
  ['#5b1f2e', '#f0b7a4', '#fdf2e9'],
  ['#0f3d3e', '#6fcfa8', '#ecfff6'],
  ['#efe2ff', '#7a4bd6', '#1e1233'],
]

export function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function rng(seed: number) {
  let s = seed % 2147483647 || 1
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

/** dark or light lettering, whichever reads on this background */
export function readableInk(bg: string) {
  const n = parseInt(bg.replace('#', '').padEnd(6, '0').slice(0, 6), 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#1b1410' : '#f6ecd8'
}

/**
 * Six covers to choose from, one in each drawn style. The first one uses the
 * record's own vinyl colours; the rest draw on the palettes, picked by the song's name
 * so the same song always gets the same suggestions.
 */
export function suggestCovers(title: string, artist: string, color: string, accent: string): CoverDesign[] {
  const seed = hash(`${title}|${artist}`)
  const fonts: CoverFont[] = ['serif', 'sans', 'mono']
  const styles = COVER_STYLES.map((s) => s.id).filter((s) => s !== 'photo')
  return styles.map((style, i) => {
    const own: [string, string, string] = [color, accent, readableInk(color)]
    const [bg, fg, ink] = i === 0 ? own : PALETTES[(seed + i * 3) % PALETTES.length]
    return { style, bg, fg, ink, font: fonts[(seed + i) % fonts.length], title, artist, seed: seed + i }
  })
}

function wrapLines(g: CanvasRenderingContext2D, text: string, max: number, maxLines: number) {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (g.measureText(test).width > max && line) {
      lines.push(line)
      line = w
      if (lines.length === maxLines) break
    } else line = test
  }
  if (lines.length < maxLines && line) lines.push(line)
  return lines
}

/** fit the title into a box: largest size up to `big` that wraps into `maxLines` */
function fitTitle(g: CanvasRenderingContext2D, d: CoverDesign, max: number, big: number, maxLines: number) {
  const font = COVER_FONTS.find((f) => f.id === d.font) ?? COVER_FONTS[0]
  const text = d.title.trim() || 'Untitled'
  for (let px = big; px >= 22; px -= 4) {
    g.font = font.css(px)
    const lines = wrapLines(g, text, max, maxLines)
    if (lines.join(' ').length >= text.length && lines.every((l) => g.measureText(l).width <= max)) return { px, lines }
  }
  g.font = font.css(22)
  return { px: 22, lines: wrapLines(g, text, max, maxLines) }
}

function drawTitleBlock(g: CanvasRenderingContext2D, d: CoverDesign, x: number, y: number, max: number, big: number, align: CanvasTextAlign = 'left') {
  const { px, lines } = fitTitle(g, d, max, big, 3)
  g.fillStyle = d.ink
  g.textAlign = align
  g.textBaseline = 'top'
  lines.forEach((l, i) => g.fillText(l, x, y + i * px * 1.08))
  const after = y + lines.length * px * 1.08
  if (d.artist.trim()) {
    g.font = `700 ${Math.round(S * 0.042)}px "Courier Prime", "Courier New", monospace`
    g.globalAlpha = 0.85
    g.fillText(d.artist.toUpperCase(), x, after + S * 0.02)
    g.globalAlpha = 1
  }
  g.textAlign = 'left'
}

/** the size every cover is drawn at; callers scale the canvas */
const S = 1024

/** paint a cover onto a square 2D context of size S (1024) */
export function paintCover(g: CanvasRenderingContext2D, d: CoverDesign, photo?: CoverPicture) {
  const r = rng(d.seed)
  g.save()
  g.fillStyle = d.bg
  g.fillRect(0, 0, S, S)

  switch (d.style) {
    case 'sunburst': {
      const cx = S * 0.5
      const cy = S * 0.62
      const rays = 24
      g.fillStyle = d.fg
      for (let i = 0; i < rays; i += 2) {
        const a0 = (i / rays) * Math.PI * 2
        const a1 = ((i + 1) / rays) * Math.PI * 2
        g.beginPath()
        g.moveTo(cx, cy)
        g.arc(cx, cy, S * 1.2, a0, a1)
        g.closePath()
        g.fill()
      }
      g.fillStyle = d.bg
      g.beginPath()
      g.arc(cx, cy, S * 0.2, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = d.fg
      g.beginPath()
      g.arc(cx, cy, S * 0.12, 0, Math.PI * 2)
      g.fill()
      // a band at the top for the lettering
      g.fillStyle = d.bg
      g.fillRect(0, 0, S, S * 0.3)
      drawTitleBlock(g, d, S * 0.07, S * 0.06, S * 0.86, 120)
      break
    }
    case 'stripes': {
      const cols = [d.fg, d.ink, mix(d.fg, d.bg, 0.5)]
      g.save()
      g.translate(S * 0.5, S * 0.62)
      g.rotate(-0.35)
      const w = S * 0.07
      for (let i = 0; i < 3; i++) {
        g.fillStyle = cols[i]
        g.fillRect(-S, (i - 1.5) * w * 1.15, S * 2, w)
      }
      g.restore()
      drawTitleBlock(g, d, S * 0.08, S * 0.08, S * 0.84, 116)
      break
    }
    case 'swiss': {
      const grid = S / 8
      g.fillStyle = d.fg
      const shapes = 5 + Math.floor(r() * 4)
      for (let i = 0; i < shapes; i++) {
        const x = Math.floor(r() * 8) * grid
        const y = (4 + Math.floor(r() * 4)) * grid
        g.globalAlpha = 0.55 + r() * 0.45
        if (r() > 0.5) {
          g.beginPath()
          g.arc(x + grid, y, grid * (0.6 + r()), 0, Math.PI * 2)
          g.fill()
        } else g.fillRect(x, y - grid, grid * (1 + Math.floor(r() * 2)), grid * (1 + Math.floor(r() * 2)))
      }
      g.globalAlpha = 1
      g.fillStyle = d.ink
      g.fillRect(S * 0.08, S * 0.07, S * 0.18, S * 0.012)
      drawTitleBlock(g, d, S * 0.08, S * 0.11, S * 0.8, 104)
      break
    }
    case 'gradient': {
      const gr = g.createRadialGradient(S * (0.3 + r() * 0.4), S * (0.55 + r() * 0.2), S * 0.05, S * 0.5, S * 0.55, S * 0.85)
      gr.addColorStop(0, d.fg)
      gr.addColorStop(1, d.bg)
      g.fillStyle = gr
      g.fillRect(0, 0, S, S)
      grain(g, r, 0.06)
      drawTitleBlock(g, d, S * 0.5, S * 0.4, S * 0.8, 128, 'center')
      break
    }
    case 'type': {
      // the title as big as it will go, a block of colour behind the first word
      g.fillStyle = d.fg
      g.fillRect(0, S * 0.62, S, S * 0.38)
      const font = COVER_FONTS.find((f) => f.id === d.font) ?? COVER_FONTS[0]
      const text = (d.title.trim() || 'Untitled').toUpperCase()
      let px = 260
      let lines: string[] = []
      for (; px >= 40; px -= 8) {
        g.font = font.css(px)
        lines = wrapLines(g, text, S * 0.86, 3)
        if (lines.join(' ').length >= text.length && lines.every((l) => g.measureText(l).width <= S * 0.86)) break
      }
      g.fillStyle = d.ink
      g.textBaseline = 'top'
      lines.forEach((l, i) => g.fillText(l, S * 0.07, S * 0.07 + i * px * 0.98))
      if (d.artist.trim()) {
        g.font = `700 ${Math.round(S * 0.045)}px "Courier Prime", "Courier New", monospace`
        g.fillStyle = readableInk(d.fg)
        g.fillText(d.artist.toUpperCase(), S * 0.07, S * 0.88)
      }
      break
    }
    case 'waves': {
      g.strokeStyle = d.fg
      g.lineWidth = S * 0.012
      const amp = S * (0.02 + r() * 0.03)
      const freq = 2 + r() * 3
      for (let k = 0; k < 16; k++) {
        const y0 = S * 0.42 + k * S * 0.036
        g.globalAlpha = 1 - k / 20
        g.beginPath()
        for (let x = 0; x <= S; x += 8) {
          const y = y0 + Math.sin((x / S) * Math.PI * freq + k * 0.4) * amp
          if (x === 0) g.moveTo(x, y)
          else g.lineTo(x, y)
        }
        g.stroke()
      }
      g.globalAlpha = 1
      drawTitleBlock(g, d, S * 0.08, S * 0.08, S * 0.84, 112)
      break
    }
    case 'photo': {
      if (photo) {
        // cover-fit the picture, then tint it towards the shapes colour
        const k = Math.max(S / photo.width, S / photo.height)
        const w = photo.width * k
        const h = photo.height * k
        g.drawImage(photo, (S - w) / 2, (S - h) / 2, w, h)
        g.globalAlpha = 0.28
        g.fillStyle = d.fg
        g.fillRect(0, 0, S, S)
        g.globalAlpha = 1
      } else {
        g.fillStyle = mix(d.bg, d.fg, 0.3)
        g.fillRect(S * 0.08, S * 0.08, S * 0.84, S * 0.84)
      }
      // a strip along the bottom for the lettering
      g.fillStyle = d.bg
      g.globalAlpha = 0.9
      g.fillRect(0, S * 0.72, S, S * 0.28)
      g.globalAlpha = 1
      drawTitleBlock(g, { ...d, ink: readableInk(d.bg) }, S * 0.06, S * 0.76, S * 0.88, 72)
      break
    }
  }
  g.restore()
}

function grain(g: CanvasRenderingContext2D, r: () => number, amount: number) {
  g.save()
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = r() > 0.5 ? `rgba(255,255,255,${amount})` : `rgba(0,0,0,${amount})`
    g.fillRect(r() * S, r() * S, 2, 2)
  }
  g.restore()
}

function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.replace('#', '').slice(0, 6), 16)
  const pb = parseInt(b.replace('#', '').slice(0, 6), 16)
  const c = [16, 8, 0].map((s) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t))
  return `rgb(${c[0]},${c[1]},${c[2]})`
}

/** draw a cover on a fresh canvas of `size` px */
export function coverCanvas(d: CoverDesign, size = 512, photo?: CoverPicture) {
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const g = c.getContext('2d')
  if (!g) return c
  g.scale(size / S, size / S)
  paintCover(g, d, photo)
  return c
}

/** a PNG of the cover, ready to keep as the record's art */
export function coverBlob(d: CoverDesign, photo?: CoverPicture, size = 768): Promise<Blob> {
  const c = coverCanvas(d, size, photo)
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not draw the cover'))), 'image/png'))
}

/** make sure the cover fonts are in before drawing, so the first cover isn't set in a fallback face */
export async function coverFontsReady() {
  if (typeof document === 'undefined' || !document.fonts?.load) return
  await Promise.allSettled(COVER_FONTS.map((f) => document.fonts.load(f.css(48))))
}
