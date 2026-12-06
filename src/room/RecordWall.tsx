import { RBox } from '../three/RBox'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { VinylRecord } from '../types'
import { useSpindle } from '../store'
import { SLEEVE, WALL, WALL_CAPACITY, wallSlot } from './layout'
import { useRoom } from './roomStore'
import { Sleeve } from './vinyl3d'
import { plateTexture } from './textures'

/** records that are neither on a platter nor in your hands, newest first */
export function useWallRecords() {
  const records = useSpindle((s) => s.records)
  const turntables = useSpindle((s) => s.turntables)
  const carrying = useSpindle((s) => s.carrying)
  return useMemo(() => {
    const out = new Set(turntables.map((t) => t.recordId).filter(Boolean))
    return [...records].filter((r) => !out.has(r.id) && r.id !== carrying).sort((a, b) => b.pressedAt - a.pressedAt)
  }, [records, turntables, carrying])
}

/** take a record off the wall: it flies from its slot into your hands */
export function bringToMe(rec: VinylRecord) {
  const wall = (() => {
    const s = useSpindle.getState()
    const out = new Set(s.turntables.map((t) => t.recordId).filter(Boolean))
    return [...s.records].filter((r) => !out.has(r.id) && r.id !== s.carrying).sort((a, b) => b.pressedAt - a.pressedAt)
  })()
  const i = wall.findIndex((r) => r.id === rec.id)
  const slot = i >= 0 && i < WALL_CAPACITY ? wallSlot(i) : { x: 0, y: 1.2, z: WALL.z + 0.1 }
  useSpindle.getState().pickUp(rec.id)
  useRoom.getState().flyIn(rec.id, [slot.x, slot.y, slot.z])
}

export function RecordWall() {
  const wall = useWallRecords()
  const shown = wall.slice(0, WALL_CAPACITY)
  const plaque = useMemo(() => plateTexture('THE  WALL', '#141a3f', '#f2a516', 512, 96), [])
  const x0 = WALL.x0 - 0.2
  const x1 = -WALL.x0 + 0.2
  const w = x1 - x0
  return (
    <group>
      {/* painted oxblood backing board */}
      <mesh position={[0, 1.24, WALL.z + 0.04]} receiveShadow>
        <RBox args={[w + 0.12, 1.86, 0.024]} />
        <meshStandardMaterial color="#3f0f17" roughness={0.5} />
      </mesh>
      {/* saffron trim top and bottom */}
      {[0.31, 2.17].map((y) => (
        <mesh key={y} position={[0, y, WALL.z + 0.056]}>
          <RBox args={[w + 0.12, 0.03, 0.016]} />
          <meshStandardMaterial color="#e0a21c" metalness={0.35} roughness={0.35} />
        </mesh>
      ))}
      <mesh position={[0, 2.3, WALL.z + 0.06]}>
        <planeGeometry args={[0.5, 0.094]} />
        <meshStandardMaterial map={plaque} metalness={0.6} roughness={0.35} />
      </mesh>
      {/* picture light over the wall */}
      <mesh position={[0, 2.22, WALL.z + 0.18]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.03, 0.03, w * 0.7, 24]} />
        <meshStandardMaterial color="#c9a259" metalness={0.85} roughness={0.3} />
      </mesh>
      <mesh position={[0, 2.2, WALL.z + 0.195]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.012, 0.012, w * 0.68, 12]} />
        <meshStandardMaterial color="#fff1d6" emissive="#ffd9a0" emissiveIntensity={2.5} toneMapped={false} />
      </mesh>
      {WALL.rows.map((y) => (
        <group key={y}>
          {/* ledge and its lip */}
          <mesh position={[0, y - 0.012, WALL.z + 0.09]} castShadow receiveShadow>
            <RBox args={[w, 0.024, 0.12]} />
            <meshStandardMaterial color="#0d5f5c" roughness={0.45} />
          </mesh>
          <mesh position={[0, y + 0.014, WALL.z + 0.144]} castShadow>
            <RBox args={[w, 0.03, 0.012]} />
            <meshStandardMaterial color="#e0a21c" metalness={0.3} roughness={0.4} />
          </mesh>
        </group>
      ))}
      {shown.map((r, i) => (
        <WallSleeve key={r.id} rec={r} slot={i} />
      ))}
    </group>
  )
}

function WallSleeve({ rec, slot }: { rec: VinylRecord; slot: number }) {
  const p = wallSlot(slot)
  const g = useRef<THREE.Group>(null)
  const [hover, setHover] = useState(false)
  const pull = useRef(0)
  useFrame((_, dt) => {
    pull.current += ((hover ? 1 : 0) - pull.current) * Math.min(1, dt * 12)
    if (!g.current) return
    // tip forward off the ledge when you point at it
    g.current.position.z = p.z + pull.current * 0.05
    g.current.position.y = p.y + pull.current * 0.02
    g.current.rotation.x = -0.07 + pull.current * 0.1
  })
  return (
    <group
      ref={g}
      position={[p.x, p.y, p.z]}
      onPointerOver={(e) => {
        e.stopPropagation()
        setHover(true)
        document.body.style.cursor = 'pointer'
        useRoom.getState().setHover(`Bring “${rec.title}” to you`)
      }}
      onPointerOut={() => {
        setHover(false)
        document.body.style.cursor = ''
        useRoom.getState().setHover(null)
      }}
      onClick={(e) => {
        e.stopPropagation()
        if (e.delta > 6) return
        useRoom.getState().setHover(null)
        document.body.style.cursor = ''
        bringToMe(rec)
      }}
    >
      {/* pivot at the bottom edge so it leans against the wall */}
      <group position={[0, 0, 0]}>
        <Sleeve rec={rec} size={SLEEVE} />
      </group>
    </group>
  )
}
