import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { VinylRecord } from '../types'
import { makeRecordTexture, type CoverImage } from '../three/recordTexture'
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

const discCache = new Map<string, THREE.Texture>()
const sleeveCache = new Map<string, THREE.Texture>()
const keyOf = (r: VinylRecord, url?: string) => `${r.id}|${r.color}|${r.accent}|${r.finish}|${r.title}|${url ?? ''}`

/** the playing surface of a record, cover art on the label */
export function useRecordTex(record?: VinylRecord) {
  const url = useCover(record?.coverKey)
  return useCanvasTex(record, url, discCache, makeRecordTexture)
}

/** the printed sleeve */
export function useSleeveTex(record?: VinylRecord) {
  const url = useCover(record?.coverKey)
  return useCanvasTex(record, url, sleeveCache, sleeveCanvas)
}

/** for records that don't exist yet (on the press) */
export function useDraftTex(record: VinylRecord | undefined, url?: string) {
  return useCanvasTex(record, url, discCache, makeRecordTexture)
}

function useCanvasTex(
  record: VinylRecord | undefined,
  url: string | undefined,
  cache: Map<string, THREE.Texture>,
  make: (r: VinylRecord, img?: CoverImage) => THREE.Texture,
) {
  const key = record ? keyOf(record, url) : ''
  const [tex, setTex] = useState<THREE.Texture | undefined>(() => cache.get(key))
  useEffect(() => {
    if (!record) return setTex(undefined)
    const hit = cache.get(key)
    if (hit) return setTex(hit)
    let live = true
    void (url ? loadImage(url) : Promise.resolve(undefined)).then((img) => {
      if (!live) return
      // an image that hasn't arrived yet (url still loading) is simply skipped
      const t = make(record, img)
      cache.set(key, t)
      setTex(t)
    })
    return () => {
      live = false
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return tex
}

/** a 12" record lying flat, centred on its own origin */
export function RecordDisc({ rec, tex, dust = 0, glow }: { rec: VinylRecord; tex?: THREE.Texture; dust?: number; glow?: number }) {
  const see = rec.finish === 'translucent'
  return (
    <group>
      <mesh castShadow receiveShadow>
        <cylinderGeometry args={[RECORD_R, RECORD_R, 0.0022, 128]} />
        <meshStandardMaterial attach="material-0" color={rec.color} roughness={0.4} transparent={see} opacity={0.88} />
        <meshPhysicalMaterial
          // a new material when the art arrives: three only adds a map to the shader when it compiles
          key={tex?.uuid ?? 'plain'}
          attach="material-1"
          map={tex}
          color={tex ? '#ffffff' : rec.color}
          roughness={0.32}
          clearcoat={0.8}
          clearcoatRoughness={0.18}
          transparent={see}
          opacity={0.9}
          emissive={glow ? '#ff6a1a' : '#000000'}
          emissiveIntensity={glow ?? 0}
        />
        <meshStandardMaterial attach="material-2" color={rec.color} />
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
      <boxGeometry args={[size, size, 0.006]} />
      <meshStandardMaterial attach="material-0" color="#cdbd98" />
      <meshStandardMaterial attach="material-1" color="#cdbd98" />
      <meshStandardMaterial attach="material-2" color="#d9ccb0" />
      <meshStandardMaterial attach="material-3" color="#b9a983" />
      <meshStandardMaterial key={tex?.uuid ?? 'plain'} attach="material-4" map={tex} color={tex ? '#ffffff' : rec.color} roughness={0.75} />
      <meshStandardMaterial attach="material-5" color="#d9ccb0" roughness={0.8} />
    </mesh>
  )
}
