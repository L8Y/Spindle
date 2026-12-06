// Synthesises a short lo-fi groove so a fresh install has a record to play.

function encodeWav(buf: AudioBuffer) {
  const ch = buf.numberOfChannels
  const len = buf.length * ch * 2 + 44
  const out = new DataView(new ArrayBuffer(len))
  const w = (o: number, s: string) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)))
  w(0, 'RIFF'); out.setUint32(4, len - 8, true); w(8, 'WAVE'); w(12, 'fmt ')
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true)
  out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate * ch * 2, true)
  out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, len - 44, true)
  const data = [...Array(ch)].map((_, i) => buf.getChannelData(i))
  let o = 44
  for (let i = 0; i < buf.length; i++)
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, data[c][i]))
      out.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true)
      o += 2
    }
  return new Blob([out], { type: 'audio/wav' })
}

/** the house band's three songs: Side A has the first two, Side B the third */
export const DEMO_SONGS = [
  { title: 'First Light', bpm: 84, bars: 16, chords: [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 65]] },
  { title: 'Monsoon Window', bpm: 74, bars: 12, chords: [[50, 53, 57, 60], [55, 58, 62, 65], [46, 50, 53, 57], [57, 61, 64, 67]] },
  { title: 'Night Market', bpm: 96, bars: 16, chords: [[48, 52, 55, 59], [57, 60, 64, 67], [50, 53, 57, 60], [55, 59, 62, 65]] },
]
export const demoLength = (i: number) => DEMO_SONGS[i].bars * 4 * (60 / DEMO_SONGS[i].bpm)

export async function makeDemoTrack(variant = 0): Promise<Blob> {
  const song = DEMO_SONGS[variant] ?? DEMO_SONGS[0]
  const sr = 22050
  const bpm = song.bpm
  const beat = 60 / bpm
  const bars = song.bars
  const dur = bars * 4 * beat
  const c = new OfflineAudioContext(2, Math.ceil(sr * dur), sr)
  const master = c.createGain()
  master.gain.value = 0.55
  const lp = c.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 5200
  master.connect(lp).connect(c.destination)

  const chords = song.chords
  const hz = (m: number) => 440 * 2 ** ((m - 69) / 12)

  for (let bar = 0; bar < bars; bar++) {
    const t0 = bar * 4 * beat
    const chord = chords[bar % 4]
    // electric-piano pad
    chord.forEach((n, i) => {
      for (const hit of [0, 2.5]) {
        const o = c.createOscillator()
        o.type = 'triangle'
        o.frequency.value = hz(n)
        o.detune.value = (i - 1.5) * 4
        const g = c.createGain()
        const s = t0 + hit * beat
        g.gain.setValueAtTime(0, s)
        g.gain.linearRampToValueAtTime(0.07, s + 0.02)
        g.gain.exponentialRampToValueAtTime(0.004, s + beat * 2.4)
        o.connect(g).connect(master)
        o.start(s)
        o.stop(s + beat * 2.5)
      }
    })
    // bass
    const bass = c.createOscillator()
    bass.type = 'sine'
    bass.frequency.value = hz(chord[0] - 12)
    const bg = c.createGain()
    bg.gain.setValueAtTime(0.0001, t0)
    bg.gain.exponentialRampToValueAtTime(0.32, t0 + 0.03)
    bg.gain.exponentialRampToValueAtTime(0.02, t0 + beat * 3.8)
    bass.connect(bg).connect(master)
    bass.start(t0)
    bass.stop(t0 + 4 * beat)
    // drums
    for (let b = 0; b < 4; b++) {
      const s = t0 + b * beat
      if (b === 0 || b === 2) {
        const k = c.createOscillator()
        k.frequency.setValueAtTime(120, s)
        k.frequency.exponentialRampToValueAtTime(40, s + 0.12)
        const kg = c.createGain()
        kg.gain.setValueAtTime(0.7, s)
        kg.gain.exponentialRampToValueAtTime(0.001, s + 0.3)
        k.connect(kg).connect(master)
        k.start(s)
        k.stop(s + 0.32)
      } else {
        const len = Math.floor(sr * 0.2)
        const nb = c.createBuffer(1, len, sr)
        const d = nb.getChannelData(0)
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.05))
        const n = c.createBufferSource()
        n.buffer = nb
        const ng = c.createGain()
        ng.gain.value = 0.22
        n.connect(ng).connect(master)
        n.start(s)
      }
      for (const off of [0, 0.5]) {
        const len = Math.floor(sr * 0.04)
        const hb = c.createBuffer(1, len, sr)
        const d = hb.getChannelData(0)
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.008))
        const h = c.createBufferSource()
        h.buffer = hb
        const hp = c.createBiquadFilter()
        hp.type = 'highpass'
        hp.frequency.value = 7000
        const hg = c.createGain()
        hg.gain.value = 0.12
        h.connect(hp).connect(hg).connect(master)
        h.start(s + off * beat + (off ? 0.03 : 0))
      }
    }
  }
  return encodeWav(await c.startRendering())
}

/** A simple printed sleeve for the demo record. */
export async function makeDemoCover(): Promise<Blob> {
  const cv = document.createElement('canvas')
  cv.width = cv.height = 600
  const g = cv.getContext('2d')!
  const grd = g.createLinearGradient(0, 0, 600, 600)
  grd.addColorStop(0, '#f2a65a')
  grd.addColorStop(1, '#c2410c')
  g.fillStyle = grd
  g.fillRect(0, 0, 600, 600)
  g.fillStyle = 'rgba(255,240,220,0.9)'
  g.beginPath()
  g.arc(300, 330, 150, Math.PI, 0)
  g.fill()
  for (let i = 0; i < 7; i++) {
    g.fillStyle = `rgba(40,20,10,${0.08 + i * 0.05})`
    g.fillRect(0, 360 + i * 34, 600, 20)
  }
  g.fillStyle = '#2b140a'
  g.font = 'bold 54px Georgia, serif'
  g.fillText('First Light', 40, 90)
  g.font = '28px Georgia, serif'
  g.fillText('The Spindle House Band', 40, 132)
  return new Promise((res) => cv.toBlob((b) => res(b!), 'image/jpeg', 0.9))
}
