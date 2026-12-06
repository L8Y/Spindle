import { useEffect, useMemo, useState } from 'react'
import {
  COVER_FONTS,
  COVER_STYLES,
  coverBlob,
  coverCanvas,
  coverFontsReady,
  readableInk,
  suggestCovers,
  type CoverDesign,
  type CoverPicture,
} from '../lib/covers'

/** which cover is chosen: one of the suggestions, a design you changed by hand, or art that came with the song */
export type CoverPick = number | 'custom' | 'art'

let fontsIn = false
function useCoverFonts() {
  const [ready, setReady] = useState(fontsIn)
  useEffect(() => {
    if (fontsIn) return
    void coverFontsReady().then(() => {
      fontsIn = true
      setReady(true)
    })
  }, [])
  return ready
}

/** decode a picture you chose, for drawing into the cover */
export function usePicture(blob: Blob | null | undefined) {
  const [pic, setPic] = useState<CoverPicture>()
  useEffect(() => {
    if (!blob) return setPic(undefined)
    let live = true
    void createImageBitmap(blob)
      .then((b) => live && setPic(b))
      .catch(() => live && setPic(undefined))
    return () => {
      live = false
    }
  }, [blob])
  return pic
}

/** the design a pick stands for, kept in step with the title and colours */
export function designFor(pick: CoverPick, custom: CoverDesign | null, title: string, artist: string, color: string, accent: string) {
  const ideas = suggestCovers(title, artist, color, accent)
  if (pick === 'custom' && custom) return { ...custom, title, artist }
  return ideas[typeof pick === 'number' ? pick : 0]
}

const dataUrl = (d: CoverDesign, size: number, photo?: CoverPicture) => {
  try {
    return coverCanvas(d, size, photo).toDataURL('image/png')
  } catch {
    return ''
  }
}

interface Props {
  title: string
  artist: string
  color: string
  accent: string
  pick: CoverPick
  custom: CoverDesign | null
  photo: Blob | null
  onPick: (pick: CoverPick, custom?: CoverDesign | null) => void
  onPhoto: (photo: Blob | null) => void
  onTitle?: (t: string) => void
  onArtist?: (a: string) => void
}

/** suggested covers to tap, and the controls to make your own */
export function CoverDesigner(p: Props) {
  const fonts = useCoverFonts()
  const pic = usePicture(p.photo)
  const ideas = useMemo(() => suggestCovers(p.title, p.artist, p.color, p.accent), [p.title, p.artist, p.color, p.accent])
  const thumbs = useMemo(() => ideas.map((d) => dataUrl(d, 150)), [ideas, fonts]) // eslint-disable-line react-hooks/exhaustive-deps
  const current = p.pick === 'custom' && p.custom ? { ...p.custom, title: p.title, artist: p.artist } : ideas[typeof p.pick === 'number' ? p.pick : 0]
  const [open, setOpen] = useState(p.pick === 'custom')

  const change = (patch: Partial<CoverDesign>) => p.onPick('custom', { ...current, ...patch })

  return (
    <div className="designer stack">
      <div className="field">
        <span>Suggested covers</span>
        <div className="cover-ideas" role="group" aria-label="Suggested covers">
          {ideas.map((d, i) => (
            <button
              key={d.style}
              className={`cover-idea ${p.pick === i ? 'on' : ''}`}
              aria-pressed={p.pick === i}
              aria-label={`${COVER_STYLES.find((s) => s.id === d.style)?.label} cover`}
              onClick={() => p.onPick(i)}
            >
              {thumbs[i] && <img src={thumbs[i]} alt="" />}
            </button>
          ))}
        </div>
      </div>

      <button className="btn small ghost" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide the design tools' : 'Make it your own'}
      </button>

      {open && (
        <div className="stack">
          <div className="field">
            <span>Style</span>
            <div className="chips">
              {COVER_STYLES.map((s) => (
                <button key={s.id} type="button" className={current.style === s.id && p.pick === 'custom' ? 'on' : ''} onClick={() => change({ style: s.id })}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          {current.style === 'photo' && (
            <label className="btn small">
              <input
                type="file"
                accept="image/*"
                data-testid="cover-photo-input"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) {
                    p.onPhoto(f)
                    change({ style: 'photo' })
                  }
                }}
              />
              {pic ? 'Choose another photo' : 'Choose a photo'}
            </label>
          )}
          {(p.onTitle || p.onArtist) && (
            <div className="grid2">
              {p.onTitle && (
                <label className="field">
                  <span>Title on the cover</span>
                  <input value={p.title} onChange={(e) => p.onTitle?.(e.target.value)} />
                </label>
              )}
              {p.onArtist && (
                <label className="field">
                  <span>Artist on the cover</span>
                  <input value={p.artist} onChange={(e) => p.onArtist?.(e.target.value)} />
                </label>
              )}
            </div>
          )}
          <div className="pickers">
            <label>
              <input type="color" value={toHex(current.bg)} onChange={(e) => change({ bg: e.target.value, ink: readableInk(e.target.value) })} />
              Background
            </label>
            <label>
              <input type="color" value={toHex(current.fg)} onChange={(e) => change({ fg: e.target.value })} />
              Shapes
            </label>
            <label>
              <input type="color" value={toHex(current.ink)} onChange={(e) => change({ ink: e.target.value })} />
              Lettering
            </label>
          </div>
          <div className="seg wide" role="group" aria-label="Lettering">
            {COVER_FONTS.map((f) => (
              <button key={f.id} className={current.font === f.id ? 'on' : ''} onClick={() => change({ font: f.id })}>
                {f.label}
              </button>
            ))}
          </div>
          <button className="btn small ghost" onClick={() => change({ seed: current.seed + 7 })}>
            Shuffle the shapes
          </button>
        </div>
      )}
    </div>
  )
}

/** the cover a design makes, as a picture URL, for previews */
export function useCoverPreview(d: CoverDesign | undefined, photo?: CoverPicture, size = 256) {
  const fonts = useCoverFonts()
  return useMemo(() => (d ? dataUrl(d, size, photo) : undefined), [d && JSON.stringify(d), photo, size, fonts]) // eslint-disable-line react-hooks/exhaustive-deps
}

export async function renderCover(d: CoverDesign, photo?: CoverPicture) {
  await coverFontsReady()
  return coverBlob(d, photo)
}

function toHex(c: string) {
  if (c.startsWith('#')) return c.length === 4 ? '#' + [...c.slice(1)].map((x) => x + x).join('') : c.slice(0, 7)
  const m = c.match(/\d+/g)
  if (!m) return '#000000'
  return '#' + m.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('')
}
