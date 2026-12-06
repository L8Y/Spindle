import { get, set, del } from 'idb-keyval'

// IndexedDB keeps songs and sleeves in the browser. Where it is unavailable
// (private windows, sandboxed frames) Spindle falls back to memory for the session.
const memory = new Map<string, Blob>()
let idbOk = true

export async function putBlob(key: string, blob: Blob) {
  memory.set(key, blob)
  if (!idbOk) return
  try {
    await set(key, blob)
  } catch {
    idbOk = false
  }
}

export async function getBlob(key: string): Promise<Blob | undefined> {
  if (memory.has(key)) return memory.get(key)
  if (!idbOk) return undefined
  try {
    return await get<Blob>(key)
  } catch {
    idbOk = false
    return undefined
  }
}

export async function deleteBlob(key: string) {
  memory.delete(key)
  if (!idbOk) return
  try {
    await del(key)
  } catch {
    idbOk = false
  }
}

const urlCache = new Map<string, string>()

/** Object URL for a stored blob, cached for the session. */
export async function blobUrl(key: string): Promise<string | undefined> {
  const hit = urlCache.get(key)
  if (hit) return hit
  const blob = await getBlob(key)
  if (!blob) return undefined
  const url = URL.createObjectURL(blob)
  urlCache.set(key, url)
  return url
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
