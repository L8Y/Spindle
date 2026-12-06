import { RBox } from '../three/RBox'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useSpindle } from '../store'
import { RECORD_R } from '../three/geometry'
import { CLEAN_TABLE } from './layout'
import { useRoom } from './roomStore'
import { RecordDisc, useRecordTex } from './vinyl3d'
import { plateTexture } from './textures'

const DECK_TOP = 0.072
const REC_Y = DECK_TOP + 0.012
const inv = new THREE.Matrix4()

/** a round side table in the corner with a record-cleaning machine and a brush */
export function CleanStation({ onUse, setBusy }: { onUse: () => void; setBusy: (b: boolean) => void }) {
  const t = CLEAN_TABLE
  const mode = useRoom((s) => s.mode)
  const here = mode === 'clean'
  const rec = useSpindle((s) => s.records.find((r) => r.id === s.carrying))
  const tex = useRecordTex(rec)
  const sign = useMemo(() => plateTexture('CLEANING', '#ffc94a', '#0d5f5c', 512, 112, 'serif'), [])
  const root = useRef<THREE.Group>(null)
  const platter = useRef<THREE.Group>(null)
  const brush = useRef<THREE.Group>(null)
  const spin = useRef({ v: 0, a: 0 })
  const st = useRef({ down: false, over: false, last: null as THREE.Vector3 | null, pending: 0 })
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -REC_Y), [])
  const hit = useMemo(() => new THREE.Vector3(), [])
  const rest = useMemo(() => new THREE.Vector3(0.2, DECK_TOP + 0.09, 0.2), [])

  // flush cleaning into the store a few times a second
  useEffect(() => {
    const iv = setInterval(() => {
      const s = st.current
      const id = useSpindle.getState().carrying
      if (s.pending <= 0 || !id) return
      const before = useSpindle.getState().records.find((r) => r.id === id)?.dust ?? 0
      useSpindle.getState().clean(id, s.pending)
      s.pending = 0
      if (before > 0.02 && (useSpindle.getState().records.find((r) => r.id === id)?.dust ?? 0) <= 0.02) {
        useSpindle.getState().clean(id, 1)
        useSpindle.getState().toast('Spotless. Not a speck left.')
      }
    }, 220)
    return () => clearInterval(iv)
  }, [])

  useFrame((_, dt) => {
    const want = here && rec ? 3.2 : 0
    spin.current.v += (want - spin.current.v) * Math.min(1, dt * 2)
    spin.current.a += spin.current.v * dt
    if (platter.current) platter.current.rotation.y = -spin.current.a
    const s = st.current
    if (here && rec && s.down && s.over && spin.current.v > 1) s.pending += dt * 0.32
    if (brush.current) {
      const b = brush.current
      if (!here) {
        b.position.lerp(rest, Math.min(1, dt * 8))
        b.rotation.set(0, 0.6, 0)
      } else {
        const y = s.down ? REC_Y + 0.012 : REC_Y + 0.05
        b.position.y += (y - b.position.y) * Math.min(1, dt * 14)
        b.rotation.set(0, 0, s.down ? 0 : 0.18)
      }
    }
  })

  function aim(e: ThreeEvent<PointerEvent>) {
    if (!root.current) return false
    inv.copy(root.current.matrixWorld).invert()
    if (!e.ray.clone().applyMatrix4(inv).intersectPlane(plane, hit)) return false
    const s = st.current
    if (brush.current) {
      brush.current.position.x = hit.x
      brush.current.position.z = hit.z
    }
    const r = Math.hypot(hit.x, hit.z)
    s.over = r < RECORD_R && r > 0.045
    if (s.down && s.over && s.last && rec) s.pending += hit.distanceTo(s.last) * 2.2
    s.last = hit.clone()
    return true
  }

  return (
    <group
      onClick={
        here
          ? undefined
          : (e) => {
              e.stopPropagation()
              if (e.delta > 6) return
              onUse()
            }
      }
      onPointerOver={() => !here && (document.body.style.cursor = 'pointer')}
      onPointerOut={() => !here && (document.body.style.cursor = '')}
    >
      {/* round side table */}
      <mesh position={[t.x, t.h - 0.02, t.z]} castShadow receiveShadow>
        <cylinderGeometry args={[t.r, t.r, 0.04, 64]} />
        <meshStandardMaterial color="#6b3f22" roughness={0.55} />
      </mesh>
      <mesh position={[t.x, (t.h - 0.04) / 2, t.z]} castShadow>
        <cylinderGeometry args={[0.05, 0.07, t.h - 0.04, 24]} />
        <meshStandardMaterial color="#4d301c" roughness={0.6} />
      </mesh>
      <mesh position={[t.x, 0.02, t.z]} castShadow receiveShadow>
        <cylinderGeometry args={[0.3, 0.32, 0.04, 48]} />
        <meshStandardMaterial color="#4d301c" roughness={0.6} />
      </mesh>
      <mesh position={[-4.49, 1.75, t.z]} rotation-y={Math.PI / 2}>
        <planeGeometry args={[0.7, 0.153]} />
        <meshStandardMaterial map={sign} roughness={0.6} />
      </mesh>

      {/* the cleaning machine: local +z faces the room */}
      <group ref={root} position={[t.x, t.h, t.z]} rotation-y={Math.PI / 2}>
        <RoundedBox args={[0.42, DECK_TOP, 0.38]} radius={0.012} smoothness={3} position={[0, DECK_TOP / 2, 0]} castShadow receiveShadow>
          <meshStandardMaterial color="#e5d5b2" roughness={0.5} />
        </RoundedBox>
        <mesh position={[0, DECK_TOP * 0.55, 0.191]}>
          <planeGeometry args={[0.3, 0.03]} />
          <meshStandardMaterial color="#0d5f5c" roughness={0.5} />
        </mesh>
        <group ref={platter}>
          <mesh position={[0, DECK_TOP + 0.005, 0]} castShadow>
            <cylinderGeometry args={[0.15, 0.15, 0.01, 64]} />
            <meshStandardMaterial color="#2a2a2d" roughness={0.9} />
          </mesh>
          {here && rec && (
            <group position={[0, REC_Y, 0]}>
              <RecordDisc rec={rec} faces={tex} dust={rec.dust} />
            </group>
          )}
        </group>
        <mesh position={[0, DECK_TOP + 0.03, 0]}>
          <cylinderGeometry args={[0.0035, 0.0035, 0.05, 12]} />
          <meshStandardMaterial color="#ddd" metalness={1} roughness={0.2} />
        </mesh>
        {/* spray bottle */}
        <group position={[-0.28, 0, -0.06]}>
          <mesh position={[0, 0.07, 0]} castShadow>
            <cylinderGeometry args={[0.032, 0.035, 0.14, 24]} />
            <meshStandardMaterial color="#8fd0ff" transparent opacity={0.6} roughness={0.1} />
          </mesh>
          <mesh position={[0, 0.16, 0]} castShadow>
            <RBox args={[0.03, 0.04, 0.05]} />
            <meshStandardMaterial color="#f1e6cc" roughness={0.5} />
          </mesh>
        </group>
        {/* folded cloth */}
        <mesh position={[0.27, 0.006, -0.12]} rotation-y={0.3} castShadow>
          <RBox args={[0.12, 0.012, 0.1]} />
          <meshStandardMaterial color="#8e2a1d" roughness={1} />
        </mesh>
        {/* the brush: velvet pad with a walnut handle */}
        <group ref={brush} position={rest.toArray()}>
          <mesh castShadow>
            <RBox args={[0.1, 0.014, 0.024]} />
            <meshStandardMaterial color="#6b3f22" roughness={0.5} />
          </mesh>
          <mesh position={[0, -0.01, 0]}>
            <RBox args={[0.096, 0.008, 0.02]} />
            <meshStandardMaterial color="#5b2a86" roughness={1} />
          </mesh>
          <mesh position={[0, 0.03, 0.01]} rotation-x={0.45} castShadow>
            <cylinderGeometry args={[0.009, 0.011, 0.06, 16]} />
            <meshStandardMaterial color="#c9a259" metalness={0.7} roughness={0.3} />
          </mesh>
        </group>
        {/* where your pointer meets the record */}
        {here && rec && (
          <mesh
            position={[0, REC_Y + 0.004, 0]}
            rotation-x={-Math.PI / 2}
            onPointerMove={(e) => {
              e.stopPropagation()
              aim(e)
            }}
            onPointerDown={(e) => {
              e.stopPropagation()
              ;(e.target as Element).setPointerCapture?.(e.pointerId)
              st.current.down = true
              st.current.last = null
              setBusy(true)
              aim(e)
            }}
            onPointerUp={() => {
              st.current.down = false
              setBusy(false)
            }}
            onPointerLeave={() => (st.current.over = false)}
            onPointerOver={() => (document.body.style.cursor = 'none')}
            onPointerOut={() => (document.body.style.cursor = '')}
          >
            <circleGeometry args={[0.36, 48]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        )}
      </group>
    </group>
  )
}
