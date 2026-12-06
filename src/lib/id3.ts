// Tiny ID3v2.3/2.4 reader: title, artist and embedded cover art, so a song's
// own sleeve can be pulled in when you press it.

export interface Tags {
  title?: string
  artist?: string
  album?: string
  cover?: Blob
}

function syncsafe(b: Uint8Array, o: number) {
  return ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f)
}

function decodeText(bytes: Uint8Array) {
  const enc = bytes[0]
  const body = bytes.subarray(1)
  const label = enc === 1 ? 'utf-16' : enc === 2 ? 'utf-16be' : enc === 3 ? 'utf-8' : 'latin1'
  return new TextDecoder(label).decode(body).replace(/\0+$/g, '').split('\0')[0].trim()
}

export async function readTags(file: Blob): Promise<Tags> {
  try {
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer())
    if (head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return {}
    const ver = head[3]
    const size = syncsafe(head, 6)
    const b = new Uint8Array(await file.slice(10, 10 + size).arrayBuffer())
    const tags: Tags = {}
    let o = 0
    while (o + 10 < b.length) {
      const id = String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3])
      if (!/^[A-Z0-9]{4}$/.test(id)) break
      const fsize = ver === 4 ? syncsafe(b, o + 4) : (b[o + 4] << 24) | (b[o + 5] << 16) | (b[o + 6] << 8) | b[o + 7]
      const data = b.subarray(o + 10, o + 10 + fsize)
      if (id === 'TIT2') tags.title = decodeText(data)
      if (id === 'TPE1') tags.artist = decodeText(data)
      if (id === 'TALB') tags.album = decodeText(data)
      if (id === 'APIC' && !tags.cover) {
        const enc = data[0]
        let i = 1
        let mime = ''
        while (data[i] !== 0 && i < data.length) mime += String.fromCharCode(data[i++])
        i += 2 // null + picture type
        if (enc === 1 || enc === 2) {
          while (i + 1 < data.length && !(data[i] === 0 && data[i + 1] === 0)) i += 2
          i += 2
        } else {
          while (data[i] !== 0 && i < data.length) i++
          i += 1
        }
        tags.cover = new Blob([data.slice(i)], { type: mime || 'image/jpeg' })
      }
      o += 10 + fsize
    }
    return tags
  } catch {
    return {}
  }
}
