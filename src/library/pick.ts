// Picking the music on this device: a whole folder where the browser allows it, or chosen song files.
// Nothing here leaves the device.

export interface PickedFile {
  file: File
  /** where it sat inside the picked folder, e.g. "Rafi/Best of/01 Song.mp3"; just the name for loose files */
  path: string
}

const AUDIO = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus)$/i
const IMAGE = /\.(jpe?g|png|webp)$/i
/** a folder can be big; this many files is plenty for one go */
export const MAX_PICK = 2000

export const isAudio = (f: File) => f.type.startsWith('audio/') || AUDIO.test(f.name)
export const isImage = (f: File) => f.type.startsWith('image/') || IMAGE.test(f.name)

type DirHandle = {
  kind: 'directory'
  name: string
  values(): AsyncIterable<DirHandle | FileHandle>
}
type FileHandle = { kind: 'file'; name: string; getFile(): Promise<File> }
type WithDirPicker = { showDirectoryPicker?: (o?: { id?: string; mode?: 'read' }) => Promise<DirHandle> }

/** can this browser hand over a whole folder? */
export function canPickFolder() {
  if (typeof window === 'undefined') return false
  if ((window as unknown as WithDirPicker).showDirectoryPicker) return true
  return 'webkitdirectory' in document.createElement('input')
}

async function walk(dir: DirHandle, prefix: string, out: PickedFile[], depth: number) {
  if (depth > 6 || out.length >= MAX_PICK) return
  for await (const h of dir.values()) {
    if (out.length >= MAX_PICK) return
    if (h.name.startsWith('.')) continue
    if (h.kind === 'directory') await walk(h, `${prefix}${h.name}/`, out, depth + 1)
    else if (AUDIO.test(h.name) || IMAGE.test(h.name)) out.push({ file: await h.getFile(), path: prefix + h.name })
  }
}

function viaInput(setup: (input: HTMLInputElement) => void): Promise<PickedFile[] | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.style.display = 'none'
    setup(input)
    let done = false
    const finish = (v: PickedFile[] | null) => {
      if (done) return
      done = true
      input.remove()
      resolve(v)
    }
    input.addEventListener('change', () => {
      const files = [...(input.files ?? [])]
      finish(
        files
          .filter((f) => isAudio(f) || isImage(f))
          .slice(0, MAX_PICK)
          .map((f) => ({ file: f, path: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name })),
      )
    })
    input.addEventListener('cancel', () => finish(null))
    document.body.appendChild(input)
    input.click()
  })
}

/** ask for a music folder; null if they backed out */
export async function pickFolder(): Promise<PickedFile[] | null> {
  const picker = (window as unknown as WithDirPicker).showDirectoryPicker
  if (picker) {
    try {
      const dir = await picker.call(window, { id: 'spindle-music', mode: 'read' })
      const out: PickedFile[] = []
      await walk(dir, `${dir.name}/`, out, 0)
      return out
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return null
      // some browsers list the picker but refuse it (embedded frames); fall back to the plain one
    }
  }
  return viaInput((i) => {
    ;(i as HTMLInputElement & { webkitdirectory: boolean }).webkitdirectory = true
  })
}

/** ask for some songs (and, if they like, a cover picture) */
export function pickSongs(): Promise<PickedFile[] | null> {
  return viaInput((i) => {
    i.accept = 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,image/*'
  })
}
