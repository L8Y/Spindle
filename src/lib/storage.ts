// Every byte Spindle keeps goes through this one interface, so the local
// browser backend can be swapped for a server one (say Supabase auth +
// Postgres + Storage) without touching the UI.
import { del, get, set } from 'idb-keyval'

export interface SpindleStorage {
  /** song files and sleeve images */
  putBlob(key: string, blob: Blob): Promise<void>
  getBlob(key: string): Promise<Blob | undefined>
  deleteBlob(key: string): Promise<void>
  /** the library: records, turntables, settings (JSON text) */
  getItem(key: string): string | null | Promise<string | null>
  setItem(key: string, value: string): void | Promise<void>
  removeItem(key: string): void | Promise<void>
}

const IDB_TIMEOUT_MS = 1500

/** Browser-only backend: IndexedDB + localStorage, falling back to memory. */
export function localBrowserStorage(): SpindleStorage {
  const blobs = new Map<string, Blob>()
  const items = new Map<string, string>()
  let idbOk = true
  // In some embedded frames IndexedDB throws, and in others it never answers at all.
  // Either way, give up on it quickly and keep everything in memory for this visit.
  const tryIdb = async <T>(fn: () => Promise<T>, fallback: T) => {
    if (!idbOk || typeof indexedDB === 'undefined') return fallback
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      return await Promise.race([
        fn(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('IndexedDB did not answer')), IDB_TIMEOUT_MS)
        }),
      ])
    } catch {
      idbOk = false
      return fallback
    } finally {
      clearTimeout(timer)
    }
  }
  return {
    async putBlob(key, blob) {
      blobs.set(key, blob)
      await tryIdb(() => set(key, blob), undefined)
    },
    async getBlob(key) {
      if (blobs.has(key)) return blobs.get(key)
      return tryIdb(() => get<Blob>(key), undefined)
    },
    async deleteBlob(key) {
      blobs.delete(key)
      await tryIdb(() => del(key), undefined)
    },
    getItem(key) {
      try {
        return localStorage.getItem(key)
      } catch {
        return items.get(key) ?? null
      }
    },
    setItem(key, value) {
      try {
        localStorage.setItem(key, value)
      } catch {
        items.set(key, value)
      }
    },
    removeItem(key) {
      try {
        localStorage.removeItem(key)
      } catch {
        items.delete(key)
      }
    },
  }
}

let backend: SpindleStorage = localBrowserStorage()

/** Swap the backend, e.g. after a user signs in. */
export function setBackend(next: SpindleStorage) {
  backend = next
}
export const storage = () => backend
