import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber'
import { ContactShadows, Environment, Lightformer, OrbitControls, RoundedBox } from '@react-three/drei'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { TurntableBody, VinylRecord } from '../types'
import { deck } from '../audio/engine'
import {
  ARM_LEN,
  ARM_PIVOT,
  ARM_REST,
  PLATTER_CENTER,
  PLATTER_R,
  PLINTH,
  RECORD_R,
  stylusAt,
} from './geometry'
import { makeRecordTexture } from './recordTexture'

const BODY: Record<TurntableBody, { color: string; rough: number; metal: number }> = {
  walnut: { color: '#6b3f22', rough: 0.55, metal: 0 },
  onyx: { color: '#17171a', rough: 0.35, metal: 0.2 },
  ivory: { color: '#e8e0cf', rough: 0.5, metal: 0 },
  teal: { color: '#1f5f5f', rough: 0.4, metal: 0.1 },
}

const TOP = PLINTH.h
const PLATTER_H = 0.014
const MAT_H = 0.002
const RECORD_Y = TOP + PLATTER_H + MAT_H + 0.001
const DUST_MAX = 700

interface Props {
  deckId: string
  body: TurntableBody
  record?: VinylRecord
  coverUrl?: string
  lidOpen: boolean
  brush: boolean
  onLid: () => void
  onClean: (amount: number) => void
}

export function TurntableScene(props: Props) {
  const [busy, setBusy] = useState(false)
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [0.02, 0.5, 0.58], fov: 38 }}
      gl={{ antialias: true, preserveDrawingBuffer: true }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping
        gl.toneMappingExposure = 1.05
      }}
    >
      <color attach="background" args={['#1a1411']} />
      <fog attach="fog" args={['#1a1411', 1.4, 3]} />
      <ambientLight intensity={0.25} />
      <spotLight position={[0.6, 1.2, 0.5]} angle={0.5} penumbra={0.8} intensity={6} castShadow color="#ffe8cc" />
      <pointLight position={[-0.7, 0.5, -0.3]} intensity={1.2} color="#ff9b54" />
      <Environment resolution={256}>
        <Lightformer form="rect" intensity={2.2} position={[0, 2, 0]} rotation-x={Math.PI / 2} scale={[3, 1.2, 1]} />
        <Lightformer form="rect" intensity={1.2} color="#ffd4a8" position={[-2, 0.6, 1]} rotation-y={Math.PI / 2} scale={[2, 0.6, 1]} />
        <Lightformer form="ring" intensity={1.5} position={[1.5, 1, 2]} scale={0.6} />
      </Environment>
      <Desk />
      <Turntable {...props} setBusy={setBusy} />
      <ContactShadows position={[0, 0.0005, 0]} opacity={0.55} scale={1.4} blur={2.4} far={0.4} />
      <OrbitControls
        enabled={!busy}
        target={[0, 0.06, 0]}
        enablePan={false}
        minDistance={0.35}
        maxDistance={1.2}
        minPolarAngle={0.25}
        maxPolarAngle={1.25}
      />
    </Canvas>
  )
}

function Desk() {
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[3, 2]} />
        <meshStandardMaterial color="#3b2a1f" roughness={0.75} />
      </mesh>
      {/* records leaning on the wall, for atmosphere */}
      {['#c2410c', '#1d4ed8', '#0f766e', '#a21caf'].map((c, i) => (
        <mesh key={c} position={[-0.62 + i * 0.035, 0.155, -0.42]} rotation={[-0.12, 0, 0]} castShadow>
          <boxGeometry args={[0.31, 0.31, 0.004]} />
          <meshStandardMaterial color={c} roughness={0.8} />
        </mesh>
      ))}
    </group>
  )
}

function Turntable({ deckId, body, record, coverUrl, lidOpen, brush, onLid, onClean, setBusy }: Props & { setBusy: (b: boolean) => void }) {
  const eng = deck(deckId)
  const look = BODY[body]
  const platterRef = useRef<THREE.Group>(null)
  const recordRef = useRef<THREE.Group>(null)
  const armRef = useRef<THREE.Group>(null)
  const lidRef = useRef<THREE.Group>(null)
  const lampRef = useRef<THREE.MeshStandardMaterial>(null)
  const dustRef = useRef<THREE.InstancedMesh>(null)
  const brushRef = useRef<THREE.Group>(null)
  const [tex, setTex] = useState<THREE.Texture>()
  const drop = useRef(0.3)

  // record texture (with cover on the label)
  useEffect(() => {
    if (!record) return setTex(undefined)
    let live = true
    const build = (img?: HTMLImageElement) => live && setTex(makeRecordTexture(record, img))
    if (coverUrl) {
      const img = new Image()
      img.onload = () => build(img)
      img.onerror = () => build()
      img.src = coverUrl
    } else build()
    drop.current = 0.28
    return () => {
      live = false
    }
  }, [record?.id, record?.color, record?.accent, record?.finish, coverUrl]) // eslint-disable-line react-hooks/exhaustive-deps

  // dust speck layout (fixed per record surface)
  const specks = useMemo(() => {
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const out: THREE.Matrix4[] = []
    for (let i = 0; i < DUST_MAX; i++) {
      const a = Math.random() * Math.PI * 2
      const r = 0.054 + Math.sqrt(Math.random()) * (RECORD_R - 0.058)
      q.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, Math.random() * Math.PI))
      const fibre = i % 9 === 0
      const s = new THREE.Vector3(fibre ? 0.007 : 0.0016 + Math.random() * 0.0016, fibre ? 0.0005 : 0.0016, 1)
      m.compose(new THREE.Vector3(Math.cos(a) * r, 0.0013, Math.sin(a) * r), q, s)
      out.push(m.clone())
    }
    return out
  }, [])
  useEffect(() => {
    const d = dustRef.current
    if (!d) return
    specks.forEach((m, i) => d.setMatrixAt(i, m))
    d.instanceMatrix.needsUpdate = true
  }, [specks, tex])

  const brushState = useRef({ down: false, last: null as THREE.Vector3 | null, over: false })

  useFrame((_, dt) => {
    if (platterRef.current) platterRef.current.rotation.y = -eng.spin
    if (recordRef.current) {
      drop.current = Math.max(0, drop.current - dt * 0.6)
      recordRef.current.position.y = RECORD_Y + drop.current * drop.current * 3
      recordRef.current.rotation.y = -eng.spin
    }
    if (armRef.current) {
      armRef.current.rotation.y = -eng.armAngle
      armRef.current.rotation.x = -eng.armLift * 0.07
    }
    if (lidRef.current) {
      const target = lidOpen ? -1.22 : 0
      lidRef.current.rotation.x += (target - lidRef.current.rotation.x) * Math.min(1, dt * 5)
    }
    if (lampRef.current) lampRef.current.emissiveIntensity = eng.motorOn ? 3 : 0.1
    if (dustRef.current && record) dustRef.current.count = Math.round(Math.pow(record.dust, 0.9) * DUST_MAX)
    // holding the brush on a spinning record cleans it, like the real thing
    const b = brushState.current
    if (brush && b.down && b.over && record && eng.platter > 0.3) onClean(dt * 0.35 * eng.platter)
    if (brushRef.current) {
      const target = b.down ? RECORD_Y + 0.012 : RECORD_Y + 0.04
      brushRef.current.position.y += (target - brushRef.current.position.y) * Math.min(1, dt * 12)
    }
  })

  // --- tonearm dragging
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -(TOP + 0.03)), [])
  const hit = useMemo(() => new THREE.Vector3(), [])
  function armDown(e: ThreeEvent<PointerEvent>) {
    if (!lidOpen || brush) return
    e.stopPropagation()
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    setBusy(true)
    eng.dragStart()
  }
  function armMove(e: ThreeEvent<PointerEvent>) {
    if (!eng.dragging) return
    e.stopPropagation()
    if (!e.ray.intersectPlane(plane, hit)) return
    eng.dragTo(Math.atan2(-(hit.x - ARM_PIVOT.x), hit.z - ARM_PIVOT.z))
  }
  function armUp(e: ThreeEvent<PointerEvent>) {
    if (!eng.dragging) return
    e.stopPropagation()
    setBusy(false)
    eng.dragEnd()
  }

  // --- brushing
  const brushPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -RECORD_Y), [])
  function brushMove(e: ThreeEvent<PointerEvent>) {
    if (!brush) return
    if (!e.ray.intersectPlane(brushPlane, hit)) return
    const b = brushState.current
    if (brushRef.current) {
      brushRef.current.position.x = hit.x
      brushRef.current.position.z = hit.z
    }
    const r = Math.hypot(hit.x - PLATTER_CENTER.x, hit.z - PLATTER_CENTER.z)
    b.over = r < RECORD_R && r > 0.045
    if (b.down && b.over && b.last && record) onClean(hit.distanceTo(b.last) * 2.2)
    b.last = hit.clone()
  }

  const rest = stylusAt(ARM_REST)

  return (
    <group>
      {/* plinth */}
      <RoundedBox args={[PLINTH.w, PLINTH.h, PLINTH.d]} radius={0.008} smoothness={4} position={[0, PLINTH.h / 2 + 0.008, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={look.color} roughness={look.rough} metalness={look.metal} />
      </RoundedBox>
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * (PLINTH.w / 2 - 0.035), 0.004, sz * (PLINTH.d / 2 - 0.035)]} castShadow>
            <cylinderGeometry args={[0.022, 0.026, 0.008, 24]} />
            <meshStandardMaterial color="#222" metalness={0.6} roughness={0.35} />
          </mesh>
        )),
      )}
      <group position={[0, 0.008, 0]}>
        {/* aluminium top plate */}
        <mesh position={[0, TOP + 0.0005, 0]} receiveShadow>
          <boxGeometry args={[PLINTH.w - 0.012, 0.001, PLINTH.d - 0.012]} />
          <meshStandardMaterial color={body === 'ivory' ? '#d8d2c4' : '#2a2a2d'} metalness={0.5} roughness={0.45} />
        </mesh>

        {/* platter + mat */}
        <group position={[PLATTER_CENTER.x, 0, PLATTER_CENTER.z]}>
          <group ref={platterRef}>
            <mesh position={[0, TOP + PLATTER_H / 2, 0]} castShadow>
              <cylinderGeometry args={[PLATTER_R, PLATTER_R, PLATTER_H, 96]} />
              <meshStandardMaterial color="#b8bcc2" metalness={0.95} roughness={0.22} />
            </mesh>
            {/* strobe dots on the platter rim */}
            {Array.from({ length: 48 }, (_, i) => (
              <mesh key={i} position={[Math.cos((i / 48) * Math.PI * 2) * (PLATTER_R + 0.0004), TOP + PLATTER_H * 0.5, Math.sin((i / 48) * Math.PI * 2) * (PLATTER_R + 0.0004)]}>
                <boxGeometry args={[0.003, 0.004, 0.003]} />
                <meshStandardMaterial color="#555" metalness={0.8} roughness={0.3} />
              </mesh>
            ))}
            <mesh position={[0, TOP + PLATTER_H + MAT_H / 2, 0]}>
              <cylinderGeometry args={[PLATTER_R - 0.004, PLATTER_R - 0.004, MAT_H, 96]} />
              <meshStandardMaterial color="#1c1c1f" roughness={0.95} />
            </mesh>
          </group>
          <mesh position={[0, TOP + PLATTER_H + 0.012, 0]}>
            <cylinderGeometry args={[0.0035, 0.0035, 0.024, 16]} />
            <meshStandardMaterial color="#ddd" metalness={1} roughness={0.15} />
          </mesh>

          {record && tex && (
            <group ref={recordRef} position={[0, RECORD_Y, 0]}>
              <mesh castShadow receiveShadow>
                <cylinderGeometry args={[RECORD_R, RECORD_R, 0.0022, 128]} />
                <meshStandardMaterial attach="material-0" color={record.color} roughness={0.4} transparent={record.finish === 'translucent'} opacity={0.88} />
                <meshPhysicalMaterial
                  attach="material-1"
                  map={tex}
                  roughness={0.32}
                  clearcoat={0.8}
                  clearcoatRoughness={0.18}
                  transparent={record.finish === 'translucent'}
                  opacity={0.9}
                />
                <meshStandardMaterial attach="material-2" color={record.color} />
              </mesh>
              <instancedMesh ref={dustRef} args={[undefined, undefined, DUST_MAX]}>
                <planeGeometry args={[1, 1]} />
                <meshStandardMaterial color="#e9e4da" roughness={1} emissive="#5c5850" emissiveIntensity={0.5} side={THREE.DoubleSide} />
              </instancedMesh>
            </group>
          )}

          {/* brush target */}
          {brush && record && (
            <mesh
              position={[0, RECORD_Y + 0.003, 0]}
              rotation-x={-Math.PI / 2}
              onPointerMove={brushMove}
              onPointerDown={(e) => {
                e.stopPropagation()
                ;(e.target as Element).setPointerCapture?.(e.pointerId)
                brushState.current.down = true
                brushState.current.last = null
                setBusy(true)
                brushMove(e)
              }}
              onPointerUp={() => {
                brushState.current.down = false
                setBusy(false)
              }}
              onPointerLeave={() => (brushState.current.over = false)}
            >
              <circleGeometry args={[0.32, 48]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
          )}
        </group>

        {brush && (
          <group ref={brushRef} position={[PLATTER_CENTER.x + 0.08, RECORD_Y + 0.04, 0.05]}>
            <mesh castShadow>
              <boxGeometry args={[0.075, 0.012, 0.016]} />
              <meshStandardMaterial color="#111" roughness={0.5} metalness={0.4} />
            </mesh>
            <mesh position={[0, -0.009, 0]}>
              <boxGeometry args={[0.07, 0.006, 0.012]} />
              <meshStandardMaterial color="#6b21a8" roughness={1} />
            </mesh>
            <mesh position={[0, 0.02, 0.01]} rotation-x={0.5}>
              <boxGeometry args={[0.014, 0.04, 0.008]} />
              <meshStandardMaterial color="#8b5a2b" roughness={0.7} />
            </mesh>
          </group>
        )}

        {/* tonearm */}
        <group position={[ARM_PIVOT.x, TOP, ARM_PIVOT.z]}>
          <mesh position={[0, 0.012, 0]} castShadow>
            <cylinderGeometry args={[0.024, 0.028, 0.024, 32]} />
            <meshStandardMaterial color="#c9ccd1" metalness={0.9} roughness={0.25} />
          </mesh>
          <group ref={armRef} position={[0, 0.034, 0]}>
            <group onPointerDown={armDown} onPointerMove={armMove} onPointerUp={armUp}>
              <mesh position={[0, 0, ARM_LEN / 2 - 0.02]} rotation-x={Math.PI / 2} castShadow>
                <cylinderGeometry args={[0.0042, 0.0042, ARM_LEN - 0.03, 16]} />
                <meshStandardMaterial color="#d7dade" metalness={0.95} roughness={0.18} />
              </mesh>
              {/* fat invisible grab handle */}
              <mesh position={[0, 0, ARM_LEN / 2]} rotation-x={Math.PI / 2} visible={false}>
                <cylinderGeometry args={[0.02, 0.02, ARM_LEN, 8]} />
                <meshBasicMaterial />
              </mesh>
              <group position={[0, -0.004, ARM_LEN - 0.012]} rotation-y={0.38}>
                <mesh castShadow>
                  <boxGeometry args={[0.018, 0.006, 0.034]} />
                  <meshStandardMaterial color="#111" metalness={0.3} roughness={0.4} />
                </mesh>
                <mesh position={[0.012, 0.003, 0.004]}>
                  <boxGeometry args={[0.012, 0.002, 0.004]} />
                  <meshStandardMaterial color="#d7dade" metalness={0.9} roughness={0.2} />
                </mesh>
                <mesh position={[0, -0.006, 0.004]}>
                  <boxGeometry args={[0.012, 0.008, 0.016]} />
                  <meshStandardMaterial color="#c1121f" roughness={0.5} />
                </mesh>
              </group>
              <mesh position={[0, 0, -0.04]} rotation-x={Math.PI / 2} castShadow>
                <cylinderGeometry args={[0.014, 0.014, 0.03, 32]} />
                <meshStandardMaterial color="#2b2b2e" metalness={0.7} roughness={0.3} />
              </mesh>
            </group>
          </group>
          {/* arm rest */}
          <mesh position={[rest.x - ARM_PIVOT.x - 0.0, 0.016, rest.z - ARM_PIVOT.z - 0.035]}>
            <cylinderGeometry args={[0.004, 0.005, 0.032, 12]} />
            <meshStandardMaterial color="#888" metalness={0.8} roughness={0.3} />
          </mesh>
        </group>

        {/* power lamp + start button */}
        <mesh position={[-PLINTH.w / 2 + 0.03, TOP + 0.003, PLINTH.d / 2 - 0.03]}>
          <cylinderGeometry args={[0.012, 0.012, 0.006, 24]} />
          <meshStandardMaterial color="#e5e7eb" metalness={0.6} roughness={0.3} />
        </mesh>
        <mesh position={[-PLINTH.w / 2 + 0.055, TOP + 0.002, PLINTH.d / 2 - 0.03]}>
          <sphereGeometry args={[0.003, 12, 12]} />
          <meshStandardMaterial ref={lampRef} color="#ff4d2e" emissive="#ff4d2e" emissiveIntensity={0.1} />
        </mesh>

        {/* dust cover, hinged at the back */}
        <group ref={lidRef} position={[0, TOP + 0.004, -PLINTH.d / 2]}>
          <group
            onClick={(e) => {
              e.stopPropagation()
              if (!eng.dragging) onLid()
            }}
            onPointerOver={() => (document.body.style.cursor = 'pointer')}
            onPointerOut={() => (document.body.style.cursor = '')}
          >
            <mesh position={[0, 0.06, PLINTH.d / 2]}>
              <boxGeometry args={[PLINTH.w, 0.003, PLINTH.d]} />
              <meshPhysicalMaterial color="#cfe0ff" transparent opacity={0.16} roughness={0.04} metalness={0} clearcoat={1} depthWrite={false} />
            </mesh>
            {[
              [0, 0.03, PLINTH.d, PLINTH.w, 0.06, 0.003],
              [0, 0.03, 0, PLINTH.w, 0.06, 0.003],
              [-PLINTH.w / 2, 0.03, PLINTH.d / 2, 0.003, 0.06, PLINTH.d],
              [PLINTH.w / 2, 0.03, PLINTH.d / 2, 0.003, 0.06, PLINTH.d],
            ].map(([x, y, z, w, h, d], i) => (
              <mesh key={i} position={[x, y, z]}>
                <boxGeometry args={[w, h, d]} />
                <meshPhysicalMaterial color="#cfe0ff" transparent opacity={0.13} roughness={0.04} clearcoat={1} depthWrite={false} />
              </mesh>
            ))}
          </group>
        </group>
      </group>
    </group>
  )
}
