import { useEffect, useState } from 'react'
import { blobUrl } from './db'

export function useCover(key?: string) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    let live = true
    if (!key) {
      setUrl(undefined)
      return
    }
    void blobUrl(key).then((u) => live && setUrl(u))
    return () => {
      live = false
    }
  }, [key])
  return url
}
