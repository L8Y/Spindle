import { useEffect, useRef } from 'react'
import type { DeckEngine } from '../audio/engine'

/** An analogue VU meter whose needle follows the music. */
export function VuMeter({ eng, label = 'VU' }: { eng: DeckEngine; label?: string }) {
  const needle = useRef<SVGLineElement>(null)
  useEffect(() => {
    let raf = 0
    let a = -48
    const loop = () => {
      const lvl = eng.playing ? eng.level() : 0
      const target = -48 + lvl * 96
      a += (target - a) * 0.25
      needle.current?.setAttribute('transform', `rotate(${a.toFixed(2)} 100 118)`)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [eng])

  const ticks = Array.from({ length: 13 }, (_, i) => {
    const deg = -48 + i * 8
    const r = (deg * Math.PI) / 180
    const red = i >= 10
    return (
      <line
        key={i}
        x1={100 + Math.sin(r) * 84}
        y1={118 - Math.cos(r) * 84}
        x2={100 + Math.sin(r) * (i % 2 ? 77 : 72)}
        y2={118 - Math.cos(r) * (i % 2 ? 77 : 72)}
        stroke={red ? '#a3261b' : '#2b2118'}
        strokeWidth={i % 2 ? 1 : 1.8}
      />
    )
  })
  const nums = ['-20', '-10', '-7', '-5', '-3', '0', '+3']
  return (
    <svg className="vu" viewBox="0 0 200 128" role="img" aria-label="VU meter">
      <defs>
        <radialGradient id="vuface" cx="50%" cy="90%" r="90%">
          <stop offset="0" stopColor="#fff4d6" />
          <stop offset="1" stopColor="#e6cf9c" />
        </radialGradient>
      </defs>
      <rect x="2" y="2" width="196" height="124" rx="10" fill="url(#vuface)" stroke="#d9a521" strokeWidth="3" />
      <path d="M 37 55 A 84 84 0 0 1 163 55" fill="none" stroke="#2b2118" strokeWidth="1" opacity="0.6" />
      <path d="M 141 43 A 84 84 0 0 1 163 55" fill="none" stroke="#a3261b" strokeWidth="5" />
      {ticks}
      {nums.map((n, i) => {
        const deg = -48 + i * 16
        const r = (deg * Math.PI) / 180
        return (
          <text key={n} x={100 + Math.sin(r) * 62} y={121 - Math.cos(r) * 62} fontSize="9" textAnchor="middle" fill={i > 4 ? '#a3261b' : '#2b2118'} fontFamily="Courier Prime, Courier New, monospace">
            {n}
          </text>
        )
      })}
      <text x="100" y="92" textAnchor="middle" fontSize="15" fontFamily="DM Serif Display, Georgia, serif" fill="#2b2118">
        {label}
      </text>
      <line ref={needle} x1="100" y1="118" x2="100" y2="30" stroke="#1a120c" strokeWidth="1.6" strokeLinecap="round" transform="rotate(-48 100 118)" />
      <rect x="70" y="112" width="60" height="14" rx="3" fill="#7a1c26" />
      <circle cx="100" cy="118" r="5" fill="#1a120c" />
    </svg>
  )
}
