import { RBox } from '../three/RBox'
import { useDraftTracks } from '../hud/PressPanel'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { VinylRecord } from '../types'
import { PRESS_TABLE } from './layout'
import { useRoom, type PressPhase } from './roomStore'
import { RecordDisc, useDraftTex } from './vinyl3d'
import { plateTexture } from './textures'
import { PRESETS } from './presets'
import { SIDES, SLOTS, SLOTS_PER_SIDE } from '../lib/sides'

const IRON = '#0d5f5c'
const CHROME = { color: '#c8ccd2', metalness: 0.95, roughness: 0.2 }

/** a workbench against the left wall with a little hydraulic record press on it */
export function PressStation({ onUse }: { onUse: () => void }) {
  const t = PRESS_TABLE
  const mode = useRoom((s) => s.mode)
  const here = mode === 'press'
  const sign = useMemo(() => plateTexture('PRESSING ROOM', '#ffc94a', '#7a1c26', 1024, 160, 'serif'), [])
  return (
    <group
      onClick={
        here
          ? undefined
          : (e) => {
              e.stopPropagation()
              onUse()
            }
      }
      onPointerOver={() => !here && (document.body.style.cursor = 'pointer')}
      onPointerOut={() => (document.body.style.cursor = '')}
    >
      <Workbench />
      {/* everything on the bench: local +z faces the room, local +x runs toward the back wall */}
      <group position={[t.x, t.h, t.z]} rotation-y={Math.PI / 2}>
        <Press />
        <PuckTray position={[-0.62, 0, 0.12]} />
        <LabelStack position={[0.6, 0, 0.14]} />
        <SlotTicket position={[0.36, 0, 0.28]} />
        <BenchLamp position={[0.78, 0, -0.26]} />
      </group>
      <mesh position={[-4.49, 2.05, t.z]} rotation-y={Math.PI / 2}>
        <planeGeometry args={[1.3, 0.2]} />
        <meshStandardMaterial map={sign} roughness={0.6} />
      </mesh>
    </group>
  )
}

function Workbench() {
  const t = PRESS_TABLE
  const legs = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => [t.x + sx * (t.w / 2 - 0.07), t.z + sz * (t.d / 2 - 0.07)]))
  return (
    <group>
      <RoundedBox args={[t.w, 0.06, t.d]} radius={0.012} smoothness={3} position={[t.x, t.h - 0.03, t.z]} castShadow receiveShadow>
        <meshStandardMaterial color="#7a4b2a" roughness={0.6} />
      </RoundedBox>
      {legs.map(([x, z], i) => (
        <mesh key={i} position={[x, (t.h - 0.06) / 2, z]} castShadow>
          <RBox args={[0.07, t.h - 0.06, 0.07]} />
          <meshStandardMaterial color="#5c3820" roughness={0.7} />
        </mesh>
      ))}
      {/* lower shelf */}
      <mesh position={[t.x, 0.18, t.z]} receiveShadow castShadow>
        <RBox args={[t.w - 0.08, 0.025, t.d - 0.08]} />
        <meshStandardMaterial color="#5c3820" roughness={0.7} />
      </mesh>
      {/* boxes of blank sleeves on the shelf */}
      {[-0.6, 0, 0.55].map((dz, i) => (
        <mesh key={i} position={[t.x + 0.04, 0.18 + 0.12, t.z + dz]} castShadow>
          <RBox args={[0.36, 0.22, 0.38]} />
          <meshStandardMaterial color={['#b89b6c', '#a88a5c', '#c4a878'][i]} roughness={0.9} />
        </mesh>
      ))}
    </group>
  )
}

function useDraft() {
  const p = useRoom((s) => s.press)
  const sides = useDraftTracks()
  const rec = useMemo<VinylRecord>(
    () => ({
      id: 'draft',
      title: p.title || 'Your record',
      artist: '',
      color: p.color,
      accent: p.accent,
      finish: p.finish,
      sides,
      dust: 0,
      pressedAt: 0,
      plays: 0,
    }),
    [p.title, p.color, p.accent, p.finish, sides],
  )
  return { p, rec }
}

/** how far through each step we are, for the animation */
const timing: Record<PressPhase, number> = { idle: 1, loaded: 1, heating: 1.0, pressing: 1.4, cooling: 1.0, pressed: 1 }

function Press() {
  const { p, rec } = useDraft()
  const tex = useDraftTex(p.phase === 'pressed' || p.phase === 'cooling' ? rec : undefined, p.coverUrl)
  const ram = useRef<THREE.Group>(null)
  const puck = useRef<THREE.Mesh>(null)
  const puckMat = useRef<THREE.MeshStandardMaterial>(null)
  const needle = useRef<THREE.Group>(null)
  const steam = useRef<THREE.Group>(null)
  const lamp = useRef<THREE.MeshStandardMaterial>(null)
  const since = useRef({ phase: p.phase, at: 0 })
  const plate = useMemo(() => plateTexture('SPINDLE PRESSING Co. · No.7', '#141a3f', '#f2a516', 1024, 96), [])

  const UP = 0.47
  const DOWN = 0.128

  useFrame((state, dt) => {
    const now = state.clock.elapsedTime
    if (since.current.phase !== p.phase) since.current = { phase: p.phase, at: now }
    const k = Math.min(1, (now - since.current.at) / timing[p.phase])
    const ease = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
    const ph = p.phase
    let ramY = UP
    if (ph === 'pressing') ramY = UP + (DOWN - UP) * Math.min(1, ease * 1.6)
    if (ph === 'cooling') ramY = DOWN + (UP - DOWN) * ease
    if (ram.current) ram.current.position.y += (ramY - ram.current.position.y) * Math.min(1, dt * 18)

    if (puck.current) {
      const flat = ph === 'pressing' ? Math.min(1, Math.max(0, (ease - 0.45) / 0.55)) : 0
      puck.current.visible = ph === 'loaded' || ph === 'heating' || ph === 'pressing'
      puck.current.scale.set(1 + flat * 2.0, 1 - flat * 0.92, 1 + flat * 2.0)
      puck.current.position.y = 0.126 + (0.03 * (1 - flat * 0.92)) / 2
    }
    if (puckMat.current) {
      const glow = ph === 'heating' ? ease : ph === 'pressing' ? 1 - ease * 0.6 : 0
      puckMat.current.emissiveIntensity = glow * 1.4
    }
    if (needle.current) {
      const psi = ph === 'pressing' ? ease : ph === 'heating' ? ease * 0.25 : ph === 'cooling' ? 1 - ease : 0
      needle.current.rotation.z = 2.2 - psi * 4.0 + Math.sin(now * 30) * 0.02 * psi
    }
    if (steam.current) {
      const on = ph === 'heating' || ph === 'cooling'
      steam.current.children.forEach((c, i) => {
        const m = (c as THREE.Mesh).material as THREE.MeshBasicMaterial
        const life = (now * 0.8 + i / steam.current!.children.length) % 1
        c.position.y = 0.14 + life * 0.42
        c.scale.setScalar(0.03 + life * 0.09)
        m.opacity = on ? (1 - life) * 0.32 : Math.max(0, m.opacity - dt)
      })
    }
    if (lamp.current) lamp.current.emissiveIntensity = ph === 'heating' || ph === 'pressing' ? 3 + Math.sin(now * 12) : ph === 'pressed' ? 1.4 : 0.15
  })

  return (
    <group>
      {/* cast iron base */}
      <RoundedBox args={[0.52, 0.09, 0.42]} radius={0.02} smoothness={4} position={[0, 0.045, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={IRON} roughness={0.55} metalness={0.3} />
      </RoundedBox>
      <mesh position={[0, 0.06, 0.211]}>
        <planeGeometry args={[0.36, 0.034]} />
        <meshStandardMaterial map={plate} metalness={0.6} roughness={0.35} />
      </mesh>
      {/* bottom die */}
      <mesh position={[0, 0.105, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.175, 0.18, 0.03, 64]} />
        <meshStandardMaterial {...CHROME} />
      </mesh>
      <mesh position={[0, 0.121, 0]}>
        <cylinderGeometry args={[0.16, 0.16, 0.002, 64]} />
        <meshStandardMaterial color="#8d9298" metalness={0.9} roughness={0.35} />
      </mesh>
      {/* columns */}
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * 0.21, 0.42, sz * 0.15]} castShadow>
            <cylinderGeometry args={[0.016, 0.016, 0.66, 20]} />
            <meshStandardMaterial {...CHROME} />
          </mesh>
        )),
      )}
      {/* crown */}
      <RoundedBox args={[0.52, 0.1, 0.42]} radius={0.02} smoothness={4} position={[0, 0.77, 0]} castShadow>
        <meshStandardMaterial color={IRON} roughness={0.55} metalness={0.3} />
      </RoundedBox>
      {/* pressure gauge on the crown */}
      <group position={[0.14, 0.77, 0.212]}>
        <mesh rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.042, 0.042, 0.012, 40]} />
          <meshStandardMaterial color="#c9a259" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0, 0.0065]}>
          <circleGeometry args={[0.035, 40]} />
          <meshStandardMaterial color="#f1e6cc" roughness={0.6} />
        </mesh>
        <mesh position={[0.018, -0.012, 0.007]}>
          <circleGeometry args={[0.009, 20, 0, Math.PI]} />
          <meshBasicMaterial color="#8e2a1d" />
        </mesh>
        <group ref={needle} position={[0, 0, 0.008]} rotation-z={2.2}>
          <mesh position={[0, 0.014, 0]}>
            <RBox args={[0.0025, 0.03, 0.001]} />
            <meshBasicMaterial color="#1a1208" />
          </mesh>
        </group>
      </group>
      {/* pilot lamp */}
      <mesh position={[-0.16, 0.77, 0.213]}>
        <sphereGeometry args={[0.012, 16, 12]} />
        <meshStandardMaterial ref={lamp} color="#ff8a3a" emissive="#ff6a1a" emissiveIntensity={0.15} toneMapped={false} />
      </mesh>
      {/* the ram and top die */}
      <group ref={ram} position={[0, UP, 0]}>
        <mesh position={[0, 0.37, 0]} castShadow>
          <cylinderGeometry args={[0.045, 0.045, 0.7, 32]} />
          <meshStandardMaterial {...CHROME} />
        </mesh>
        <mesh position={[0, 0.02, 0]} castShadow>
          <cylinderGeometry args={[0.18, 0.175, 0.04, 64]} />
          <meshStandardMaterial {...CHROME} />
        </mesh>
        <mesh position={[0, 0.045, 0]}>
          <cylinderGeometry args={[0.09, 0.12, 0.02, 48]} />
          <meshStandardMaterial color={IRON} roughness={0.55} metalness={0.3} />
        </mesh>
      </group>
      {/* the puck of hot vinyl, and the record it becomes */}
      <mesh ref={puck} position={[0, 0.141, 0]} visible={false} castShadow>
        <cylinderGeometry args={[0.052, 0.056, 0.03, 40]} />
        <meshStandardMaterial ref={puckMat} color={p.color} roughness={0.35} emissive="#ff5a1a" emissiveIntensity={0} />
      </mesh>
      {(p.phase === 'cooling' || p.phase === 'pressed') && (
        <group position={[0, 0.124, 0]}>
          <RecordDisc rec={rec} faces={tex} />
        </group>
      )}
      <group ref={steam}>
        {Array.from({ length: 7 }, (_, i) => (
          <mesh key={i} position={[Math.cos(i * 2.4) * 0.16, 0.2, Math.sin(i * 2.4) * 0.16]}>
            <sphereGeometry args={[1, 12, 10]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0} depthWrite={false} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

/** a tray of colourful vinyl pucks, one of each preset */
function PuckTray(props: { position: [number, number, number] }) {
  return (
    <group {...props}>
      <mesh position={[0, 0.012, 0]} castShadow receiveShadow>
        <RBox args={[0.26, 0.024, 0.2]} />
        <meshStandardMaterial color="#3a2a1d" roughness={0.7} />
      </mesh>
      {PRESETS.map((pr, i) => (
        <mesh key={pr.name} position={[-0.09 + (i % 4) * 0.06, 0.036, -0.045 + Math.floor(i / 4) * 0.09]} castShadow>
          <cylinderGeometry args={[0.024, 0.026, 0.022, 24]} />
          <meshStandardMaterial color={pr.color} roughness={0.35} transparent={pr.finish === 'translucent'} opacity={0.9} />
        </mesh>
      ))}
    </group>
  )
}

/** a short stack of blank centre labels */
function LabelStack(props: { position: [number, number, number] }) {
  return (
    <group {...props}>
      {Array.from({ length: 6 }, (_, i) => (
        <mesh key={i} position={[(i % 2) * 0.002, 0.002 + i * 0.003, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.05, 0.002, 32]} />
          <meshStandardMaterial color={i % 2 ? '#f1e6cc' : '#e9dcc0'} roughness={0.9} />
        </mesh>
      ))}
    </group>
  )
}

function BenchLamp(props: { position: [number, number, number] }) {
  return (
    <group {...props}>
      <mesh position={[0, 0.012, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.08, 0.024, 32]} />
        <meshStandardMaterial color="#7a1c26" metalness={0.4} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.24, 0]} castShadow>
        <cylinderGeometry args={[0.008, 0.008, 0.46, 12]} />
        <meshStandardMaterial color="#c9a259" metalness={0.8} roughness={0.3} />
      </mesh>
      <group position={[0, 0.47, 0.06]} rotation-x={0.7}>
        <mesh castShadow>
          <coneGeometry args={[0.09, 0.13, 32, 1, true]} />
          <meshStandardMaterial color="#7a1c26" metalness={0.4} roughness={0.4} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, -0.04, 0]}>
          <sphereGeometry args={[0.03, 16, 12]} />
          <meshStandardMaterial color="#fff2d6" emissive="#ffd9a0" emissiveIntensity={3} toneMapped={false} />
        </mesh>
      </group>
      <pointLight position={[0, 0.38, 0.16]} intensity={0.9} distance={1.6} color="#ffd9a0" />
    </group>
  )
}

/** a pressing order clipped to a little board: every slot on the record, filled or free */
function SlotTicket(props: { position: [number, number, number] }) {
  const sides = useDraftTracks()
  const title = useRoom((s) => s.press.title)
  const card = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 680
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return { c, t }
  }, [])
  useEffect(() => {
    const g = card.c.getContext('2d')
    if (!g) return
    const W = 512
    g.fillStyle = '#f4e8cc'
    g.fillRect(0, 0, W, 680)
    g.fillStyle = '#7a1c26'
    g.fillRect(0, 0, W, 92)
    g.fillStyle = '#ffc94a'
    g.font = '400 44px "Yatra One", Georgia, serif'
    g.textAlign = 'center'
    g.fillText('Pressing order', W / 2, 62)
    g.fillStyle = '#141a3f'
    g.font = 'italic 30px Georgia, serif'
    const name = (title || 'Your record').slice(0, 26)
    g.fillText(name, W / 2, 140)
    let y = 192
    let filled = 0
    for (const side of SIDES) {
      g.textAlign = 'left'
      g.fillStyle = '#0d5f5c'
      g.font = '400 34px "Yatra One", Georgia, serif'
      g.fillText(`Side ${side}`, 34, y + 8)
      y += 26
      for (let i = 0; i < SLOTS_PER_SIDE; i++) {
        const tr = sides[side][i]
        y += 40
        g.font = '700 30px "Courier New", monospace'
        g.fillStyle = tr ? '#141a3f' : 'rgba(20,26,63,0.4)'
        g.fillText(`${side}${i + 1}`, 40, y)
        if (tr) {
          filled++
          g.font = '32px Georgia, serif'
          const words = tr.title || `Track ${i + 1}`
          g.fillText(words.length > 20 ? words.slice(0, 19) + '…' : words, 100, y)
          g.fillStyle = '#e8674f'
          g.beginPath()
          g.arc(W - 46, y - 8, 10, 0, Math.PI * 2)
          g.fill()
        } else {
          g.setLineDash([8, 8])
          g.strokeStyle = 'rgba(20,26,63,0.35)'
          g.lineWidth = 2
          g.beginPath()
          g.moveTo(100, y - 6)
          g.lineTo(W - 70, y - 6)
          g.stroke()
          g.setLineDash([])
          g.beginPath()
          g.arc(W - 46, y - 8, 10, 0, Math.PI * 2)
          g.stroke()
        }
      }
      y += 34
    }
    g.textAlign = 'center'
    g.fillStyle = '#7a1c26'
    g.font = '700 24px "Courier New", monospace'
    const left = SLOTS - filled
    g.fillText(left ? `${left} OF ${SLOTS} SLOTS FREE` : 'FULL RECORD', W / 2, 660)
    card.t.needsUpdate = true
  }, [card, sides, title])
  useEffect(() => () => card.t.dispose(), [card])
  return (
    <group {...props} rotation-x={-0.32}>
      <mesh position={[0, 0.175, -0.006]} castShadow>
        <RBox args={[0.28, 0.35, 0.008]} radius={0.003} />
        <meshStandardMaterial color="#5c3820" roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.166, 0.0005]}>
        <planeGeometry args={[0.25, 0.332]} />
        <meshStandardMaterial map={card.t} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.342, 0.004]}>
        <RBox args={[0.08, 0.022, 0.012]} radius={0.004} />
        <meshStandardMaterial color="#c8ccd2" metalness={0.9} roughness={0.25} />
      </mesh>
    </group>
  )
}
