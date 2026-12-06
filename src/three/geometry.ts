// Shared turntable dimensions (metres-ish) and tonearm maths, used by both the
// 3D scene and the audio engine so the needle position and playback agree.

export const PLINTH = { w: 0.46, h: 0.075, d: 0.36 }
export const PLATTER_CENTER = { x: -0.05, z: 0.0 }
export const PLATTER_R = 0.152
export const RECORD_R = 0.1515
export const LABEL_R = 0.05
export const LEAD_IN_R = 0.146
export const RUN_OUT_R = 0.064

export const ARM_PIVOT = { x: 0.168, z: -0.118 }
export const ARM_LEN = 0.25

/** Stylus tip position for a tonearm angle (radians, 0 = pointing at the viewer). */
export function stylusAt(angle: number) {
  return { x: ARM_PIVOT.x - ARM_LEN * Math.sin(angle), z: ARM_PIVOT.z + ARM_LEN * Math.cos(angle) }
}

/** Distance from the spindle for a tonearm angle. */
export function radiusAt(angle: number) {
  const p = stylusAt(angle)
  return Math.hypot(p.x - PLATTER_CENTER.x, p.z - PLATTER_CENTER.z)
}

function angleForRadius(r: number) {
  // radius shrinks monotonically as the arm swings in over our range
  let lo = 0
  let hi = 1.2
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (radiusAt(mid) > r) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

export const ARM_REST = 0.02
export const ARM_LEAD_IN = angleForRadius(LEAD_IN_R)
export const ARM_END = angleForRadius(RUN_OUT_R)
export const ARM_MAX = angleForRadius(LABEL_R + 0.004)

/** Groove radius moves linearly with time, which is close enough to real vinyl. */
export function angleForProgress(p: number) {
  const r = LEAD_IN_R + (RUN_OUT_R - LEAD_IN_R) * Math.max(0, Math.min(1, p))
  return angleForRadius(r)
}

export function progressForAngle(a: number) {
  const r = radiusAt(a)
  return Math.max(0, Math.min(1, (r - LEAD_IN_R) / (RUN_OUT_R - LEAD_IN_R)))
}

/** True when the stylus would land on the playable grooves. */
export function overGrooves(a: number) {
  const r = radiusAt(a)
  return r <= LEAD_IN_R + 0.004 && r >= RUN_OUT_R - 0.002
}

export const RPM = 33 + 1 / 3
