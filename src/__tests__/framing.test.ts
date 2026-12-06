import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import {
  CLEAN_POSE,
  CLEAN_TABLE,
  DECK_SLOTS,
  DECK_X,
  DECK_Y,
  PRESS_POSE,
  PRESS_TABLE,
  ROOM,
  deckPose,
  frameFov,
  framePose,
  visibleFov,
  wallPose,
  type Pose,
} from '../room/layout'

// The screens we design for, with the space the station panel takes on each.
const SCREENS = [
  { name: 'laptop', W: 1440, H: 900, P: 20 + 360 + 20, S: 0 },
  { name: 'small laptop', W: 1280, H: 720, P: 400, S: 0 },
  { name: 'tablet', W: 820, H: 1180, P: 0, S: Math.round(1180 * 0.56) + 12 },
  { name: 'phone', W: 390, H: 844, P: 0, S: Math.round(844 * 0.56) + 12 },
]

/** project points the way CameraRig sets the camera up, in canvas pixels */
function project(pose: Pose, s: (typeof SCREENS)[number], pts: [number, number, number][]) {
  const fov = visibleFov(s.W, s.H)
  const cam = new THREE.PerspectiveCamera(frameFov(fov, s.H, s.S), (s.W + s.P) / (s.H + s.S), 0.05, 40)
  if (s.P || s.S) cam.setViewOffset(s.W + s.P, s.H + s.S, s.P, s.S, s.W, s.H)
  cam.updateProjectionMatrix()
  cam.position.set(...framePose(pose, fov, s.W, s.H, s.P, s.S))
  cam.lookAt(new THREE.Vector3(...pose.target))
  cam.updateMatrixWorld()
  return {
    cam: cam.position.toArray(),
    px: pts.map((p) => {
      const v = new THREE.Vector3(...p).project(cam)
      return [((v.x + 1) / 2) * s.W, ((1 - v.y) / 2) * s.H]
    }),
  }
}

function expectFramed(name: string, pose: Pose, pts: [number, number, number][]) {
  for (const s of SCREENS) {
    const { cam, px } = project(pose, s, pts)
    // camera stays inside the room
    expect(cam[0], `${name} on ${s.name}: camera x`).toBeGreaterThan(ROOM.minX)
    expect(cam[0], `${name} on ${s.name}: camera x`).toBeLessThan(ROOM.maxX)
    expect(cam[1], `${name} on ${s.name}: camera height`).toBeLessThan(ROOM.h)
    const freeW = s.W - s.P
    const freeH = s.H - s.S
    // keep clear of the top plaques too
    const top = 20 + 48
    for (const [x, y] of px) {
      expect(x, `${name} on ${s.name}: x`).toBeGreaterThan(0)
      expect(x, `${name} on ${s.name}: x`).toBeLessThan(freeW)
      expect(y, `${name} on ${s.name}: y`).toBeGreaterThan(s.S ? top : top * 0.5)
      expect(y, `${name} on ${s.name}: y`).toBeLessThan(freeH)
    }
    // and the subject is centred in the free area, within a tenth of it
    const xs = px.map((p) => p[0])
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2
    expect(Math.abs(cx - freeW / 2), `${name} on ${s.name}: centred`).toBeLessThan(freeW * 0.1)
  }
}

describe('station framing', () => {
  it('the press fills the free part of the screen', () => {
    const t = PRESS_TABLE
    expectFramed('press', PRESS_POSE, [
      [t.x - 0.21, t.h, t.z - 0.26],
      [t.x - 0.21, t.h, t.z + 0.26],
      [t.x + 0.21, t.h, t.z - 0.26],
      [t.x + 0.21, t.h, t.z + 0.26],
      [t.x, t.h + 0.82, t.z],
      [t.x + 0.12, t.h, t.z + 0.62],
      [t.x + 0.14, t.h, t.z - 0.6],
    ])
  })

  it('each turntable, the record beside it and the now playing stand are in view', () => {
    DECK_SLOTS.forEach((z, i) => {
      const w = (x: number, y: number, lz: number): [number, number, number] => [DECK_X - lz, DECK_Y + y, z + x]
      expectFramed(`deck ${i + 1}`, deckPose(i), [w(-0.23, 0, 0.18), w(0.23, 0, 0.18), w(-0.23, 0, -0.18), w(0.23, 0, -0.18), w(0, 0.15, -0.18), w(-0.59, 0, 0.04), w(0.23, 0.08, 0.18), w(0.45, 0, 0), w(0.36, 0.24, -0.1)])
    })
  })

  it('the cleaning machine is in view', () => {
    const t = CLEAN_TABLE
    const w = (lx: number, y: number, lz: number): [number, number, number] => [t.x + lz, t.h + y, t.z - lx]
    expectFramed('clean', CLEAN_POSE, [w(-0.21, 0, 0.19), w(0.21, 0, 0.19), w(-0.21, 0, -0.19), w(0.21, 0, -0.19), w(-0.28, 0.18, -0.06), w(0.3, 0, -0.12)])
  })

  it('the wall shows its three ledges', () => {
    const z = -3.91
    expectFramed('wall', wallPose(0), [
      [-1.4, 0.63, z],
      [1.4, 0.63, z],
      [-1.4, 1.95, z],
      [1.4, 1.95, z],
    ])
  })
})
