import { useEffect, useRef, useState } from 'react'
import { useSpindle } from '../store'
import type { VinylFinish } from '../types'
import { VinylSvg } from './VinylSvg'
import { readTags } from '../lib/id3'
import { putBlob, uid } from '../lib/db'

const PRESETS: { name: string; color: string; accent: string; finish: VinylFinish }[] = [
  { name: 'Classic black', color: '#151517', accent: '#c9a227', finish: 'solid' },
  { name: 'Oxblood', color: '#6d1220', accent: '#f1d3b3', finish: 'solid' },
  { name: 'Deep sea', color: '#163f73', accent: '#8fd0ff', finish: 'marble' },
  { name: 'Sunburst', color: '#f59e0b', accent: '#7c2d12', finish: 'marble' },
  { name: 'Mint', color: '#6fcfa8', accent: '#0f3d3e', finish: 'solid' },
  { name: 'Smoke', color: '#8f9aa6', accent: '#1f2937', finish: 'translucent' },
  { name: 'Lilac', color: '#a98bf5', accent: '#fdf2f8', finish: 'splatter' },
  { name: 'Coke bottle', color: '#3f9b6b', accent: '#e8fff3', finish: 'translucent' },
]

const FINISHES: VinylFinish[] = ['solid', 'translucent', 'marble', 'splatter']

type Step = 'upload' | 'colour' | 'press'
type Phase = 'ready' | 'heating' | 'pressing' | 'cooling' | 'pressed'

export function PressStudio() {
  const { addRecord, setView, toast } = useSpindle()
  const [step, setStep] = useState<Step>('upload')
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [cover, setCover] = useState<Blob | null>(null)
  const [coverUrl, setCoverUrl] = useState<string>()
  const [duration, setDuration] = useState(0)
  const [color, setColor] = useState(PRESETS[0].color)
  const [accent, setAccent] = useState(PRESETS[0].accent)
  const [finish, setFinish] = useState<VinylFinish>('solid')
  const [phase, setPhase] = useState<Phase>('ready')
  const [dragOver, setDragOver] = useState(false)
  const timers = useRef<number[]>([])

  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  useEffect(() => {
    if (!cover) return setCoverUrl(undefined)
    const u = URL.createObjectURL(cover)
    setCoverUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [cover])

  async function takeAudio(f: File) {
    if (!f.type.startsWith('audio/') && !/\.(mp3|wav|ogg|m4a|aac|flac|opus)$/i.test(f.name)) {
      toast('That doesn’t look like a song file. Try mp3, wav, m4a, ogg or flac.')
      return
    }
    setFile(f)
    const tags = await readTags(f)
    setTitle(tags.title || f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '))
    setArtist(tags.artist || '')
    if (tags.cover) setCover(tags.cover)
    const a = new Audio(URL.createObjectURL(f))
    a.addEventListener('loadedmetadata', () => setDuration(a.duration || 0))
  }

  function press() {
    setPhase('heating')
    const at = (ms: number, p: Phase) => timers.current.push(window.setTimeout(() => setPhase(p), ms))
    at(900, 'pressing')
    at(2300, 'cooling')
    at(3300, 'pressed')
  }

  async function rackIt() {
    if (!file) return
    const id = uid()
    const audioKey = `audio:${id}`
    await putBlob(audioKey, file)
    let coverKey: string | undefined
    if (cover) {
      coverKey = `cover:${id}`
      await putBlob(coverKey, cover)
    }
    addRecord({
      id,
      title: title.trim() || 'Untitled pressing',
      artist: artist.trim() || 'Unknown artist',
      color,
      accent,
      finish,
      coverKey,
      audioKey,
      duration,
      dust: 0,
      pressedAt: Date.now(),
      plays: 0,
    })
    toast(`“${title || 'Untitled'}” is in your rack.`)
    setView('rack')
  }

  return (
    <section className="press">
      <ol className="steps">
        {(['upload', 'colour', 'press'] as Step[]).map((s, i) => (
          <li key={s} className={step === s ? 'on' : ''}>
            <span>{i + 1}</span> {s === 'upload' ? 'Song' : s === 'colour' ? 'Colour' : 'Press'}
          </li>
        ))}
      </ol>

      {step === 'upload' && (
        <div className="press-grid">
          <label
            className={`drop ${dragOver ? 'over' : ''} ${file ? 'has' : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              setDragOver(true)
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragOver(false)
              const f = e.dataTransfer.files[0]
              if (f) void takeAudio(f)
            }}
          >
            <input
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac"
              data-testid="audio-input"
              onChange={(e) => e.target.files?.[0] && void takeAudio(e.target.files[0])}
            />
            <div className="drop-icon">♪</div>
            <strong>{file ? file.name : 'Drop a song here'}</strong>
            <small>{file ? `${fmt(duration)} · ready to press` : 'or click to choose an mp3, wav, m4a, ogg or flac'}</small>
          </label>

          <div className="fields">
            <label>
              Title
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Song title" />
            </label>
            <label>
              Artist
              <input value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Artist" />
            </label>
            <div className="cover-row">
              <div className="cover-thumb" style={coverUrl ? { backgroundImage: `url(${coverUrl})` } : undefined}>
                {!coverUrl && 'No art'}
              </div>
              <label className="btn ghost small">
                <input
                  type="file"
                  accept="image/*"
                  data-testid="cover-input"
                  onChange={(e) => e.target.files?.[0] && setCover(e.target.files[0])}
                />
                {coverUrl ? 'Change sleeve art' : 'Add sleeve art'}
              </label>
            </div>
            <p className="hint">Art inside the song file is pulled in automatically. It becomes the sleeve and the centre label.</p>
            <button className="btn primary" disabled={!file} onClick={() => setStep('colour')}>
              Choose vinyl colour →
            </button>
          </div>
        </div>
      )}

      {step === 'colour' && (
        <div className="press-grid">
          <div className="preview">
            <VinylSvg color={color} accent={accent} finish={finish} labelUrl={coverUrl} labelText={title} size={340} spinning />
          </div>
          <div className="fields">
            <h3>Vinyl colour</h3>
            <div className="swatches">
              {PRESETS.map((p) => (
                <button
                  key={p.name}
                  className={`swatch ${color === p.color ? 'on' : ''}`}
                  title={p.name}
                  onClick={() => {
                    setColor(p.color)
                    setAccent(p.accent)
                    setFinish(p.finish)
                  }}
                >
                  <VinylSvg color={p.color} accent={p.accent} finish={p.finish} size={54} />
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
            <div className="pickers">
              <label>
                Base <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
              </label>
              <label>
                Swirl and label <input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} />
              </label>
            </div>
            <h3>Finish</h3>
            <div className="seg">
              {FINISHES.map((f) => (
                <button key={f} className={finish === f ? 'on' : ''} onClick={() => setFinish(f)}>
                  {f}
                </button>
              ))}
            </div>
            <div className="row">
              <button className="btn ghost" onClick={() => setStep('upload')}>
                ← Back
              </button>
              <button className="btn primary" onClick={() => setStep('press')}>
                To the press →
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 'press' && (
        <div className="press-grid">
          <div className={`machine ${phase}`}>
            <div className="ram">
              <div className="die top" />
            </div>
            <div className="steam">
              <i />
              <i />
              <i />
            </div>
            <div className="bed">
              <div className="die bottom" />
              <div className="biscuit" style={{ background: color }} />
              <div className="fresh">
                <VinylSvg color={color} accent={accent} finish={finish} labelUrl={coverUrl} labelText={title} size={260} />
              </div>
            </div>
            <div className="machine-plate">SPINDLE PRESSING Co. · No. 7</div>
          </div>
          <div className="fields">
            <h3>{phaseText[phase].title}</h3>
            <p className="hint">{phaseText[phase].body}</p>
            {phase === 'ready' && (
              <div className="row">
                <button className="btn ghost" onClick={() => setStep('colour')}>
                  ← Colour
                </button>
                <button className="btn primary big" onClick={press}>
                  Stamp it
                </button>
              </div>
            )}
            {phase === 'pressed' && (
              <button className="btn primary big" onClick={() => void rackIt()}>
                Sleeve it and put it in the rack
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

const phaseText: Record<Phase, { title: string; body: string }> = {
  ready: { title: 'Ready to press', body: 'A puck of hot vinyl sits on the bottom die with your label. Stamp it to press the grooves.' },
  heating: { title: 'Heating the puck…', body: 'Steam softens the vinyl so it flows into every groove.' },
  pressing: { title: 'Pressing…', body: 'About 100 tonnes squeeze the puck flat between the stampers.' },
  cooling: { title: 'Cooling and trimming…', body: 'Cold water sets the grooves, then the edge is trimmed.' },
  pressed: { title: 'Fresh off the press', body: 'Still warm. Slide it into its sleeve and rack it.' },
}

export const fmt = (s: number) => {
  if (!isFinite(s) || s <= 0) return '0:00'
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}
