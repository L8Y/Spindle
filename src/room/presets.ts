import type { VinylFinish } from '../types'

export const PRESETS: { name: string; color: string; accent: string; finish: VinylFinish }[] = [
  { name: 'Classic black', color: '#151517', accent: '#c9a227', finish: 'solid' },
  { name: 'Oxblood', color: '#6d1220', accent: '#f1d3b3', finish: 'solid' },
  { name: 'Deep sea', color: '#163f73', accent: '#8fd0ff', finish: 'marble' },
  { name: 'Sunburst', color: '#f59e0b', accent: '#7c2d12', finish: 'marble' },
  { name: 'Mint', color: '#6fcfa8', accent: '#0f3d3e', finish: 'solid' },
  { name: 'Smoke', color: '#8f9aa6', accent: '#1f2937', finish: 'translucent' },
  { name: 'Lilac', color: '#a98bf5', accent: '#fdf2f8', finish: 'splatter' },
  { name: 'Coke bottle', color: '#3f9b6b', accent: '#e8fff3', finish: 'translucent' },
]

export const FINISHES: VinylFinish[] = ['solid', 'translucent', 'marble', 'splatter']

export const fmt = (s: number) => {
  if (!isFinite(s) || s <= 0) return '0:00'
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}
