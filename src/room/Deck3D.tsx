import { RBox } from '../three/RBox'
import { useSpindle } from '../store'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { Turntable, TurntableBody, VinylRecord } from '../types'
import { clickSound, deck, recordThud, type Speed } from '../audio/engine'
import { ARM_LEN, ARM_PIVOT, ARM_REST, PLATTER_CENTER, PLATTER_R, PLINTH, RECORD_R, stylusAt } from '../three/geometry'
import { RecordDisc, Sleeve, useRecordTex } from './vinyl3d'
import { plateTexture } from './textures'
import { CREDENZA, DECK_X } from './layout'

export const BODY: Record<TurntableBody, { color: string; rough: number; metal: number; label: string }> = {
  walnut: { color: '#6b3f22', rough: 0.55, metal: 0, label: 'Walnut' },
  onyx: { color: '#17171a', rough: 0.35, metal: 0.2, label: 'Onyx' },
  ivory: { color: '#e8e0cf', rough: 0.5, metal: 0, label: 'Ivory' },
  teal: { color: '#0d6f6b', rough: 0.4, metal: 0.1, label: 'Teal' },
}

const TOP = PLINTH.h
const PLATTER_H = 0.014
const MAT_H = 0.002
const RECORD_Y = TOP + PLATTER_H + MAT_H + 0.001
/** where the record you carry is set down, on the credenza left of the deck */
export const BESIDE = new THREE.Vector3(-0.44, 0, 0.04)
/** front face of the credenza in the deck's own frame */
const CREDENZA_FRONT = DECK_X - (CREDENZA.x - CREDENZA.w / 2)

const inv = new THREE.Matrix4()
function localRay(root: THREE.Object3D | null, ray: THREE.Ray) {
  if (!root) return ray
  inv.copy(root.matrixWorld).invert()
  return ray.clone().applyMatrix4(inv)
}

interface Props {
  t: Turntable
  record?: VinylRecord
  /** you're standing at this deck: lid, arm, buttons and the record in your hands are live */
  active: boolean
  carried?: VinylRecord
  onSelect: () => void
  onLid: () => void
  onDropCarried: () => string | null
  onNotice: (text: string) => void
  setBusy: (b: boolean) => void
}

interface DragShare {
  active: boolean
  near: boolean
}

export function Deck3D(props: Props) {
  const { t, active, carried, onSelect } = props
  const root = useRef<THREE.Group>(null)
  const share = useRef<DragShare>({ active: false, near: false })
  const plate = useMemo(() => plateTexture(t.name.toUpperCase().slice(0, 18), '#141a3f', '#f2a516', 512, 96), [t.name])
  return (
    <group
      ref={root}
      onClick={
        active
          ? undefined
          : (e) => {
              e.stopPropagation()
              onSelect()
            }
      }
      onPointerOver={active ? undefined : () => (document.body.style.cursor = 'pointer')}
      onPointerOut={active ? undefined : () => (document.body.style.cursor = '')}
    >
      <Turntable {...props} root={root} share={share} />
      {active && carried && <HeldBeside key={carried.id} {...props} rec={carried} root={root} share={share} />}
      <NowPlayingStand rec={props.record} playing={!!props.record && deck(t.id).motorOn} />
      {/* brass name plate on the credenza front */}
      <mesh position={[0, -0.075, CREDENZA_FRONT + 0.002]}>
        <planeGeometry args={[0.22, 0.041]} />
        <meshStandardMaterial map={plate} metalness={0.6} roughness={0.35} />
      </mesh>
    </group>
  )
}

function Turntable({
  t,
  record,
  active,
  onLid,
  onNotice,
  setBusy,
  root,
  share,
}: Props & { root: React.RefObject<THREE.Group | null>; share: React.RefObject<DragShare> }) {
  const eng = deck(t.id)
  const look = BODY[t.body]
  const platterRef = useRef<THREE.Group>(null)
  const recordRef = useRef<THREE.Group>(null)
  const armRef = useRef<THREE.Group>(null)
  const lidRef = useRef<THREE.Group>(null)
  const lampRef = useRef<THREE.MeshStandardMaterial>(null)
  const ringRef = useRef<THREE.MeshBasicMaterial>(null)
  const tex = useRecordTex(record, t.side ?? "A")
  const drop = useRef(0)
  useEffect(() => {
    if (record) drop.current = 0.12
  }, [record?.id]) // eslint-disable-line react-hooks/exhaustive-deps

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
      const target = t.lidOpen ? -1.22 : 0
      lidRef.current.rotation.x += (target - lidRef.current.rotation.x) * Math.min(1, dt * 5)
    }
    if (lampRef.current) lampRef.current.emissiveIntensity = eng.motorOn ? 3 : 0.1
    if (ringRef.current) {
      const want = share.current.active ? (share.current.near ? 0.85 : 0.35) : 0
      ringRef.current.opacity += (want - ringRef.current.opacity) * Math.min(1, dt * 10)
    }
  })

  // --- tonearm dragging, worked out in the deck's own frame so it holds wherever the deck stands
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -(TOP + 0.03)), [])
  const hit = useMemo(() => new THREE.Vector3(), [])
  function armDown(e: ThreeEvent<PointerEvent>) {
    if (!active) return
    e.stopPropagation()
    if (!t.lidOpen) {
      onNotice('Open the lid to reach the tonearm.')
      return
    }
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    setBusy(true)
    eng.dragStart()
  }
  function armMove(e: ThreeEvent<PointerEvent>) {
    if (!eng.dragging) return
    e.stopPropagation()
    if (!localRay(root.current, e.ray).intersectPlane(plane, hit)) return
    eng.dragTo(Math.atan2(-(hit.x - ARM_PIVOT.x), hit.z - ARM_PIVOT.z))
  }
  function armUp(e: ThreeEvent<PointerEvent>) {
    if (!eng.dragging) return
    e.stopPropagation()
    setBusy(false)
    eng.dragEnd()
  }

  const rest = stylusAt(ARM_REST)
  const hover = (c: string) => () => active && (document.body.style.cursor = c)

  return (
    <group>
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
        <mesh position={[0, TOP + 0.0005, 0]} receiveShadow>
          <RBox args={[PLINTH.w - 0.012, 0.001, PLINTH.d - 0.012]} />
          <meshStandardMaterial color={t.body === 'ivory' ? '#d8d2c4' : '#2a2a2d'} metalness={0.5} roughness={0.45} />
        </mesh>

        <group position={[PLATTER_CENTER.x, 0, PLATTER_CENTER.z]}>
          <group ref={platterRef}>
            <mesh position={[0, TOP + PLATTER_H / 2, 0]} castShadow>
              <cylinderGeometry args={[PLATTER_R, PLATTER_R, PLATTER_H, 96]} />
              <meshStandardMaterial color="#b8bcc2" metalness={0.95} roughness={0.22} />
            </mesh>
            {Array.from({ length: 48 }, (_, i) => (
              <mesh
                key={i}
                position={[Math.cos((i / 48) * Math.PI * 2) * (PLATTER_R + 0.0004), TOP + PLATTER_H * 0.5, Math.sin((i / 48) * Math.PI * 2) * (PLATTER_R + 0.0004)]}
              >
                <RBox args={[0.003, 0.004, 0.003]} />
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
          {record && (
            <group ref={recordRef} position={[0, RECORD_Y, 0]}>
              <RecordDisc rec={record} faces={tex} side={t.side ?? "A"} dust={record.dust} />
            </group>
          )}
        </group>

        {/* tonearm */}
        <group position={[ARM_PIVOT.x, TOP, ARM_PIVOT.z]}>
          <mesh position={[0, 0.012, 0]} castShadow>
            <cylinderGeometry args={[0.024, 0.028, 0.024, 32]} />
            <meshStandardMaterial color="#c9ccd1" metalness={0.9} roughness={0.25} />
          </mesh>
          <group ref={armRef} position={[0, 0.034, 0]}>
            <group onPointerDown={armDown} onPointerMove={armMove} onPointerUp={armUp} onPointerOver={hover('grab')} onPointerOut={hover('')}>
              <mesh position={[0, 0, ARM_LEN / 2 - 0.02]} rotation-x={Math.PI / 2} castShadow>
                <cylinderGeometry args={[0.0042, 0.0042, ARM_LEN - 0.03, 16]} />
                <meshStandardMaterial color="#d7dade" metalness={0.95} roughness={0.18} />
              </mesh>
              <mesh position={[0, 0, ARM_LEN / 2]} rotation-x={Math.PI / 2} visible={false}>
                <cylinderGeometry args={[0.02, 0.02, ARM_LEN, 8]} />
                <meshBasicMaterial />
              </mesh>
              <group position={[0, -0.004, ARM_LEN - 0.012]} rotation-y={0.38}>
                <mesh castShadow>
                  <RBox args={[0.018, 0.006, 0.034]} />
                  <meshStandardMaterial color="#111" metalness={0.3} roughness={0.4} />
                </mesh>
                <mesh position={[0.012, 0.003, 0.004]}>
                  <RBox args={[0.012, 0.002, 0.004]} />
                  <meshStandardMaterial color="#d7dade" metalness={0.9} roughness={0.2} />
                </mesh>
                <mesh position={[0, -0.006, 0.004]}>
                  <RBox args={[0.012, 0.008, 0.016]} />
                  <meshStandardMaterial color="#c1121f" roughness={0.5} />
                </mesh>
              </group>
              <mesh position={[0, 0, -0.04]} rotation-x={Math.PI / 2} castShadow>
                <cylinderGeometry args={[0.014, 0.014, 0.03, 32]} />
                <meshStandardMaterial color="#2b2b2e" metalness={0.7} roughness={0.3} />
              </mesh>
            </group>
          </group>
          <mesh position={[rest.x - ARM_PIVOT.x, 0.016, rest.z - ARM_PIVOT.z - 0.035]}>
            <cylinderGeometry args={[0.004, 0.005, 0.032, 12]} />
            <meshStandardMaterial color="#888" metalness={0.8} roughness={0.3} />
          </mesh>
        </group>

        <mesh position={[-PLINTH.w / 2 + 0.03, TOP * 0.78, PLINTH.d / 2 + 0.001]}>
          <sphereGeometry args={[0.0032, 12, 12]} />
          <meshStandardMaterial ref={lampRef} color="#ff4d2e" emissive="#ff4d2e" emissiveIntensity={0.1} />
        </mesh>
        <FrontPanel deckId={t.id} active={active} hasRecord={!!record} onNotice={onNotice} />

        {/* dust cover, hinged at the back */}
        <group ref={lidRef} position={[0, TOP + 0.004, -PLINTH.d / 2]}>
          <group
            onClick={(e) => {
              if (!active) return
              e.stopPropagation()
              if (!eng.dragging) onLid()
            }}
            onPointerOver={hover('pointer')}
            onPointerOut={hover('')}
          >
            <mesh position={[0, 0.06, PLINTH.d / 2]}>
              <RBox args={[PLINTH.w, 0.003, PLINTH.d]} />
              <meshPhysicalMaterial color="#cfe0ff" transparent opacity={0.16} roughness={0.04} metalness={0} clearcoat={1} depthWrite={false} />
            </mesh>
            {[
              [0, 0.03, PLINTH.d, PLINTH.w, 0.06, 0.003],
              [0, 0.03, 0, PLINTH.w, 0.06, 0.003],
              [-PLINTH.w / 2, 0.03, PLINTH.d / 2, 0.003, 0.06, PLINTH.d],
              [PLINTH.w / 2, 0.03, PLINTH.d / 2, 0.003, 0.06, PLINTH.d],
            ].map(([x, y, z, w, h, d], i) => (
              <mesh key={i} position={[x, y, z]}>
                <RBox args={[w, h, d]} />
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

/** what START, STOP and the speed keys do, from the deck's front panel or the panel on screen */
export function pressDeckButton(deckId: string, id: string, hasRecord: boolean, onNotice: (t: string) => void) {
  const eng = deck(deckId)
  clickSound(id === 'start' ? 'start' : id === 'stop' ? 'stop' : 'small')
  if (id === 'start') {
    if (eng.motorOn) return
    const st = useSpindle.getState()
    const t = st.turntables.find((x) => x.id === deckId)
    const rec = st.records.find((r) => r.id === t?.recordId)
    const side = t?.side ?? 'A'
    if (rec && !rec.sides[side].length) {
      onNotice(`Side ${side} of “${rec.title}” has no music. Flip it over.`)
      return
    }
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

function FrontPanel({ deckId, active, hasRecord, onNotice }: { deckId: string; active: boolean; hasRecord: boolean; onNotice: (t: string) => void }) {
  const eng = deck(deckId)
  const textures = useMemo(() => Object.fromEntries(FRONT_BUTTONS.map((b) => [b.id, plateTexture(b.label, b.fg, b.bg, 256, 112)])), [])
  const groups = useRef<Record<string, THREE.Group | null>>({})
  const leds = useRef<Record<string, THREE.MeshStandardMaterial | null>>({})
  const pressed = useRef<Record<string, number>>({})
  const H = 0.022
  const zFace = PLINTH.d / 2
  const y = TOP * 0.45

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
    if (!active) return
    e.stopPropagation()
    pressed.current[id] = 1
    pressDeckButton(deckId, id, hasRecord, onNotice)
  }

  return (
    <group>
      <mesh position={[0, y, zFace + 0.0006]}>
        <RBox args={[PLINTH.w - 0.02, 0.034, 0.001]} />
        <meshStandardMaterial color="#1a1714" metalness={0.6} roughness={0.4} />
      </mesh>
      {FRONT_BUTTONS.map((b) => (
        <group key={b.id}>
          <group ref={(g) => void (groups.current[b.id] = g)} position={[b.x, y, zFace + 0.004]}>
            <RoundedBox args={[b.w, H, 0.008]} radius={0.002} smoothness={3} castShadow>
              <meshStandardMaterial color={b.bg} roughness={0.45} metalness={0.15} />
            </RoundedBox>
            {/* an invisible pad a good deal larger than the key, so a finger or a quick click still lands */}
            <mesh
              position={[0, 0.002, 0.004]}
              visible={false}
              onPointerDown={(e) => press(b.id, e)}
              onPointerOver={() => active && (document.body.style.cursor = 'pointer')}
              onPointerOut={() => active && (document.body.style.cursor = '')}
            >
              <RBox args={[b.w + 0.004, H + 0.022, 0.03]} />
              <meshBasicMaterial />
            </mesh>
            <mesh position={[0, 0, 0.0042]}>
              <planeGeometry args={[b.w * 0.92, H * 0.8]} />
              <meshStandardMaterial map={textures[b.id]} roughness={0.5} />
            </mesh>
          </group>
          <mesh position={[b.x, y + H / 2 + 0.006, zFace + 0.0015]}>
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
// The record in your hands, set down beside the deck in its sleeve. Lift the
// disc out and carry it onto the platter.

function HeldBeside({
  rec,
  root,
  share,
  setBusy,
  onDropCarried,
  onNotice,
}: Props & { rec: VinylRecord; root: React.RefObject<THREE.Group | null>; share: React.RefObject<DragShare> }) {
  const tex = useRecordTex(rec)
  const disc = useRef<THREE.Group>(null)
  const home = useMemo(() => new THREE.Vector3(BESIDE.x + 0.04, 0.01, BESIDE.z - 0.015), [])
  const target = useRef(home.clone())
  const dragging = useRef(false)
  const lift = useRef(0)
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.13), [])
  const hit = useMemo(() => new THREE.Vector3(), [])

  useFrame((_, dt) => {
    const g = disc.current
    if (!g) return
    lift.current += ((dragging.current ? 1 : 0) - lift.current) * Math.min(1, dt * 10)
    g.position.x += (target.current.x - g.position.x) * Math.min(1, dt * 14)
    g.position.z += (target.current.z - g.position.z) * Math.min(1, dt * 14)
    g.position.y = 0.01 + lift.current * 0.13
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
    if (!localRay(root.current, e.ray).intersectPlane(plane, hit)) return
    target.current.set(hit.x, 0, hit.z)
    share.current.near = Math.hypot(hit.x - PLATTER_CENTER.x, hit.z - PLATTER_CENTER.z) < PLATTER_R + 0.02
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
      const why = onDropCarried()
      if (!why) return
      onNotice(why)
    }
    target.current.copy(home)
  }

  return (
    <group>
      <group position={[BESIDE.x - 0.02, 0.0035, BESIDE.z + 0.02]} rotation={[-Math.PI / 2, 0, 0.1]}>
        <Sleeve rec={rec} />
      </group>
      <group ref={disc} position={home.toArray()}>
        <group
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerOver={() => !dragging.current && (document.body.style.cursor = 'grab')}
          onPointerOut={() => !dragging.current && (document.body.style.cursor = '')}
        >
          <RecordDisc rec={rec} faces={tex} dust={rec.dust} />
        </group>
      </group>
    </group>
  )
}


/** where the now playing stand sits, right of the deck, turned a little toward you */
export const STAND = { x: 0.335, z: -0.05, turn: -0.38, size: 0.2 }

/**
 * A little walnut easel beside the turntable. The sleeve of whatever is on the
 * platter stands on it, the way a record shop shows what's playing.
 */
function NowPlayingStand({ rec, playing }: { rec?: VinylRecord; playing: boolean }) {
  const plate = useMemo(() => plateTexture('NOW  PLAYING', '#141a3f', '#f2a516', 512, 96), [])
  const lamp = useRef<THREE.MeshStandardMaterial>(null)
  const sleeve = useRef<THREE.Group>(null)
  const set = useRef(0)
  useEffect(() => {
    set.current = 0.06
  }, [rec?.id])
  useFrame((_, dt) => {
    if (lamp.current) lamp.current.emissiveIntensity += ((playing ? 2.4 : 0.15) - lamp.current.emissiveIntensity) * Math.min(1, dt * 6)
    // the sleeve drops into the ledge when a new record goes on
    set.current = Math.max(0, set.current - dt * 0.25)
    if (sleeve.current) sleeve.current.position.y = 0.03 + set.current
  })
  const w = STAND.size + 0.03
  return (
    <group position={[STAND.x, 0, STAND.z]} rotation-y={STAND.turn}>
      {/* base and front lip */}
      <mesh position={[0, 0.011, 0]} castShadow receiveShadow>
        <RBox args={[w, 0.022, 0.085]} />
        <meshStandardMaterial color="#5a341c" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.03, 0.034]} castShadow>
        <RBox args={[w, 0.02, 0.012]} />
        <meshStandardMaterial color="#5a341c" roughness={0.5} />
      </mesh>
      {/* brass plate on the lip, with a little lamp that glows while it plays */}
      <mesh position={[-0.02, 0.03, 0.0405]}>
        <planeGeometry args={[0.13, 0.016]} />
        <meshStandardMaterial map={plate} metalness={0.6} roughness={0.35} />
      </mesh>
      <mesh position={[0.085, 0.03, 0.041]}>
        <circleGeometry args={[0.0045, 16]} />
        <meshStandardMaterial ref={lamp} color="#ffb347" emissive="#ff8a1a" emissiveIntensity={0.15} toneMapped={false} />
      </mesh>
      {/* the back leg the sleeve leans on */}
      <mesh position={[0, 0.1, -0.03]} rotation-x={-0.2} castShadow>
        <RBox args={[0.018, 0.17, 0.01]} />
        <meshStandardMaterial color="#4a2a16" roughness={0.55} />
      </mesh>
      {rec && (
        <group ref={sleeve} position={[0, 0.03, 0.018]} rotation-x={-0.2}>
          <group position={[0, STAND.size / 2, 0]}>
            <Sleeve rec={rec} size={STAND.size} />
          </group>
        </group>
      )}
    </group>
  )
}
