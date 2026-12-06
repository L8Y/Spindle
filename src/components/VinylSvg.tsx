import { useId, useMemo } from 'react'
import type { VinylFinish } from '../types'

interface Props {
  color: string
  accent: string
  finish: VinylFinish
  labelUrl?: string
  labelText?: string
  size?: number
  spinning?: boolean
  pressed?: boolean
  className?: string
}

export function VinylSvg({ color, accent, finish, labelUrl, labelText, size = 240, spinning, pressed = true, className }: Props) {
  const id = useId().replace(/:/g, '')
  const dots = useMemo(
    () =>
      Array.from({ length: 70 }, (_, i) => {
        const a = (i * 137.5 * Math.PI) / 180
        const r = 22 + ((i * 53) % 74)
        return { x: 100 + Math.cos(a) * r, y: 100 + Math.sin(a) * r, s: 1 + ((i * 7) % 5) }
      }),
    [],
  )
  return (
    <svg
      viewBox="0 0 200 200"
      width={size}
      height={size}
      className={`${className ?? ''} ${spinning ? 'spin' : ''}`}
      role="img"
      aria-label="vinyl record"
    >
      <defs>
        <radialGradient id={`sheen-${id}`} cx="35%" cy="30%" r="80%">
          <stop offset="0%" stopColor="#fff" stopOpacity={0.22} />
          <stop offset="45%" stopColor="#fff" stopOpacity={0.02} />
          <stop offset="100%" stopColor="#000" stopOpacity={0.25} />
        </radialGradient>
        <filter id={`marble-${id}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="3" seed="7" />
          <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 2.2 -0.9" />
        </filter>
        <clipPath id={`disc-${id}`}>
          <circle cx="100" cy="100" r="98" />
        </clipPath>
        <clipPath id={`label-${id}`}>
          <circle cx="100" cy="100" r="33" />
        </clipPath>
        <linearGradient id={`glint-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0.38" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="0.62" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g clipPath={`url(#disc-${id})`} opacity={finish === 'translucent' ? 0.8 : 1}>
        <circle cx="100" cy="100" r="98" fill={color} />
        {finish === 'marble' && (
          <rect width="200" height="200" fill={accent} filter={`url(#marble-${id})`} opacity={0.9} />
        )}
        {finish === 'splatter' &&
          dots.map((d, i) => <circle key={i} cx={d.x} cy={d.y} r={d.s} fill={i % 3 ? accent : '#ffffff'} opacity={0.9} />)}
        {pressed &&
          Array.from({ length: 30 }, (_, i) => (
            <circle
              key={i}
              cx="100"
              cy="100"
              r={38 + i * 2}
              fill="none"
              stroke={i % 9 === 8 ? '#000' : '#fff'}
              strokeOpacity={i % 9 === 8 ? 0.35 : 0.05}
              strokeWidth={i % 9 === 8 ? 1.4 : 0.6}
            />
          ))}
        <circle cx="100" cy="100" r="98" fill={`url(#sheen-${id})`} />
        {pressed && <rect width="200" height="200" fill={`url(#glint-${id})`} />}
      </g>
      <circle cx="100" cy="100" r="98" fill="none" stroke="#000" strokeOpacity={0.35} />
      <g clipPath={`url(#label-${id})`}>
        <circle cx="100" cy="100" r="33" fill={accent} />
        {labelUrl && <image href={labelUrl} x="67" y="67" width="66" height="66" preserveAspectRatio="xMidYMid slice" />}
        {!labelUrl && labelText && (
          <text x="100" y="92" textAnchor="middle" fontSize="7" fill="#fff" fontFamily="Georgia, serif">
            {labelText.slice(0, 18)}
          </text>
        )}
      </g>
      <circle cx="100" cy="100" r="2.6" fill="#0b0b0c" />
    </svg>
  )
}
