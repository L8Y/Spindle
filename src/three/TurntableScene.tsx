import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber'
import { ContactShadows, Environment, Lightformer, OrbitControls, RoundedBox } from '@react-three/drei'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { TurntableBody, VinylRecord } from '../types'
import { clickSound, deck, recordThud, type Speed } from '../audio/engine'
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
  held?: VinylRecord
  heldCover?: string
  /** try to put the desk record on the platter; returns why not, or null when it landed */
  onDropHeld: () => string | null
  onNotice: (text: string) => void
}

interface DragShare {
  active: boolean
  near: boolean
}

/** Where a record out of its sleeve waits on the desk, left of the deck. */
const DESK_SPOT = new THREE.Vector3(-0.43, 0, 0.07)

function useRecordTex(record?: VinylRecord, coverUrl?: string) {
  const [tex, setTex] = useState<THREE.Texture>()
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
    return () => {
      live = false
    }
  }, [record?.id, record?.color, record?.accent, record?.finish, coverUrl]) // eslint-disable-line react-hooks/exhaustive-deps
  return tex
}

function useImageTex(url?: string) {
  const [tex, setTex] = useState<THREE.Texture>()
  useEffect(() => {
    if (!url) return setTex(undefined)
    let live = true
    new THREE.TextureLoader().load(url, (t) => {
      t.colorSpace = THREE.SRGBColorSpace
      if (live) setTex(t)
    })
    return () => {
      live = false
    }
  }, [url])
  return tex
}

export function TurntableScene(props: Props) {
  const [busy, setBusy] = useState(false)
  const share = useRef<DragShare>({ active: false, near: false })
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [-0.12, 0.56, 0.76], fov: 38 }}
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
      <Turntable {...props} setBusy={setBusy} share={share} />
      {props.held && (
        <HeldRecord
          key={props.held.id}
          rec={props.held}
          cover={props.heldCover}
          setBusy={setBusy}
          share={share}
          onDrop={props.onDropHeld}
          onNotice={props.onNotice}
        />
      )}
      <ContactShadows position={[-0.12, 0.0005, 0]} opacity={0.55} scale={1.6} blur={2.4} far={0.4} />
      <OrbitControls
        enabled={!busy}
        target={[-0.12, 0.05, 0.02]}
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

function Turntable({
  deckId,
  body,
  record,
  coverUrl,
  lidOpen,
  brush,
  onLid,
  onClean,
  onNotice,
  setBusy,
  share,
}: Props & { setBusy: (b: boolean) => void; share: React.RefObject<DragShare> }) {
  const eng = deck(deckId)
  const look = BODY[body]
  const platterRef = useRef<THREE.Group>(null)
  const recordRef = useRef<THREE.Group>(null)
  const armRef = useRef<THREE.Group>(null)
  const lidRef = useRef<THREE.Group>(null)
  const lampRef = useRef<THREE.MeshStandardMaterial>(null)
  const dustRef = useRef<THREE.InstancedMesh>(null)
  const brushRef = useRef<THREE.Group>(null)
  const tex = useRecordTex(record, coverUrl)
  const drop = useRef(0.3)
  const ringRef = useRef<THREE.MeshBasicMaterial>(null)
  useEffect(() => {
    if (record) drop.current = 0.12
  }, [record?.id]) // eslint-disable-line react-hooks/exhaustive-deps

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
      const was = drop.current
      drop.current = Math.max(0, drop.current - dt * 0.5)
      if (was > 0 && drop.current === 0) recordThud()
      recordRef.current.position.y = RECORD_Y + drop.current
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
    if (ringRef.current) {
      const want = share.current.active ? (share.current.near ? 0.85 : 0.35) : 0
      ringRef.current.opacity += (want - ringRef.current.opacity) * Math.min(1, dt * 10)
    }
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
          <mesh position={[0, TOP + PLATTER_H + MAT_H + 0.0008, 0]} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[RECORD_R - 0.006, RECORD_R + 0.004, 96]} />
            <meshBasicMaterial ref={ringRef} color="#ffc46b" transparent opacity={0} depthWrite={false} toneMapped={false} />
          </mesh>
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

        {/* power lamp */}
        <mesh position={[-PLINTH.w / 2 + 0.03, TOP * 0.78, PLINTH.d / 2 + 0.001]}>
          <sphereGeometry args={[0.0032, 12, 12]} />
          <meshStandardMaterial ref={lampRef} color="#ff4d2e" emissive="#ff4d2e" emissiveIntensity={0.1} />
        </mesh>
        <FrontPanel deckId={deckId} hasRecord={!!record} onNotice={onNotice} />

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

// ---------------------------------------------------------------------------
// Front panel: real push buttons with a click, like a 70s direct-drive deck.

function labelTexture(text: string, fg: string, bg: string, w = 256, h = 112) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  const grd = g.createLinearGradient(0, 0, 0, h)
  grd.addColorStop(0, bg)
  grd.addColorStop(1, shade(bg, -18))
  g.fillStyle = grd
  g.fillRect(0, 0, w, h)
  for (let x = 0; x < w; x += 2) {
    g.fillStyle = `rgba(255,255,255,${(x * 7) % 5 === 0 ? 0.05 : 0.02})`
    g.fillRect(x, 0, 1, h)
  }
  g.fillStyle = fg
  g.font = `700 ${Math.round(h * 0.42)}px "Courier New", monospace`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(text, w / 2, h / 2 + 2)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16)
  const ch = (v: number) => Math.max(0, Math.min(255, v + amt))
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`
}

interface ButtonSpec {
  id: string
  label: string
  x: number
  w: number
  fg: string
  bg: string
}

const FRONT_BUTTONS: ButtonSpec[] = [
  { id: 'start', label: 'START', x: -0.165, w: 0.05, fg: '#1c1a17', bg: '#e9dfc7' },
  { id: 'stop', label: 'STOP', x: -0.108, w: 0.05, fg: '#f8e9d2', bg: '#9b2a1e' },
  { id: '1', label: '1×', x: 0.07, w: 0.03, fg: '#e9dfc7', bg: '#2b2620' },
  { id: '2', label: '2×', x: 0.105, w: 0.03, fg: '#e9dfc7', bg: '#2b2620' },
  { id: '3', label: '3×', x: 0.14, w: 0.03, fg: '#e9dfc7', bg: '#2b2620' },
]

function FrontPanel({ deckId, hasRecord, onNotice }: { deckId: string; hasRecord: boolean; onNotice: (t: string) => void }) {
  const eng = deck(deckId)
  const textures = useMemo(() => Object.fromEntries(FRONT_BUTTONS.map((b) => [b.id, labelTexture(b.label, b.fg, b.bg)])), [])
  const groups = useRef<Record<string, THREE.Group | null>>({})
  const leds = useRef<Record<string, THREE.MeshStandardMaterial | null>>({})
  const pressed = useRef<Record<string, number>>({})
  const H = 0.022
  const zFace = PLINTH.d / 2

  useFrame((_, dt) => {
    for (const b of FRONT_BUTTONS) {
      const g = groups.current[b.id]
      if (!g) continue
      const p = pressed.current[b.id] ?? 0
      g.position.z = zFace + 0.004 - p * 0.0035
      pressed.current[b.id] = Math.max(0, p - dt * 6)
      const led = leds.current[b.id]
      if (led) {
        const on = b.id === 'start' ? eng.motorOn : b.id === 'stop' ? !eng.motorOn && eng.platter > 0.02 : String(eng.speed) === b.id
        led.emissiveIntensity += ((on ? 4 : 0.05) - led.emissiveIntensity) * Math.min(1, dt * 12)
      }
    }
  })

  function press(id: string, e: ThreeEvent<PointerEvent>) {
    e.stopPropagation()
    pressed.current[id] = 1
    clickSound(id === 'start' ? 'start' : id === 'stop' ? 'stop' : 'small')
    if (id === 'start') {
      if (eng.motorOn) return
      if (hasRecord) eng.start()
      else {
        eng.setMotor(true)
        onNotice('The platter is spinning, but there’s no record on it.')
      }
    } else if (id === 'stop') {
      eng.stop()
    } else {
      eng.setSpeed(Number(id) as Speed)
    }
  }

  return (
    <group>
      {/* brushed strip the buttons sit in */}
      <mesh position={[-0.0, TOP * 0.45, zFace + 0.0006]}>
        <boxGeometry args={[PLINTH.w - 0.02, 0.034, 0.001]} />
        <meshStandardMaterial color="#1a1714" metalness={0.6} roughness={0.4} />
      </mesh>
      {FRONT_BUTTONS.map((b) => (
        <group key={b.id}>
          <group ref={(g) => void (groups.current[b.id] = g)} position={[b.x, TOP * 0.45, zFace + 0.004]}>
            <RoundedBox
              args={[b.w, H, 0.008]}
              radius={0.002}
              smoothness={3}
              castShadow
              onPointerDown={(e) => press(b.id, e)}
              onPointerOver={() => (document.body.style.cursor = 'pointer')}
              onPointerOut={() => (document.body.style.cursor = '')}
            >
              <meshStandardMaterial color={b.bg} roughness={0.45} metalness={0.15} />
            </RoundedBox>
            <mesh position={[0, 0, 0.0042]}>
              <planeGeometry args={[b.w * 0.92, H * 0.8]} />
              <meshStandardMaterial map={textures[b.id]} roughness={0.5} />
            </mesh>
          </group>
          <mesh position={[b.x, TOP * 0.45 + H / 2 + 0.006, zFace + 0.0015]}>
            <sphereGeometry args={[0.0022, 10, 10]} />
            <meshStandardMaterial
              ref={(m) => void (leds.current[b.id] = m)}
              color={b.id === 'stop' ? '#ff5a3c' : '#ffb347'}
              emissive={b.id === 'stop' ? '#ff5a3c' : '#ffb347'}
              emissiveIntensity={0.05}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
    </group>
  )
}

// ---------------------------------------------------------------------------
// The record you took off the shelf: out of its sleeve on the desk. Pick it up
// and carry it onto the platter by hand.

function HeldRecord({
  rec,
  cover,
  setBusy,
  share,
  onDrop,
  onNotice,
}: {
  rec: VinylRecord
  cover?: string
  setBusy: (b: boolean) => void
  share: React.RefObject<DragShare>
  onDrop: () => string | null
  onNotice: (t: string) => void
}) {
  const tex = useRecordTex(rec, cover)
  const sleeveTex = useImageTex(cover)
  const disc = useRef<THREE.Group>(null)
  const target = useRef(new THREE.Vector3(DESK_SPOT.x + 0.05, 0.012, DESK_SPOT.z - 0.02))
  const dragging = useRef(false)
  const lift = useRef(0)
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.13), [])
  const hit = useMemo(() => new THREE.Vector3(), [])
  const home = useMemo(() => new THREE.Vector3(DESK_SPOT.x + 0.05, 0.012, DESK_SPOT.z - 0.02), [])
  const platter = new THREE.Vector3(PLATTER_CENTER.x, 0, PLATTER_CENTER.z)

  useFrame((_, dt) => {
    const g = disc.current
    if (!g) return
    lift.current += ((dragging.current ? 1 : 0) - lift.current) * Math.min(1, dt * 10)
    g.position.x += (target.current.x - g.position.x) * Math.min(1, dt * 14)
    g.position.z += (target.current.z - g.position.z) * Math.min(1, dt * 14)
    g.position.y = 0.012 + lift.current * 0.13
    g.rotation.x = -lift.current * 0.18
  })

  function down(e: ThreeEvent<PointerEvent>) {
    e.stopPropagation()
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    dragging.current = true
    share.current.active = true
    setBusy(true)
    document.body.style.cursor = 'grabbing'
  }
  function move(e: ThreeEvent<PointerEvent>) {
    if (!dragging.current) return
    e.stopPropagation()
    if (!e.ray.intersectPlane(plane, hit)) return
    target.current.set(hit.x, 0, hit.z)
    share.current.near = Math.hypot(hit.x - platter.x, hit.z - platter.z) < 0.1
  }
  function up(e: ThreeEvent<PointerEvent>) {
    if (!dragging.current) return
    e.stopPropagation()
    dragging.current = false
    setBusy(false)
    document.body.style.cursor = ''
    const near = share.current.near
    share.current.active = false
    share.current.near = false
    if (near) {
      const why = onDrop()
      if (!why) return
      onNotice(why)
    }
    target.current.copy(home)
  }

  return (
    <group>
      {/* the sleeve, lying on the desk */}
      <mesh position={[DESK_SPOT.x - 0.03, 0.002, DESK_SPOT.z + 0.03]} rotation={[0, 0.12, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.31, 0.003, 0.31]} />
        <meshStandardMaterial attach="material-0" color="#d9ccb0" />
        <meshStandardMaterial attach="material-1" color="#d9ccb0" />
        <meshStandardMaterial
          attach="material-2"
          map={sleeveTex}
          color={sleeveTex ? '#ffffff' : rec.color}
          roughness={0.7}
        />
        <meshStandardMaterial attach="material-3" color="#d9ccb0" />
        <meshStandardMaterial attach="material-4" color="#d9ccb0" />
        <meshStandardMaterial attach="material-5" color="#d9ccb0" />
      </mesh>
      {tex && (
        <group ref={disc} position={home.toArray()}>
          <mesh
            castShadow
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerOver={() => !dragging.current && (document.body.style.cursor = 'grab')}
            onPointerOut={() => !dragging.current && (document.body.style.cursor = '')}
          >
            <cylinderGeometry args={[RECORD_R, RECORD_R, 0.0022, 96]} />
            <meshStandardMaterial attach="material-0" color={rec.color} roughness={0.4} />
            <meshPhysicalMaterial attach="material-1" map={tex} roughness={0.32} clearcoat={0.8} clearcoatRoughness={0.18} />
            <meshStandardMaterial attach="material-2" color={rec.color} />
          </mesh>
        </group>
      )}
    </group>
  )
}
