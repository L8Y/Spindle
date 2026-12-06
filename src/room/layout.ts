// The record room, in metres. You start in the middle facing the record wall:
// the pressing table is on your left, the turntables on your right and the
// cleaning corner behind you on the left.
//
//            z = -4   ┌──────────── record wall ────────────┐
//                     │                                      │
//   pressing table ▶  │                 you                  │ ◀ turntable console
//                     │                                      │
//   cleaning corner ▶ │                                      │
//            z = +4   └─────────────── door ─────────────────┘
//                   x = -4.5                               x = +4.5

export const ROOM = { minX: -4.5, maxX: 4.5, minZ: -4, maxZ: 4, h: 3 }
export const PLAYER_R = 0.28
export const SPAWN = { x: 0, z: 1.1, h: 0 }

/** heading h: 0 faces -z (the record wall). forward = (-sin h, -cos h) */
export const forward = (h: number) => ({ x: -Math.sin(h), z: -Math.cos(h) })
export const headingTo = (dx: number, dz: number) => Math.atan2(-dx, -dz)

export type StationId = 'press' | 'wall' | 'deck' | 'clean'

export interface Box {
  x0: number
  x1: number
  z0: number
  z1: number
}

// --- pressing table, against the left wall
export const PRESS_TABLE = { x: -3.95, z: -0.6, w: 1.0, d: 2.2, h: 0.86 } // w along x, d along z
export const PRESS_SPOT = { x: -2.95, z: -0.6, h: Math.PI / 2 } // facing -x

// --- record wall, on the back wall
export const WALL = {
  z: ROOM.minZ,
  rows: [1.62, 1.12, 0.62], // ledge heights
  x0: -2.88,
  pitch: 0.36,
  perRow: 17,
}
export const SLEEVE = 0.315
export const WALL_SPOT = { x: 0, z: -2.9, h: 0 }

/** slot order fills the middle of the eye-level row first, then works outwards */
export function wallSlot(i: number) {
  const order = [1, 0, 2]
  const per = WALL.perRow
  const row = order[Math.floor(i / per) % 3]
  const k = i % per
  const mid = (per - 1) / 2
  const step = Math.ceil(k / 2) * (k % 2 ? 1 : -1)
  const col = mid + step
  return {
    x: WALL.x0 + col * WALL.pitch,
    y: WALL.rows[row] + SLEEVE / 2 + 0.012,
    z: WALL.z + 0.09,
  }
}
export const WALL_CAPACITY = WALL.perRow * 3

// --- turntable console, a long credenza on the right wall
export const CREDENZA = { x: 4.17, z: -0.3, w: 0.62, d: 3.9, h: 0.66 }
/** one slot per turntable; the record you carry is set down on the left of each */
export const DECK_SLOTS = [-1.55, -0.6, 0.35, 1.3]
export const DECK_X = 4.16
export const DECK_Y = CREDENZA.h
/** turntables face the room: their front (local +z) points to world -x */
export const DECK_ROT = -Math.PI / 2
export const deckSpot = (i: number) => ({ x: 3.1, z: DECK_SLOTS[i] ?? 0, h: -Math.PI / 2 })

// --- cleaning corner, front left
export const CLEAN_TABLE = { x: -3.85, z: 2.75, r: 0.55, h: 0.8 }
export const CLEAN_SPOT = { x: -2.85, z: 2.75, h: Math.PI / 2 }

export const SPEAKERS = [
  { x: 4.1, z: CREDENZA.z - CREDENZA.d / 2 - 0.42 },
  { x: 4.1, z: CREDENZA.z + CREDENZA.d / 2 + 0.42 },
]
export const ARMCHAIR = { x: 1.9, z: 2.9, h: 2.5 }

/** furniture you can't walk through */
export const OBSTACLES: Box[] = [
  { x0: PRESS_TABLE.x - PRESS_TABLE.w / 2, x1: PRESS_TABLE.x + PRESS_TABLE.w / 2, z0: PRESS_TABLE.z - PRESS_TABLE.d / 2, z1: PRESS_TABLE.z + PRESS_TABLE.d / 2 },
  { x0: CREDENZA.x - CREDENZA.w / 2, x1: ROOM.maxX, z0: CREDENZA.z - CREDENZA.d / 2, z1: CREDENZA.z + CREDENZA.d / 2 },
  { x0: CLEAN_TABLE.x - CLEAN_TABLE.r, x1: CLEAN_TABLE.x + CLEAN_TABLE.r, z0: CLEAN_TABLE.z - CLEAN_TABLE.r, z1: CLEAN_TABLE.z + CLEAN_TABLE.r },
  ...SPEAKERS.map((s) => ({ x0: s.x - 0.22, x1: s.x + 0.22, z0: s.z - 0.2, z1: s.z + 0.2 })),
  { x0: ARMCHAIR.x - 0.45, x1: ARMCHAIR.x + 0.45, z0: ARMCHAIR.z - 0.45, z1: ARMCHAIR.z + 0.45 },
  { x0: WALL.x0 - 0.3, x1: -WALL.x0 + 0.3, z0: ROOM.minZ, z1: ROOM.minZ + 0.22 },
]

/** keep a circle of radius r out of walls and furniture */
export function collide(x: number, z: number, r = PLAYER_R) {
  x = Math.max(ROOM.minX + r, Math.min(ROOM.maxX - r, x))
  z = Math.max(ROOM.minZ + r, Math.min(ROOM.maxZ - r, z))
  for (const b of OBSTACLES) {
    const cx = Math.max(b.x0, Math.min(b.x1, x))
    const cz = Math.max(b.z0, Math.min(b.z1, z))
    const dx = x - cx
    const dz = z - cz
    const d = Math.hypot(dx, dz)
    if (d < r) {
      if (d > 1e-5) {
        x = cx + (dx / d) * r
        z = cz + (dz / d) * r
      } else {
        // centre is inside the box: push out the shortest way
        const opts = [
          { x: b.x0 - r, z, d: x - b.x0 },
          { x: b.x1 + r, z, d: b.x1 - x },
          { x, z: b.z0 - r, d: z - b.z0 },
          { x, z: b.z1 + r, d: b.z1 - z },
        ].sort((a, c) => a.d - c.d)
        x = opts[0].x
        z = opts[0].z
      }
    }
  }
  return { x, z }
}

export interface Pose {
  target: [number, number, number]
  /** unit vector from the target toward the camera */
  dir: [number, number, number]
  /** preferred distance */
  dist: number
  /** half the width and height (metres, at the target) that must stay in view */
  fitW: number
  fitH: number
}

const norm = (v: [number, number, number]): [number, number, number] => {
  const l = Math.hypot(...v)
  return [v[0] / l, v[1] / l, v[2] / l]
}

export const PRESS_POSE: Pose = {
  target: [PRESS_TABLE.x + 0.06, 1.24, PRESS_TABLE.z],
  dir: norm([1, 0.42, 0]),
  dist: 1.75,
  fitW: 0.75,
  fitH: 0.62,
}

export const CLEAN_POSE: Pose = {
  target: [CLEAN_TABLE.x + 0.05, CLEAN_TABLE.h + 0.06, CLEAN_TABLE.z],
  dir: norm([1, 1.05, 0]),
  dist: 0.95,
  fitW: 0.34,
  fitH: 0.27,
}

/** deck poses are built from the deck's own frame (see Deck3D) */
export const DECK_LOCAL_TARGET: [number, number, number] = [-0.16, 0.09, 0.03]
export const DECK_LOCAL_DIR = norm([0, 0.62, 0.78])
export const DECK_FIT = { dist: 0.92, fitW: 0.46, fitH: 0.26 }

export function deckPose(i: number): Pose {
  // local -> world for a rotation of -90° about y: (x, y, z) -> (-z, y, x)
  const t = DECK_LOCAL_TARGET
  const d = DECK_LOCAL_DIR
  const z = DECK_SLOTS[i] ?? 0
  return {
    target: [DECK_X - t[2], DECK_Y + t[1], z + t[0]],
    dir: [-d[2], d[1], d[0]],
    ...DECK_FIT,
  }
}

export function wallPose(x: number): Pose {
  return { target: [x, 1.29, WALL.z + 0.1], dir: norm([0, 0.2, 1]), dist: 2.6, fitW: 1.55, fitH: 0.72 }
}

/**
 * Where the camera goes so a pose's subject fills the free part of the screen:
 * W x H canvas, P pixels covered by the side panel, S by the bottom sheet.
 * The camera's view offset puts the target in the middle of what's left.
 */
/** vertical field of view for what the canvas shows: wider on tall screens so rooms don't feel like a keyhole */
export function visibleFov(W: number, H: number) {
  const a = W / Math.max(1, H)
  return a >= 1 ? 45 : Math.min(62, 45 + (1 - a) * 32)
}

/** fov over the whole virtual frame (panel included) so the part we show keeps `fovDeg` */
export function frameFov(fovDeg: number, H: number, S: number) {
  const tanV = Math.tan((fovDeg * Math.PI) / 360)
  return (Math.atan((tanV * (H + S)) / Math.max(1, H)) * 360) / Math.PI
}

/** highest the camera may sit, a little under the ceiling beams */
export const CAM_MAX_Y = ROOM.h - 0.3

export function framePose(pose: Pose, fovDeg: number, W: number, H: number, P: number, S: number): [number, number, number] {
  const tanV = Math.tan((fovDeg * Math.PI) / 360)
  const freeW = Math.max(120, W - P)
  const freeH = Math.max(120, H - S)
  const d = Math.max(pose.dist, (pose.fitW * H) / (0.9 * freeW * tanV), (pose.fitH * H) / (0.9 * freeH * tanV))
  const t = pose.target
  const v = pose.dir
  if (t[1] + v[1] * d <= CAM_MAX_Y) return [t[0] + v[0] * d, t[1] + v[1] * d, t[2] + v[2] * d]
  // too high: keep the distance but come in lower, so we stay under the ceiling
  const hl = Math.hypot(v[0], v[2]) || 1
  const sinE = Math.max(0, (CAM_MAX_Y - t[1]) / d)
  const cosE = Math.sqrt(1 - sinE * sinE)
  return [t[0] + (v[0] / hl) * cosE * d, CAM_MAX_Y, t[2] + (v[2] / hl) * cosE * d]
}
