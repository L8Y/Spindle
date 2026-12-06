import {
  ARM_LEAD_IN,
  ARM_MAX,
  ARM_REST,
  angleForProgress,
  overGrooves,
  progressForAngle,
} from '../three/geometry'
import { sideTimeline, trackAt } from '../lib/sides'

/** one song of the side that's up, ready to play */
export interface SideTrack {
  title: string
  url?: string
  duration: number
}

let ctx: AudioContext | null = null
let crackleBuffers: { hiss: AudioBuffer; pops: AudioBuffer } | null = null

export function audioContext() {
  if (!ctx) {
    // iPhones: play through the silent switch, like a music app
    const nav = navigator as Navigator & { audioSession?: { type: string } }
    try {
      if (nav.audioSession) nav.audioSession.type = 'playback'
    } catch {
      /* older Safari */
    }
    ctx = new AudioContext()
  }
  if (ctx.state !== 'running') void ctx.resume().catch(() => {})
  return ctx
}

/** shown when the browser still won't let a deck make sound */
let notice: ((text: string) => void) | undefined
export function onAudioNotice(fn: (text: string) => void) {
  notice = fn
}

/**
 * Browsers (and the frame this page runs in) only let sound start from a tap or a key.
 * The needle lands a moment after you press Start, so on every tap we wake the audio
 * and give each loaded deck a silent play, which unlocks it for the needle drop.
 */
export function unlockAudio() {
  audioContext()
  decks.forEach((d) => d.prime())
}
if (typeof window !== 'undefined') {
  for (const type of ['pointerdown', 'pointerup', 'keydown', 'touchend'] as const)
    window.addEventListener(type, unlockAudio, { capture: true, passive: true })
}

function makeCrackle(c: AudioContext) {
  const len = c.sampleRate * 6
  const hiss = c.createBuffer(2, len, c.sampleRate)
  const pops = c.createBuffer(2, len, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const h = hiss.getChannelData(ch)
    let last = 0
    for (let i = 0; i < len; i++) {
      // soft brown-ish surface noise
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02
      h[i] = last * 3.2
    }
    const p = pops.getChannelData(ch)
    const count = 6 * 55
    for (let k = 0; k < count; k++) {
      const at = Math.floor(Math.random() * (len - 800))
      const amp = (Math.random() ** 3) * 0.9 + 0.05
      const decay = 40 + Math.random() * 300
      const sign = Math.random() > 0.5 ? 1 : -1
      for (let j = 0; j < 400; j++) p[at + j] += sign * amp * Math.exp(-j / decay) * (Math.random() * 2 - 1)
    }
  }
  return { hiss, pops }
}

export type Speed = 1 | 2 | 3

type Listener = () => void

/** One deck = one turntable's motor, tonearm and sound. */
export class DeckEngine {
  readonly audio = new Audio()
  recordId: string | null = null
  /** record and side the sound is loaded for, like "abc:A" */
  loadedKey = ''
  /** the songs on the side that's up */
  tracks: SideTrack[] = []
  private starts: number[] = []
  /** length of the whole side, bands included */
  duration = 0
  /** where the needle is on the side, in seconds */
  sideTime = 0
  /** the song in the audio element, or -1 */
  private loadedTrack = -1
  /** a seek to make once the song's sound is ready */
  private pendingSeek: number | null = null
  motorOn = false
  /** 0..1 of target speed, ramps like a real platter */
  platter = 0
  speed: Speed = 1
  needleDown = false
  armAngle = ARM_REST
  armTarget = ARM_REST
  /** 0 = needle in groove, 1 = fully cued up */
  armLift = 1
  dragging = false
  dust = 0
  /** spin of the platter, radians, for the 3D view */
  spin = 0
  private pendingDrop: number | null = null
  private listeners = new Set<Listener>()
  private wired = false
  private primed = false
  private blockedTold = false
  /** set just before we pause the sound ourselves, so the pause listener can tell it from the phone's */
  private ownPause = false
  private music?: GainNode
  private hissGain?: GainNode
  private popGain?: GainNode
  private analyser?: AnalyserNode
  private levelBuf?: Float32Array<ArrayBuffer>
  private vu = 0
  onFinished?: (recordId: string) => void
  onNeedleTime?: (recordId: string, seconds: number) => void

  constructor() {
    this.audio.preload = 'auto'
    this.audio.addEventListener('loadedmetadata', () => {
      // the real length beats what was saved at the press
      const i = this.loadedTrack
      const real = this.audio.duration
      if (i >= 0 && this.tracks[i] && Number.isFinite(real) && real > 0 && Math.abs(real - this.tracks[i].duration) > 0.05) {
        this.tracks[i] = { ...this.tracks[i], duration: real }
        this.relayout()
      }
      if (this.pendingSeek !== null) {
        this.audio.currentTime = Math.min(Math.max(0, (this.audio.duration || 0) - 0.05), this.pendingSeek)
        this.pendingSeek = null
      }
      this.emit()
    })
    // a song ran out: the needle rides the quiet band into the next one, or into the run-out
    this.audio.addEventListener('ended', () => {
      const i = this.loadedTrack
      if (i < 0) return
      this.sideTime = this.starts[i] + (this.tracks[i]?.duration ?? 0) + 0.001
      if (this.sideTime >= this.duration - 0.01) this.finish()
    })
    // paused by the phone itself (a call, headphones pulled out, another app's music): lift the
    // needle instead of fighting to keep playing
    this.audio.addEventListener('pause', () => {
      if (this.ownPause) this.ownPause = false
      else if (this.needleDown && !this.audio.ended) this.pauseInPlace()
    })
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  private emit() {
    this.listeners.forEach((l) => l())
  }

  private wire() {
    if (this.wired) return
    const c = audioContext()
    if (!crackleBuffers) crackleBuffers = makeCrackle(c)
    const src = c.createMediaElementSource(this.audio)
    this.music = c.createGain()
    const warmth = c.createBiquadFilter()
    warmth.type = 'lowshelf'
    warmth.frequency.value = 180
    warmth.gain.value = 2.5
    this.analyser = c.createAnalyser()
    this.analyser.fftSize = 1024
    this.levelBuf = new Float32Array(this.analyser.fftSize)
    src.connect(warmth).connect(this.music).connect(c.destination)
    this.music.connect(this.analyser)

    const mk = (buf: AudioBuffer, filterHz: number) => {
      const s = c.createBufferSource()
      s.buffer = buf
      s.loop = true
      const f = c.createBiquadFilter()
      f.type = 'bandpass'
      f.frequency.value = filterHz
      f.Q.value = 0.6
      const g = c.createGain()
      g.gain.value = 0
      s.connect(f).connect(g).connect(c.destination)
      s.start()
      return g
    }
    this.hissGain = mk(crackleBuffers.hiss, 2400)
    this.popGain = mk(crackleBuffers.pops, 3200)
    this.wired = true
  }

  /** a muted play/pause inside a tap, so a later play() from the needle drop is allowed */
  prime() {
    const a = this.audio
    if (this.primed || !a.src || !a.paused) return
    this.primed = true
    a.muted = true
    const done = () => {
      this.blockedTold = false
      if (!this.needleDown) a.pause()
      a.muted = false
    }
    a.play().then(done, () => {
      a.muted = false
      this.primed = false
    })
  }

  private play() {
    const a = this.audio
    if (!a.src) return
    a.play().then(
      () => {
        this.blockedTold = false
      },
      (err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return
        this.primed = false
        if (!this.blockedTold) {
          this.blockedTold = true
          notice?.('Your browser held the sound back. Tap anywhere on the page and it will start.')
        }
      },
    )
  }

  private relayout() {
    const { starts, total } = sideTimeline(this.tracks)
    this.starts = starts
    this.duration = total
  }

  /** put a side's songs on this deck: the record's id and side make the key */
  load(recordId: string | null, key = '', tracks: SideTrack[] = []) {
    // Start may be pressed the moment a record lands, before its sound has loaded: keep that wish
    const wanted = !!recordId && this.recordId === recordId && tracks.length > 0 && (this.motorOn || this.pendingDrop !== null)
    this.hardStop()
    this.primed = false
    this.recordId = recordId
    this.loadedKey = recordId ? key : ''
    this.tracks = recordId ? tracks.map((t) => ({ ...t })) : []
    this.relayout()
    this.sideTime = 0
    this.loadedTrack = -1
    this.pendingSeek = null
    // the first song goes in straight away, so a tap can unlock the sound before the needle lands
    if (!this.cueTrack(0, 0)) this.audio.removeAttribute('src')
    if (wanted) this.start()
    this.emit()
  }

  /** load song i into the audio element and set it to `at` seconds in; false when it has no sound */
  private cueTrack(i: number, at: number) {
    const tr = this.tracks[i]
    if (!tr?.url) return false
    if (this.loadedTrack !== i) {
      this.loadedTrack = i
      this.primed = false
      if (!this.audio.paused) this.ownPause = true
      this.audio.src = tr.url
      this.pendingSeek = at
      this.audio.load()
    } else if (this.audio.readyState >= 1) {
      this.audio.currentTime = Math.min(Math.max(0, (this.audio.duration || tr.duration) - 0.05), at)
    } else this.pendingSeek = at
    return true
  }

  /** the song under the needle, and how far into it */
  get current() {
    if (!this.tracks.length) return null
    const at = trackAt(this.tracks, this.sideTime)
    return { ...at, track: this.tracks[at.index], count: this.tracks.length }
  }

  get progress() {
    if (!this.duration) return 0
    return Math.min(1, this.sideTime / this.duration)
  }
  get playing() {
    return this.needleDown && this.platter > 0.08 && !this.audio.paused
  }
  get armParked() {
    return !this.needleDown && Math.abs(this.armAngle - ARM_REST) < 0.01 && this.pendingDrop === null
  }

  /** 0..1 programme level with VU-meter ballistics, for the needle on the console */
  level() {
    if (!this.analyser || !this.levelBuf) return 0
    this.analyser.getFloatTimeDomainData(this.levelBuf)
    let sum = 0
    for (const v of this.levelBuf) sum += v * v
    const rms = Math.sqrt(sum / this.levelBuf.length)
    const target = Math.min(1, rms * 3.2)
    this.vu += (target - this.vu) * (target > this.vu ? 0.35 : 0.12)
    return this.vu
  }

  /** Start button: motor on, and (like an automatic deck) cue the arm. */
  start() {
    if (!this.recordId) return
    this.wire()
    this.motorOn = true
    this.startedAt = Date.now()
    if (!this.needleDown && !this.dragging && this.pendingDrop === null) {
      const over = overGrooves(this.armAngle)
      const p = over ? progressForAngle(this.armAngle) : 0
      this.dropAt(p)
    }
    this.emit()
  }

  /** the phone's or browser's pause key: lift the needle where it is, so play carries on from there */
  pauseInPlace() {
    if (!this.needleDown && this.pendingDrop === null) return
    this.lift()
    this.armTarget = this.armAngle
    this.emit()
  }

  /** when Start was last pressed, so the media controls follow the deck you used last */
  startedAt = 0

  /** Stop button: lift the needle, return the arm, let the platter coast down. */
  stop() {
    this.lift()
    this.armTarget = ARM_REST
    this.motorOn = false
    this.emit()
  }

  setMotor(on: boolean) {
    if (on) this.wire()
    this.motorOn = on
    this.emit()
  }

  setSpeed(s: Speed) {
    this.speed = s
    this.emit()
  }

  /** Cue lever: lift in place, or lower where the arm is hovering. */
  cue() {
    this.wire()
    if (this.needleDown || this.pendingDrop !== null) {
      this.lift()
      this.armTarget = this.armAngle
    } else if (overGrooves(this.armAngle)) {
      this.dropAt(progressForAngle(this.armAngle))
    }
    this.emit()
  }

  dragStart() {
    this.wire()
    this.dragging = true
    this.lift()
    this.emit()
  }
  dragTo(angle: number) {
    this.armAngle = Math.max(ARM_REST, Math.min(ARM_MAX, angle))
    this.armTarget = this.armAngle
  }
  dragEnd() {
    this.dragging = false
    if (overGrooves(this.armAngle)) {
      this.dropAt(progressForAngle(this.armAngle))
    } else {
      this.armTarget = this.armAngle < ARM_LEAD_IN ? ARM_REST : this.armAngle
    }
    this.emit()
  }

  private dropAt(p: number) {
    this.pendingDrop = p
    this.armTarget = angleForProgress(p)
  }

  private lift() {
    this.needleDown = false
    this.pendingDrop = null
    this.audio.pause()
  }

  private finish() {
    const id = this.recordId
    this.lift()
    this.sideTime = 0
    this.armTarget = ARM_REST
    this.motorOn = false
    this.emit()
    if (id) this.onFinished?.(id)
  }

  hardStop() {
    this.lift()
    this.motorOn = false
    this.platter = 0
    this.armAngle = ARM_REST
    this.armTarget = ARM_REST
    this.armLift = 1
    this.emit()
  }

  private thump() {
    if (!ctx || !this.wired) return
    const c = ctx
    const o = c.createOscillator()
    const g = c.createGain()
    o.frequency.setValueAtTime(70, c.currentTime)
    o.frequency.exponentialRampToValueAtTime(30, c.currentTime + 0.15)
    g.gain.setValueAtTime(0.35, c.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.2)
    o.connect(g).connect(c.destination)
    o.start()
    o.stop(c.currentTime + 0.22)
  }

  tick(dt: number) {
    const target = this.motorOn ? 1 : 0
    const rate = this.motorOn ? 1 / 1.1 : 1 / 1.8
    this.platter += Math.sign(target - this.platter) * Math.min(Math.abs(target - this.platter), rate * dt)
    const rpm = (33 + 1 / 3) * this.speed * this.platter
    this.spin += (rpm / 60) * Math.PI * 2 * dt

    const eff = this.speed * this.platter

    if (this.needleDown) {
      this.armLift = Math.max(0, this.armLift - dt * 4)
      const at = this.tracks.length ? trackAt(this.tracks, this.sideTime) : null
      if (eff > 0.08 && at) {
        if (this.recordId) this.onNeedleTime?.(this.recordId, dt)
        if (at.inBand || !this.tracks[at.index].url) {
          // the quiet band between songs (or a song whose sound is missing): only the surface sings
          if (!this.audio.paused) {
            this.ownPause = true
            this.audio.pause()
          }
          this.sideTime += dt * eff
          if (this.sideTime >= this.duration) this.finish()
        } else {
          if (this.loadedTrack !== at.index) this.cueTrack(at.index, at.into)
          this.audio.preservesPitch = this.platter > 0.995
          this.audio.playbackRate = Math.max(0.0625, eff)
          if (this.audio.paused && !this.blockedTold && !this.audio.ended) this.play()
          // the song's own clock moves the needle while it plays
          if (!this.audio.paused && !this.audio.seeking && this.pendingSeek === null)
            this.sideTime = this.starts[at.index] + this.audio.currentTime
        }
      } else if (!this.audio.paused) {
        this.ownPause = true
        this.audio.pause()
      }
      this.armAngle = angleForProgress(this.progress)
      this.armTarget = this.armAngle
    } else if (!this.dragging) {
      const d = this.armTarget - this.armAngle
      const step = Math.min(Math.abs(d), dt * 0.55)
      this.armAngle += Math.sign(d) * step
      if (this.pendingDrop !== null && Math.abs(d) < 0.002) {
        this.armLift = Math.max(0, this.armLift - dt * 1.6)
        if (this.armLift <= 0) {
          const p = this.pendingDrop
          this.pendingDrop = null
          this.needleDown = true
          this.sideTime = p * this.duration
          const at = this.tracks.length ? trackAt(this.tracks, this.sideTime) : null
          if (at && !at.inBand) this.cueTrack(at.index, at.into)
          this.thump()
          this.emit()
        }
      } else {
        this.armLift = Math.min(1, this.armLift + dt * 3)
      }
    } else {
      this.armLift = Math.min(1, this.armLift + dt * 3)
    }

    if (this.wired && ctx) {
      const live = this.needleDown && eff > 0.08 ? 1 : 0
      const t = ctx.currentTime
      const dirt = this.dust
      this.hissGain!.gain.setTargetAtTime(live * (0.012 + dirt * 0.05), t, 0.05)
      this.popGain!.gain.setTargetAtTime(live * (0.03 + Math.pow(dirt, 1.2) * 0.9), t, 0.05)
    }
  }
}

/** The clunk of a mechanical push button. */
export function clickSound(kind: 'start' | 'stop' | 'small' = 'small') {
  const c = audioContext()
  const t = c.currentTime
  const len = Math.floor(c.sampleRate * 0.06)
  const buf = c.createBuffer(1, len, c.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) {
    const env = Math.exp(-i / (c.sampleRate * (i < c.sampleRate * 0.012 ? 0.002 : 0.006)))
    d[i] = (Math.random() * 2 - 1) * env
  }
  // second, softer clack when the button springs back
  const off = Math.floor(c.sampleRate * 0.035)
  for (let i = off; i < len; i++) d[i] += (Math.random() * 2 - 1) * 0.35 * Math.exp(-(i - off) / (c.sampleRate * 0.002))
  const n = c.createBufferSource()
  n.buffer = buf
  const bp = c.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = kind === 'small' ? 4200 : 2600
  bp.Q.value = 1.4
  const g = c.createGain()
  g.gain.value = kind === 'small' ? 0.5 : 0.8
  n.connect(bp).connect(g).connect(c.destination)
  n.start(t)
  if (kind !== 'small') {
    const o = c.createOscillator()
    o.type = 'sine'
    o.frequency.setValueAtTime(kind === 'start' ? 180 : 120, t)
    o.frequency.exponentialRampToValueAtTime(60, t + 0.05)
    const og = c.createGain()
    og.gain.setValueAtTime(0.25, t)
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.07)
    o.connect(og).connect(c.destination)
    o.start(t)
    o.stop(t + 0.08)
  }
}

/** A soft thud when a record lands on the platter mat. */
export function recordThud() {
  const c = audioContext()
  const t = c.currentTime
  const o = c.createOscillator()
  o.frequency.setValueAtTime(95, t)
  o.frequency.exponentialRampToValueAtTime(45, t + 0.12)
  const g = c.createGain()
  g.gain.setValueAtTime(0.3, t)
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.18)
  o.connect(g).connect(c.destination)
  o.start(t)
  o.stop(t + 0.2)
}

const decks = new Map<string, DeckEngine>()

export function deck(id: string) {
  let d = decks.get(id)
  if (!d) {
    d = new DeckEngine()
    decks.set(id, d)
  }
  return d
}
export const allDecks = () => decks

let last = performance.now()
function step(now: number, cap: number) {
  const dt = Math.min(cap, (now - last) / 1000)
  last = now
  decks.forEach((d) => d.tick(dt))
}
function loop(now: number) {
  step(now, 0.1)
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)
// With the screen off or the tab in the background there are no animation frames, but the
// music keeps playing: keep the decks ticking slowly so a song still ends and play/pause still work.
if (typeof document !== 'undefined')
  setInterval(() => {
    if (document.hidden) step(performance.now(), 1)
  }, 500)
