import { RBox } from '../three/RBox'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useSpindle } from '../store'
import { CLEAN_SPOT, PRESS_SPOT, WALL, collide, deckSpot, forward, headingTo } from './layout'
import { player, useRoom } from './roomStore'
import { RecordDisc, Sleeve, useRecordTex } from './vinyl3d'

const WALK_SPEED = 1.7
const TURN_SPEED = 2.6
const keys = new Set<string>()

const angleDiff = (a: number, b: number) => {
  let d = a - b
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}

/** where the record sits when it's in your hands */
export function handPosition(out = new THREE.Vector3()) {
  const f = forward(player.h)
  return out.set(player.x + f.x * 0.38, 1.17, player.z + f.z * 0.38)
}

function useKeys() {
  useEffect(() => {
    const typing = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
    }
    const down = (e: KeyboardEvent) => {
      if (typing(e)) return
      const k = e.key.toLowerCase()
      const room = useRoom.getState()
      if (k === 'escape' && room.mode !== 'walk') {
        room.leave()
        return
      }
      if ((k === 'e' || k === 'enter') && room.mode === 'walk' && room.near) {
        room.go(room.near.id, room.near.deckIndex)
        return
      }
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault()
        keys.add(k)
        // walking off breaks out of a station
        if (room.mode !== 'walk' && room.mode !== 'wall') room.leave()
      }
    }
    const up = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase())
    const blur = () => keys.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])
}

export function Player() {
  useKeys()
  const body = useRef<THREE.Group>(null)
  const legL = useRef<THREE.Group>(null)
  const legR = useRef<THREE.Group>(null)
  const armL = useRef<THREE.Group>(null)
  const armR = useRef<THREE.Group>(null)
  const torso = useRef<THREE.Group>(null)
  const stuck = useRef(0)
  const carryPose = useRef(0)

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const room = useRoom.getState()
    const canWalk = room.mode === 'walk' || room.mode === 'wall'
    let fwd = 0
    let turn = 0
    if (canWalk) {
      if (keys.has('w') || keys.has('arrowup')) fwd += 1
      if (keys.has('s') || keys.has('arrowdown')) fwd -= 0.6
      if (keys.has('a') || keys.has('arrowleft')) turn += 1
      if (keys.has('d') || keys.has('arrowright')) turn -= 1
    }
    if ((fwd || turn) && room.nav) room.walkTo(null)
    if ((fwd || turn) && room.mode === 'wall') room.leave()

    let speed = 0
    if (room.nav) {
      const n = room.nav
      const dx = n.x - player.x
      const dz = n.z - player.z
      const d = Math.hypot(dx, dz)
      if (d < 0.05) {
        // arrived: stand still on the spot while turning to face it
        player.x = n.x
        player.z = n.z
        player.speed = 0
        const want = n.h ?? player.h
        const diff = angleDiff(want, player.h)
        player.h += Math.sign(diff) * Math.min(Math.abs(diff), dt * 7)
        if (Math.abs(diff) < 0.03) {
          player.h = want
          room.walkTo(null)
          n.then?.()
        }
      } else {
        const want = headingTo(dx, dz)
        const diff = angleDiff(want, player.h)
        player.h += Math.sign(diff) * Math.min(Math.abs(diff), dt * 7)
        speed = WALK_SPEED * Math.max(0, Math.cos(diff)) * Math.min(1, d / 0.35 + 0.25)
      }
    } else {
      player.h += turn * TURN_SPEED * dt
      speed = fwd * WALK_SPEED
    }

    // ease toward the walking speed, but never carry past a spot we're arriving at
    player.speed += (speed - player.speed) * Math.min(1, dt * 10)
    if (room.nav) {
      const left = Math.hypot(room.nav.x - player.x, room.nav.z - player.z)
      if (left < 0.05) player.speed = 0
      else player.speed = Math.min(player.speed, left / Math.max(dt, 1e-3))
    }
    const f = forward(player.h)
    const nx = player.x + f.x * player.speed * dt
    const nz = player.z + f.z * player.speed * dt
    const c = collide(nx, nz)
    const moved = Math.hypot(c.x - player.x, c.z - player.z)
    // walking into furniture on the way somewhere: give up and step straight there
    if (room.nav && Math.abs(player.speed) > 0.4 && moved < Math.abs(player.speed) * dt * 0.25) {
      stuck.current += dt
      if (stuck.current > 0.6) {
        player.x = room.nav.x
        player.z = room.nav.z
        stuck.current = 0
      }
    } else stuck.current = 0
    player.x = c.x
    player.z = c.z
    player.walk += moved * 3.4 * Math.sign(player.speed || 1)
    player.turning = turn

    // what's in reach
    if (room.mode === 'walk' && !room.nav) {
      const decks = useSpindle.getState().turntables.length
      let near: typeof room.near = null
      if (Math.hypot(player.x - PRESS_SPOT.x, player.z - PRESS_SPOT.z) < 1.0) near = { id: 'press', deckIndex: 0 }
      else if (Math.hypot(player.x - CLEAN_SPOT.x, player.z - CLEAN_SPOT.z) < 1.0) near = { id: 'clean', deckIndex: 0 }
      else if (player.z < WALL.z + 1.6 && Math.abs(player.x) < 3.2) near = { id: 'wall', deckIndex: 0 }
      else if (player.x > 2.4) {
        let best = -1
        let bestD = 0.75
        for (let i = 0; i < Math.min(4, decks + 1); i++) {
          const s = deckSpot(i)
          const d = Math.abs(player.z - s.z)
          if (d < bestD) {
            bestD = d
            best = i
          }
        }
        if (best >= 0) near = { id: 'deck', deckIndex: best }
      }
      room.setNear(near)
    } else if (room.near) room.setNear(null)

    // pose the body
    const g = body.current
    if (!g) return
    g.position.set(player.x, 0, player.z)
    g.rotation.y = player.h
    g.visible = room.mode === 'walk'
    const carrying = !!useSpindle.getState().carrying
    carryPose.current += ((carrying ? 1 : 0) - carryPose.current) * Math.min(1, dt * 8)
    const stride = Math.sin(player.walk) * Math.min(1, Math.abs(player.speed) / 1.2)
    const bob = Math.abs(Math.cos(player.walk)) * 0.025 * Math.min(1, Math.abs(player.speed))
    if (torso.current) torso.current.position.y = bob
    if (legL.current) legL.current.rotation.x = stride * 0.55
    if (legR.current) legR.current.rotation.x = -stride * 0.55
    const cp = carryPose.current
    if (armL.current) {
      armL.current.rotation.x = -stride * 0.45 * (1 - cp) + cp * 1.0
      armL.current.rotation.z = -0.07 + cp * 0.2
    }
    if (armR.current) {
      armR.current.rotation.x = stride * 0.45 * (1 - cp) + cp * 1.0
      armR.current.rotation.z = 0.07 - cp * 0.2
    }
  })

  const skin = '#c58c63'
  const knit = '#c98a2e'
  const cord = '#4a3424'
  return (
    <group ref={body}>
      {/* soft shadow blob that never flickers */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.003, 0]}>
        <circleGeometry args={[0.32, 32]} />
        <meshBasicMaterial color="#000" transparent opacity={0.32} depthWrite={false} />
      </mesh>
      {/* legs */}
      {[
        [legL, -0.09],
        [legR, 0.09],
      ].map(([ref, x]) => (
        <group key={x as number} ref={ref as React.RefObject<THREE.Group>} position={[x as number, 0.9, 0]}>
          <mesh position={[0, -0.42, 0]} castShadow>
            <capsuleGeometry args={[0.07, 0.68, 6, 14]} />
            <meshStandardMaterial color={cord} roughness={0.85} />
          </mesh>
          <mesh position={[0, -0.86, -0.05]} castShadow>
            <RBox args={[0.11, 0.07, 0.25]} />
            <meshStandardMaterial color="#1d140e" roughness={0.5} />
          </mesh>
        </group>
      ))}
      <group ref={torso}>
        {/* hips + body */}
        <RoundedBox args={[0.34, 0.18, 0.21]} radius={0.06} smoothness={4} position={[0, 0.95, 0]} castShadow>
          <meshStandardMaterial color={cord} roughness={0.85} />
        </RoundedBox>
        <RoundedBox args={[0.4, 0.54, 0.24]} radius={0.1} smoothness={4} position={[0, 1.27, 0]} castShadow>
          <meshStandardMaterial color={knit} roughness={0.95} />
        </RoundedBox>
        {/* roll-neck */}
        <mesh position={[0, 1.55, 0]} castShadow>
          <cylinderGeometry args={[0.07, 0.085, 0.08, 20]} />
          <meshStandardMaterial color={knit} roughness={0.95} />
        </mesh>
        {/* head */}
        <mesh position={[0, 1.68, 0]} castShadow>
          <sphereGeometry args={[0.112, 28, 22]} />
          <meshStandardMaterial color={skin} roughness={0.7} />
        </mesh>
        {/* hair, swept back */}
        <mesh position={[0, 1.72, 0.022]} scale={[1.06, 0.92, 1.08]} castShadow>
          <sphereGeometry args={[0.112, 28, 22, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
          <meshStandardMaterial color="#2a1a12" roughness={0.9} />
        </mesh>
        {/* headphones around the neck, because of course */}
        <mesh position={[0, 1.54, 0]} rotation-x={Math.PI / 2}>
          <torusGeometry args={[0.105, 0.012, 10, 32, Math.PI]} />
          <meshStandardMaterial color="#1b1b1d" metalness={0.4} roughness={0.4} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.105, 1.54, -0.02]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.035, 0.035, 0.03, 20]} />
            <meshStandardMaterial color="#8e2a1d" roughness={0.5} />
          </mesh>
        ))}
        {/* arms */}
        {[
          [armL, -0.255],
          [armR, 0.255],
        ].map(([ref, x]) => (
          <group key={x as number} ref={ref as React.RefObject<THREE.Group>} position={[x as number, 1.47, 0]}>
            <mesh position={[0, -0.26, 0]} castShadow>
              <capsuleGeometry args={[0.052, 0.42, 6, 14]} />
              <meshStandardMaterial color={knit} roughness={0.95} />
            </mesh>
            <mesh position={[0, -0.55, 0]} castShadow>
              <sphereGeometry args={[0.048, 16, 12]} />
              <meshStandardMaterial color={skin} roughness={0.7} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  )
}

/** the record in your hands: held up in front of you, or flying to you from wherever it was */
export function CarriedRecord() {
  const carrying = useSpindle((s) => s.carrying)
  const rec = useSpindle((s) => s.records.find((r) => r.id === s.carrying))
  const tex = useRecordTex(rec)
  const g = useRef<THREE.Group>(null)
  const hand = useRef(new THREE.Vector3())
  const from = useRef(new THREE.Vector3())

  useFrame(() => {
    const o = g.current
    if (!o || !carrying) return
    const room = useRoom.getState()
    handPosition(hand.current)
    o.visible = room.mode === 'walk'
    const fly = room.fly
    if (fly && fly.recId === carrying) {
      const t = Math.min(1, (performance.now() - fly.at) / 750)
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
      from.current.set(...fly.from)
      o.position.lerpVectors(from.current, hand.current, e)
      o.position.y += Math.sin(t * Math.PI) * 0.35
      o.rotation.set(0, player.h + (1 - e) * Math.PI * 2, 0)
      o.visible = true
      if (t >= 1) useRoom.setState({ fly: null })
      return
    }
    o.position.copy(hand.current)
    o.rotation.set(0, player.h, 0)
  })

  if (!rec) return null
  return (
    <group ref={g}>
      {/* sleeve facing away from you, record peeking out of the top */}
      <group rotation-y={Math.PI}>
        <Sleeve rec={rec} />
      </group>
      <group position={[0, 0.085, 0.006]} rotation-x={Math.PI / 2}>
        <RecordDisc rec={rec} faces={tex} />
      </group>
    </group>
  )
}
