import { storage } from './storage'

export const putBlob = (key: string, blob: Blob) => storage().putBlob(key, blob)
/** fetches a song or sleeve kept online; set while online mode is on */
let cloudFetch: ((path: string) => Promise<Blob>) | null = null
export const setCloudFetch = (fn: typeof cloudFetch) => {
  cloudFetch = fn
}
/** keys of things kept online look like "cloud:<owner>/<record>/<file>" */
export const CLOUD_PREFIX = 'cloud:'

export async function getBlob(key: string): Promise<Blob | undefined> {
  const local = await storage().getBlob(key)
  if (local || !key.startsWith(CLOUD_PREFIX) || !cloudFetch) return local
  // not in this browser yet: fetch it once and keep a copy
  const blob = await cloudFetch(key.slice(CLOUD_PREFIX.length)).catch(() => undefined)
  if (blob) await storage().putBlob(key, blob)
  return blob
}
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
