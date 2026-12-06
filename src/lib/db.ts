import { get, set, del } from 'idb-keyval'

export const putBlob = (key: string, blob: Blob) => set(key, blob)
export const getBlob = (key: string) => get<Blob>(key)
export const deleteBlob = (key: string) => del(key)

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
