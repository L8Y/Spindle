import { useMemo } from 'react'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

const cache = new Map<string, RoundedBoxGeometry>()

/**
 * A box with softened edges, in place of a sharp `boxGeometry`. The radius follows the
 * smallest side, so thin boards get a fine round-over and chunky furniture a fuller one.
 * Faces keep their six material slots, so labels and sleeves print where they did.
 */
export function RBox({ args, radius }: { args: [number, number, number]; radius?: number }) {
  const [w, h, d] = args
  const r = radius ?? Math.min(0.022, Math.min(w, h, d) * 0.28)
  const key = `${w}|${h}|${d}|${r}`
  const geo = useMemo(() => {
    let g = cache.get(key)
    if (!g) {
      g = new RoundedBoxGeometry(w, h, d, r > 0.006 ? 4 : 2, r)
      cache.set(key, g)
    }
    return g
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return <primitive object={geo} attach="geometry" dispose={null} />
}
