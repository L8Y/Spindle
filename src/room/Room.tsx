import { RBox } from '../three/RBox'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Lightformer, RoundedBox } from '@react-three/drei'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { MAX_TURNTABLES, useSpindle } from '../store'
import { deck } from '../audio/engine'
import {
  ARMCHAIR,
  CLEAN_POSE,
  CREDENZA,
  DECK_ROT,
  DECK_SLOTS,
  DECK_X,
  DECK_Y,
  PRESS_POSE,
  ROOM,
  SPEAKERS,
  collide,
  deckPose,
  forward,
  CAM_MAX_Y,
  frameFov,
  framePose,
  visibleFov,
  wallPose,
  wallSlot,
  WALL_CAPACITY,
  type Pose,
} from './layout'
import { player, useRoom } from './roomStore'
import { CarriedRecord, Player } from './Player'
import { PressStation } from './PressStation'
import { RecordWall } from './RecordWall'
import { CleanStation } from './CleanStation'
import { Deck3D } from './Deck3D'
import { doorPanelTexture, floorTexture, friezeTexture, plateTexture, posterTexture, rugTexture, wallpaperTexture } from './textures'

/** the HUD reports how much of the screen its panel covers, so the camera can frame around it */
export const hudLayout = { right: 0, bottom: 0 }

const FOV = 45
const busy = { on: false }
const setBusy = (b: boolean) => (busy.on = b)

export function Room() {
  const wrap = useRef<HTMLDivElement>(null)
  useDragToTurn(wrap)
  return (
    <div ref={wrap} className="room-canvas">
      <Canvas
        shadows
        dpr={[1, 1.75]}
        camera={{ position: [0, 1.9, 3.6], fov: FOV, near: 0.05, far: 40 }}
        gl={{ antialias: true, preserveDrawingBuffer: true }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping
          gl.toneMappingExposure = 1.0
        }}
      >
        <color attach="background" args={['#0c1030']} />
        <fog attach="fog" args={['#0c1030', 9, 18]} />
        <Lights />
        <Shell />
        <Decor />
        <PressStation onUse={() => useRoom.getState().go('press')} />
        <RecordWall />
        <Console />
        <CleanStation onUse={() => useRoom.getState().go('clean')} setBusy={setBusy} />
        <Player />
        <CarriedRecord />
        <NavMarker />
        <CameraRig />
      </Canvas>
    </div>
  )
}

/** drag anywhere while walking to turn around */
function useDragToTurn(wrap: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    let down = false
    let lastX = 0
    const pd = (e: PointerEvent) => {
      down = true
      lastX = e.clientX
    }
    const pm = (e: PointerEvent) => {
      if (!down || busy.on) return
      const mode = useRoom.getState().mode
      if (mode !== 'walk') return
      const dx = e.clientX - lastX
      lastX = e.clientX
      if (Math.abs(dx) > 0) {
        player.h -= dx * 0.0065
        if (useRoom.getState().nav) useRoom.getState().walkTo(null)
      }
    }
    const pu = () => (down = false)
    el.addEventListener('pointerdown', pd)
    window.addEventListener('pointermove', pm)
    window.addEventListener('pointerup', pu)
    return () => {
      el.removeEventListener('pointerdown', pd)
      window.removeEventListener('pointermove', pm)
      window.removeEventListener('pointerup', pu)
    }
  }, [wrap])
}

function Lights() {
  return (
    <>
      <ambientLight intensity={0.28} color="#ffe6c8" />
      <hemisphereLight args={['#ffd9a8', '#1d2458', 0.55]} />
      <spotLight
        position={[0, 2.95, 0.4]}
        angle={1.05}
        penumbra={0.9}
        intensity={26}
        distance={11}
        decay={1.6}
        color="#ffdcb0"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      {/* lamps over each station */}
      <pointLight position={[-3.35, 2.45, -0.6]} intensity={5} distance={4.5} decay={1.8} color="#ffcf98" />
      <pointLight position={[3.45, 2.45, -0.15]} intensity={5} distance={5} decay={1.8} color="#ffcf98" />
      <pointLight position={[-3.35, 2.4, 2.75]} intensity={3.5} distance={3.5} decay={1.8} color="#ffcf98" />
      <pointLight position={[0, 2.0, -3.3]} intensity={3.2} distance={3.6} decay={1.8} color="#ffd9a0" />
      <Environment resolution={128} frames={1}>
        <Lightformer form="rect" intensity={1.6} position={[0, 3, 0]} rotation-x={Math.PI / 2} scale={[6, 4, 1]} color="#ffe6c8" />
        {/* a long strip light so records, lids and lacquer catch a clean streak */}
        <Lightformer form="rect" intensity={2.4} position={[0, 2.6, -1]} rotation-x={Math.PI / 2} scale={[0.4, 5, 1]} color="#ffffff" />
        <Lightformer form="rect" intensity={0.9} position={[-4, 1.5, 0]} rotation-y={Math.PI / 2} scale={[4, 1.5, 1]} color="#ffc94a" />
        <Lightformer form="rect" intensity={0.8} position={[4, 1.5, 0]} rotation-y={-Math.PI / 2} scale={[4, 1.5, 1]} color="#14a39b" />
        <Lightformer form="ring" intensity={1.2} position={[0, 1.5, 4]} rotation-y={Math.PI} scale={1.2} color="#ef6a52" />
      </Environment>
    </>
  )
}

function Shell() {
  const floor = useMemo(() => floorTexture(), [])
  const paper = useMemo(() => wallpaperTexture(), [])
  const frieze = useMemo(() => friezeTexture(), [])
  const W = ROOM.maxX - ROOM.minX
  const D = ROOM.maxZ - ROOM.minZ
  const walls: { pos: [number, number, number]; rot: number; len: number }[] = [
    { pos: [0, ROOM.h / 2, ROOM.minZ], rot: 0, len: W },
    { pos: [0, ROOM.h / 2, ROOM.maxZ], rot: Math.PI, len: W },
    { pos: [ROOM.minX, ROOM.h / 2, 0], rot: Math.PI / 2, len: D },
    { pos: [ROOM.maxX, ROOM.h / 2, 0], rot: -Math.PI / 2, len: D },
  ]
  return (
    <group>
      <mesh
        rotation-x={-Math.PI / 2}
        receiveShadow
        onClick={(e) => {
          if (e.delta > 6) return
          e.stopPropagation()
          const room = useRoom.getState()
          // at a station the floor is out of reach; step back with Esc or the panel
          if (room.mode !== 'walk' && room.mode !== 'wall') return
          if (room.mode === 'wall') room.leave()
          const c = collide(e.point.x, e.point.z)
          room.walkTo({ x: c.x, z: c.z })
        }}
      >
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial map={floor} roughness={0.55} metalness={0.05} />
      </mesh>
      {walls.map((w, i) => (
        <group key={i} position={w.pos} rotation-y={w.rot}>
          <mesh receiveShadow>
            <planeGeometry args={[w.len, ROOM.h]} />
            <meshStandardMaterial map={paper} roughness={0.85} />
          </mesh>
          {/* oxblood wainscot with a saffron rail, and a painted frieze under the ceiling */}
          <mesh position={[0, -ROOM.h / 2 + 0.45, 0.012]} receiveShadow>
            <RBox args={[w.len, 0.9, 0.024]} />
            <meshStandardMaterial color="#6a1822" roughness={0.55} />
          </mesh>
          <mesh position={[0, -ROOM.h / 2 + 0.91, 0.03]} castShadow>
            <RBox args={[w.len, 0.045, 0.04]} radius={0.016} />
            <meshStandardMaterial color="#e0a21c" metalness={0.35} roughness={0.35} />
          </mesh>
          <mesh position={[0, -ROOM.h / 2 + 0.06, 0.03]}>
            <RBox args={[w.len, 0.12, 0.04]} radius={0.012} />
            <meshStandardMaterial color="#141a3f" roughness={0.5} />
          </mesh>
          <mesh position={[0, ROOM.h / 2 - 0.24, 0.006]}>
            <planeGeometry args={[w.len, 0.3]} />
            <meshStandardMaterial map={frieze} map-repeat={[w.len / 1.2, 1]} roughness={0.7} />
          </mesh>
          <mesh position={[0, ROOM.h / 2 - 0.05, 0.035]}>
            <RBox args={[w.len, 0.1, 0.07]} radius={0.025} />
            <meshStandardMaterial color="#0d5f5c" roughness={0.5} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, ROOM.h, 0]} rotation-x={Math.PI / 2}>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial color="#10153a" roughness={0.9} />
      </mesh>
      {/* ceiling beams */}
      {[-2.4, 0, 2.4].map((z) => (
        <mesh key={z} position={[0, ROOM.h - 0.09, z]}>
          <RBox args={[W, 0.18, 0.16]} radius={0.04} />
          <meshStandardMaterial color="#0d5f5c" roughness={0.6} />
        </mesh>
      ))}
    </group>
  )
}

/** a rounded bell shade, turned on a lathe */
const PENDANT = [
  [0.012, 0.09],
  [0.03, 0.085],
  [0.07, 0.05],
  [0.14, 0.0],
  [0.19, -0.06],
  [0.205, -0.085],
].map(([x, y]) => new THREE.Vector2(x, y))

function Pendant({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      <mesh position={[0, (ROOM.h - position[1]) / 2, 0]}>
        <cylinderGeometry args={[0.004, 0.004, ROOM.h - position[1], 6]} />
        <meshStandardMaterial color="#111" />
      </mesh>
      <mesh castShadow>
        <latheGeometry args={[PENDANT, 48]} />
        <meshStandardMaterial color="#d9a521" metalness={0.7} roughness={0.3} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, -0.05, 0]}>
        <sphereGeometry args={[0.05, 16, 12]} />
        <meshStandardMaterial color="#fff2d6" emissive="#ffd9a0" emissiveIntensity={4} toneMapped={false} />
      </mesh>
    </group>
  )
}

function Decor() {
  const rug = useMemo(() => rugTexture(), [])
  const poster = useMemo(() => posterTexture(), [])
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.004, 0.25]} receiveShadow>
        <planeGeometry args={[3.4, 2.2]} />
        <meshStandardMaterial map={rug} roughness={0.95} />
      </mesh>
      <Pendant position={[-3.35, 2.55, -0.6]} />
      <Pendant position={[3.45, 2.55, -0.15]} />
      <Pendant position={[-3.35, 2.5, 2.75]} />
      <Pendant position={[0, 2.6, 0.4]} />

      {/* door on the front wall */}
      <group position={[-1.2, 0, ROOM.maxZ - 0.02]} rotation-y={Math.PI}>
        <mesh position={[0, 1.05, 0]} castShadow>
          <RBox args={[0.98, 2.1, 0.05]} />
          <meshStandardMaterial color="#7a1c26" roughness={0.5} />
        </mesh>
        {[0.55, 1.5].map((y) => (
          <mesh key={y} position={[0, y, 0.03]}>
            <RBox args={[0.72, 0.7, 0.012]} />
            <meshStandardMaterial color="#0d6f6b" roughness={0.5} />
          </mesh>
        ))}
        <mesh position={[0.38, 1.0, 0.06]}>
          <sphereGeometry args={[0.035, 16, 12]} />
          <meshStandardMaterial color="#c9a259" metalness={0.9} roughness={0.25} />
        </mesh>
      </group>
      {/* night window */}
      <group position={[1.3, 1.6, ROOM.maxZ - 0.02]} rotation-y={Math.PI}>
        <mesh>
          <planeGeometry args={[1.3, 1.1]} />
          <meshStandardMaterial color="#13213a" emissive="#22306e" emissiveIntensity={0.7} />
        </mesh>
        {[-0.33, 0, 0.33].map((x) => (
          <mesh key={x} position={[x, 0, 0.02]}>
            <RBox args={[0.03, 1.1, 0.03]} />
            <meshStandardMaterial color="#f2a516" roughness={0.5} />
          </mesh>
        ))}
        <mesh position={[0, 0, 0.02]}>
          <RBox args={[1.3, 0.03, 0.03]} />
          <meshStandardMaterial color="#f2a516" roughness={0.5} />
        </mesh>
        <mesh position={[0, 0, 0.005]}>
          <RBox args={[1.42, 1.22, 0.02]} />
          <meshStandardMaterial color="#0d5f5c" roughness={0.5} />
        </mesh>
      </group>
      {/* framed poster */}
      <group position={[3.15, 1.6, ROOM.maxZ - 0.03]} rotation-y={Math.PI}>
        <mesh>
          <RBox args={[0.62, 0.86, 0.03]} />
          <meshStandardMaterial color="#d9a521" metalness={0.4} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0, 0.017]}>
          <planeGeometry args={[0.54, 0.77]} />
          <meshStandardMaterial map={poster} roughness={0.7} />
        </mesh>
      </group>

      <Armchair />
      {/* floor lamp by the chair */}
      <group position={[ARMCHAIR.x + 0.75, 0, ARMCHAIR.z + 0.55]}>
        <mesh position={[0, 0.015, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.18, 0.03, 32]} />
          <meshStandardMaterial color="#1a1714" metalness={0.5} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.8, 0]} castShadow>
          <cylinderGeometry args={[0.012, 0.012, 1.6, 12]} />
          <meshStandardMaterial color="#c9a259" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0, 1.62, 0]} castShadow>
          <cylinderGeometry args={[0.17, 0.24, 0.3, 32, 1, true]} />
          <meshStandardMaterial color="#f1e6cc" emissive="#ffcf98" emissiveIntensity={0.7} side={THREE.DoubleSide} />
        </mesh>
        <pointLight position={[0, 1.55, 0]} intensity={2.2} distance={3} decay={1.8} color="#ffcf98" />
      </group>
      {/* a plant by the door */}
      <group position={[-2.25, 0, 3.55]}>
        <mesh position={[0, 0.17, 0]} castShadow>
          <cylinderGeometry args={[0.17, 0.13, 0.34, 24]} />
          <meshStandardMaterial color="#ef6a52" roughness={0.6} />
        </mesh>
        {Array.from({ length: 9 }, (_, i) => (
          <mesh key={i} position={[Math.cos(i * 0.7) * 0.12, 0.6 + (i % 3) * 0.14, Math.sin(i * 0.7) * 0.12]} rotation={[Math.cos(i) * 0.6, i, Math.sin(i) * 0.6]} castShadow>
            <sphereGeometry args={[0.16, 10, 8]} />
            <meshStandardMaterial color={i % 2 ? '#2f5d3a' : '#3d7048'} roughness={0.8} />
          </mesh>
        ))}
      </group>
      {SPEAKERS.map((s, i) => (
        <Speaker key={i} position={[s.x, 0, s.z]} />
      ))}
    </group>
  )
}

function Armchair() {
  const leather = '#0d6f6b'
  return (
    <group position={[ARMCHAIR.x, 0, ARMCHAIR.z]} rotation-y={ARMCHAIR.h}>
      <RoundedBox args={[0.8, 0.22, 0.72]} radius={0.06} smoothness={4} position={[0, 0.34, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={leather} roughness={0.45} />
      </RoundedBox>
      <RoundedBox args={[0.8, 0.62, 0.16]} radius={0.06} smoothness={4} position={[0, 0.66, 0.3]} castShadow>
        <meshStandardMaterial color={leather} roughness={0.45} />
      </RoundedBox>
      {[-1, 1].map((sx) => (
        <RoundedBox key={sx} args={[0.14, 0.3, 0.72]} radius={0.05} smoothness={4} position={[sx * 0.4, 0.52, 0]} castShadow>
          <meshStandardMaterial color={leather} roughness={0.45} />
        </RoundedBox>
      ))}
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * 0.34, 0.11, sz * 0.28]}>
            <cylinderGeometry args={[0.02, 0.015, 0.22, 10]} />
            <meshStandardMaterial color="#2a1a10" />
          </mesh>
        )),
      )}
    </group>
  )
}

function Speaker({ position }: { position: [number, number, number] }) {
  return (
    <group position={position} rotation-y={-Math.PI / 2}>
      <RoundedBox args={[0.42, 1.0, 0.36]} radius={0.04} smoothness={4} position={[0, 0.58, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#7a1c26" roughness={0.45} />
      </RoundedBox>
      <mesh position={[0, 0.58, 0.181]}>
        <planeGeometry args={[0.36, 0.92]} />
        <meshStandardMaterial color="#141a3f" roughness={1} />
      </mesh>
      {[0.85, 0.55, 0.3].map((y, i) => (
        <mesh key={y} position={[0, y, 0.183]}>
          <circleGeometry args={[[0.05, 0.13, 0.1][i], 32]} />
          <meshStandardMaterial color="#d9a521" roughness={0.6} metalness={0.3} />
        </mesh>
      ))}
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * 0.17, 0.04, sz * 0.14]}>
            <cylinderGeometry args={[0.018, 0.012, 0.08, 10]} />
            <meshStandardMaterial color="#1a1714" />
          </mesh>
        )),
      )}
    </group>
  )
}

/** the long hi-fi credenza on the right wall, with a turntable in each slot */
function Console() {
  const turntables = useSpindle((s) => s.turntables)
  const records = useSpindle((s) => s.records)
  const carryingId = useSpindle((s) => s.carrying)
  const mode = useRoom((s) => s.mode)
  const deckIndex = useRoom((s) => s.deckIndex)
  const carried = records.find((r) => r.id === carryingId)
  const c = CREDENZA
  const addPlate = useMemo(() => plateTexture('+ ADD A TURNTABLE', '#ffc94a', '#141a3f', 512, 96), [])
  const door = useMemo(() => doorPanelTexture(), [])
  const free = turntables.length < MAX_TURNTABLES ? turntables.length : -1
  return (
    <group>
      <RoundedBox args={[c.w, c.h - 0.12, c.d]} radius={0.035} smoothness={4} position={[c.x, 0.12 + (c.h - 0.12) / 2, c.z]} castShadow receiveShadow>
        <meshStandardMaterial color="#4a2614" roughness={0.42} />
      </RoundedBox>
      {/* sliding doors and their brass pulls */}
      {[0, 1, 2, 3].map((i) => {
        const z = c.z - c.d / 2 + (c.d / 4) * (i + 0.5)
        return (
          <group key={i}>
            <mesh position={[c.x - c.w / 2 - 0.001, 0.12 + (c.h - 0.12) / 2, z]} rotation-y={-Math.PI / 2}>
              <planeGeometry args={[c.d / 4 - 0.03, c.h - 0.2]} />
              <meshStandardMaterial map={door} roughness={0.5} />
            </mesh>
            <mesh position={[c.x - c.w / 2 - 0.01, 0.12 + (c.h - 0.12) * 0.62, z + (i % 2 ? -1 : 1) * (c.d / 8 - 0.07)]}>
              <capsuleGeometry args={[0.008, 0.1, 4, 12]} />
              <meshStandardMaterial color="#d9a521" metalness={0.85} roughness={0.3} />
            </mesh>
          </group>
        )
      })}
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[c.x + sx * (c.w / 2 - 0.06), 0.06, c.z + sz * (c.d / 2 - 0.08)]} castShadow>
            <cylinderGeometry args={[0.018, 0.012, 0.12, 10]} />
            <meshStandardMaterial color="#2a1a10" />
          </mesh>
        )),
      )}
      {turntables.map((t, i) => (
        <group key={t.id} position={[DECK_X, DECK_Y, DECK_SLOTS[i]]} rotation-y={DECK_ROT}>
          <Deck3D
            t={t}
            record={records.find((r) => r.id === t.recordId)}
            active={mode === 'deck' && deckIndex === i}
            carried={carried}
            onSelect={() => useRoom.getState().go('deck', i)}
            onLid={() => useSpindle.getState().setLid(t.id, !t.lidOpen)}
            onDropCarried={() => {
              // dropping onto a record that's already there swaps them: the old one goes back to the wall
              const st = useSpindle.getState()
              const here = st.turntables.find((x) => x.id === t.id)
              const old = here?.lidOpen && here.recordId ? st.records.find((r) => r.id === here.recordId) : undefined
              if (old) {
                deck(t.id).hardStop()
                st.liftRecord(t.id)
              }
              const why = st.putOnPlatter(t.id)
              if (!why && old) st.toast(`“${old.title}” is back on the wall.`)
              return why
            }}
            onNotice={(text) => useSpindle.getState().toast(text)}
            setBusy={setBusy}
          />
        </group>
      ))}
      {free >= 0 && (
        <group
          position={[DECK_X, DECK_Y + 0.002, DECK_SLOTS[free]]}
          rotation-y={DECK_ROT}
          onClick={(e) => {
            e.stopPropagation()
            if (e.delta > 6) return
            useRoom.getState().go('deck', free)
          }}
          onPointerOver={() => (document.body.style.cursor = 'pointer')}
          onPointerOut={() => (document.body.style.cursor = '')}
        >
          <mesh rotation-x={-Math.PI / 2}>
            <planeGeometry args={[0.46, 0.36]} />
            <meshStandardMaterial color="#141a3f" transparent opacity={0.55} roughness={0.9} />
          </mesh>
          <mesh rotation-x={-Math.PI / 2} position={[0, 0.001, 0]}>
            <planeGeometry args={[0.3, 0.056]} />
            <meshStandardMaterial map={addPlate} transparent opacity={0.95} />
          </mesh>
        </group>
      )}
    </group>
  )
}

/** a little ring where you asked to walk to */
function NavMarker() {
  const ref = useRef<THREE.Mesh>(null)
  const mat = useRef<THREE.MeshBasicMaterial>(null)
  useFrame((state) => {
    const nav = useRoom.getState().nav
    if (!ref.current || !mat.current) return
    mat.current.opacity += ((nav ? 0.7 : 0) - mat.current.opacity) * 0.15
    if (nav) {
      ref.current.position.set(nav.x, 0.01, nav.z)
      ref.current.scale.setScalar(1 + Math.sin(state.clock.elapsedTime * 5) * 0.08)
    }
  })
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2}>
      <ringGeometry args={[0.16, 0.2, 40]} />
      <meshBasicMaterial ref={mat} color="#ffc94a" transparent opacity={0} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

function CameraRig() {
  const { camera, size } = useThree()
  const look = useRef(new THREE.Vector3(0, 1.1, 0))
  const goal = useRef(new THREE.Vector3())
  const goalLook = useRef(new THREE.Vector3())
  const off = useRef({ r: 0, b: 0 })

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const cam = camera as THREE.PerspectiveCamera
    const room = useRoom.getState()
    const W = size.width
    const H = size.height
    const k = 1 - Math.exp(-dt * 6)
    off.current.r += ((room.mode === 'walk' ? 0 : hudLayout.right) - off.current.r) * k
    off.current.b += ((room.mode === 'walk' ? 0 : hudLayout.bottom) - off.current.b) * k
    const P = off.current.r
    const S = off.current.b
    // frame the scene in the part of the screen the panel leaves free
    const fov = visibleFov(W, H)
    const fullFov = frameFov(fov, H, S)
    if (Math.abs(cam.fov - fullFov) > 0.01) cam.fov = fullFov
    cam.aspect = (W + P) / (H + S)
    if (P > 0.5 || S > 0.5) cam.setViewOffset(W + P, H + S, P, S, W, H)
    else cam.clearViewOffset()
    cam.updateProjectionMatrix()

    let pose: Pose | null = null
    if (room.mode === 'press') pose = PRESS_POSE
    else if (room.mode === 'clean') pose = CLEAN_POSE
    else if (room.mode === 'deck') pose = deckPose(room.deckIndex)
    else if (room.mode === 'wall') {
      // look where the records are: a short collection sits in the middle of the wall
      const st = useSpindle.getState()
      const out = new Set(st.turntables.map((t) => t.recordId))
      const n = Math.min(WALL_CAPACITY, st.records.filter((r) => !out.has(r.id) && r.id !== st.carrying).length)
      let lo = 0
      let hi = 0
      for (let i = 0; i < n; i++) {
        const sx = wallSlot(i).x
        lo = Math.min(lo, sx)
        hi = Math.max(hi, sx)
      }
      const x = Math.max(-1.7, Math.min(1.7, Math.max(lo, Math.min(hi, player.x))))
      pose = wallPose(x)
    }

    if (pose) {
      const c = framePose(pose, fov, W, H, P, S)
      goalLook.current.set(...pose.target)
      goal.current.set(...c)
    } else {
      // over the shoulder, a few steps behind
      // over the right shoulder, so the character never hides what you're walking toward
      const f = forward(player.h)
      const r = { x: -f.z, z: f.x }
      const back = W / H < 0.8 ? 3.1 : 2.6
      const side = W / H < 0.8 ? 0.38 : 0.55
      goal.current.set(player.x - f.x * back + r.x * side, 1.85, player.z - f.z * back + r.z * side)
      goalLook.current.set(player.x + f.x * 1.4 + r.x * side, 1.05, player.z + f.z * 1.4 + r.z * side)
    }
    goal.current.x = Math.max(ROOM.minX + 0.15, Math.min(ROOM.maxX - 0.15, goal.current.x))
    goal.current.z = Math.max(ROOM.minZ + 0.15, Math.min(ROOM.maxZ - 0.15, goal.current.z))
    goal.current.y = Math.min(CAM_MAX_Y, goal.current.y)

    const kc = 1 - Math.exp(-dt * (pose ? 4.5 : 6))
    cam.position.lerp(goal.current, kc)
    look.current.lerp(goalLook.current, kc)
    cam.lookAt(look.current)
  })
  return null
}
