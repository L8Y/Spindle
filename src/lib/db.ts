import { storage } from './storage'

export const putBlob = (key: string, blob: Blob) => storage().putBlob(key, blob)
export const getBlob = (key: string) => storage().getBlob(key)
export const deleteBlob = (key: string) => storage().deleteBlob(key)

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
