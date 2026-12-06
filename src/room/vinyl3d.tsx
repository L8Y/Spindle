import { RBox } from '../three/RBox'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { SideId, VinylRecord } from '../types'
import { otherSide } from '../lib/sides'
import { coverFontsReady } from '../lib/covers'
import { grooveDirectionMap, makeRecordTexture, type CoverImage, type RecordFace } from '../three/recordTexture'
import { RECORD_R } from '../three/geometry'
import { useCover } from '../lib/useCover'
import { sleeveCanvas } from './textures'

/**
 * Decode cover art from its blob. A bitmap made straight from the blob is always safe to
 * paint into a WebGL texture; an <img> of a blob URL can count as another origin inside a
 * locked-down frame, and then the sleeve came out blank white.
 */
export async function loadImage(url: string): Promise<CoverImage | undefined> {
  try {
    const blob = await (await fetch(url)).blob()
    return await createImageBitmap(blob)
  } catch {
    return new Promise((res) => {
      const img = new Image()
      img.onload = () => res(img)
      img.onerror = () => res(undefined)
      img.src = url
    })
  }
}

const discCache = new Map<string, RecordFace>()
const sleeveCache = new Map<string, THREE.Texture>()
const keyOf = (r: VinylRecord, url?: string) => `${r.id}|${r.color}|${r.accent}|${r.finish}|${r.title}|${r.artist}|${url ?? ''}`
const sideKey = (r: VinylRecord, side: SideId) =>
  `${side}|${(r.sides?.[side] ?? []).map((t) => `${t.title}:${Math.round(t.duration)}`).join(',')}`

/** both printed faces of a record: the side facing up, and the one underneath */
export interface RecordFaces {
  up?: RecordFace
  down?: RecordFace
}

/** the playing surfaces of a record, the side that faces up first */
export function useRecordTex(record?: VinylRecord, side: SideId = 'A'): RecordFaces {
  const url = useCover(record?.coverKey)
  return useFaces(record, url, side)
}

/** the printed sleeve */
export function useSleeveTex(record?: VinylRecord) {
  const url = useCover(record?.coverKey)
  return useCanvasTex(record, url, '', sleeveCache, sleeveCanvas)
}

/** for records that don't exist yet (on the press) */
export function useDraftTex(record: VinylRecord | undefined, url?: string): RecordFaces {
  return useFaces(record, url, 'A')
}

function useFaces(record: VinylRecord | undefined, url: string | undefined, side: SideId): RecordFaces {
  const other = otherSide(side)
  const up = useCanvasTex(record, url, record ? sideKey(record, side) : '', discCache, (r, img) => makeRecordTexture(r, side, img))
  const down = useCanvasTex(record, url, record ? sideKey(record, other) : '', discCache, (r, img) => makeRecordTexture(r, other, img))
  return useMemo(() => ({ up, down }), [up, down])
}

function useCanvasTex<T>(
  record: VinylRecord | undefined,
  url: string | undefined,
  extra: string,
  cache: Map<string, T>,
  make: (r: VinylRecord, img?: CoverImage) => T,
) {
  const key = record ? `${keyOf(record, url)}|${extra}` : ''
  const [tex, setTex] = useState<T | undefined>(() => cache.get(key))
  useEffect(() => {
    if (!record) return setTex(undefined)
    const hit = cache.get(key)
    if (hit) return setTex(hit)
    let live = true
    void (url ? loadImage(url) : Promise.resolve(undefined)).then(async (img) => {
      // the label's lettering needs its fonts before it's printed
      await coverFontsReady().catch(() => undefined)
      if (!live) return
      const t = cache.get(key) ?? make(record, img)
      cache.set(key, t)
      setTex(t)
    })
    return () => {
      live = false
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return tex
}

const THICK = 0.0019
const BEAD = 0.0012

/**
 * A 12" record lying flat, centred on its own origin. The face up is `faces.up`; turn the
 * record over (a new `side`) and it lifts, rolls over and settles with the other side up.
 */
export function RecordDisc({
  rec,
  faces,
  side = 'A',
  dust = 0,
  glow,
}: {
  rec: VinylRecord
  faces?: RecordFaces
  side?: SideId
  dust?: number
  glow?: number
}) {
  const see = rec.finish === 'translucent'
  const flipRef = useRef<THREE.Group>(null)
  const shown = useRef(side)
  const flip = useRef(1)
  // the faces this frame shows: during the roll, the old side is still on top until it turns past edge-on
  useEffect(() => {
    if (shown.current !== side) {
      shown.current = side
      flip.current = 0
    }
  }, [side])
  useFrame((_, dt) => {
    const f = flipRef.current
    if (!f) return
    if (flip.current < 1) flip.current = Math.min(1, flip.current + dt * 1.25)
    const k = flip.current
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
    // starts upside down (the old side up) and rolls to the new side up, lifting as it goes
    f.rotation.x = Math.PI * (1 - e)
    f.position.y = Math.sin(Math.PI * e) * 0.06
  })
  const dirs = useMemo(() => grooveDirectionMap(), [])
  const face = (f: RecordFace | undefined, attach: string, flipped: boolean) => (
    <meshPhysicalMaterial
      // a new material when the art arrives: three only adds a map to the shader when it compiles
      key={(f?.map.uuid ?? 'plain') + attach}
      attach={attach}
      map={f?.map}
      roughnessMap={f?.rough}
      color={f ? '#ffffff' : rec.color}
      roughness={1}
      metalness={0}
      clearcoat={0.55}
      clearcoatRoughness={0.22}
      anisotropy={0.85}
      anisotropyRotation={flipped ? Math.PI : 0}
      anisotropyMap={dirs}
      sheen={0.15}
      sheenColor="#ffffff"
      transparent={see}
      opacity={0.9}
      emissive={glow ? '#ff6a1a' : '#000000'}
      emissiveIntensity={glow ?? 0}
    />
  )
  return (
    <group ref={flipRef}>
      <mesh castShadow receiveShadow>
        <cylinderGeometry args={[RECORD_R - BEAD * 0.6, RECORD_R - BEAD * 0.6, THICK, 160]} />
        <meshStandardMaterial attach="material-0" color={rec.color} roughness={0.3} transparent={see} opacity={0.88} />
        {face(faces?.up, 'material-1', false)}
        {face(faces?.down, 'material-2', true)}
      </mesh>
      {/* the rounded, slightly raised edge of a pressed record */}
      <mesh rotation-x={Math.PI / 2} castShadow>
        <torusGeometry args={[RECORD_R - BEAD, BEAD, 10, 160]} />
        <meshPhysicalMaterial color={rec.color} roughness={0.25} clearcoat={0.7} clearcoatRoughness={0.15} transparent={see} opacity={0.9} />
      </mesh>
      {dust > 0.001 && <DustSpecks amount={dust} />}
    </group>
  )
}

const DUST_MAX = 700

/** specks and fibres of dust on top of a record */
export function DustSpecks({ amount }: { amount: number }) {
  const ref = useRef<THREE.InstancedMesh>(null)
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
    const d = ref.current
    if (!d) return
    specks.forEach((m, i) => d.setMatrixAt(i, m))
    d.instanceMatrix.needsUpdate = true
  }, [specks])
  useFrame(() => {
    if (ref.current) ref.current.count = Math.round(Math.pow(Math.max(0, Math.min(1, amount)), 0.9) * DUST_MAX)
  })
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, DUST_MAX]}>
      <planeGeometry args={[1, 1]} />
      <meshStandardMaterial color="#e9e4da" roughness={1} emissive="#5c5850" emissiveIntensity={0.5} side={THREE.DoubleSide} />
    </instancedMesh>
  )
}

/** a cardboard sleeve, standing upright, front facing +z */
export function Sleeve({ rec, size = 0.315 }: { rec: VinylRecord; size?: number }) {
  const tex = useSleeveTex(rec)
  return (
    <mesh castShadow receiveShadow>
      <RBox args={[size, size, 0.006]} />
      <meshStandardMaterial attach="material-0" color="#cdbd98" />
      <meshStandardMaterial attach="material-1" color="#cdbd98" />
      <meshStandardMaterial attach="material-2" color="#d9ccb0" />
      <meshStandardMaterial attach="material-3" color="#b9a983" />
      <meshStandardMaterial key={tex?.uuid ?? 'plain'} attach="material-4" map={tex} color={tex ? '#ffffff' : rec.color} roughness={0.75} />
      <meshStandardMaterial attach="material-5" color="#d9ccb0" roughness={0.8} />
    </mesh>
  )
}
