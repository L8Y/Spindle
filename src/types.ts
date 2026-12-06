export type VinylFinish = 'solid' | 'translucent' | 'marble' | 'splatter'
export type TurntableBody = 'walnut' | 'onyx' | 'ivory' | 'teal'

export interface VinylRecord {
  id: string
  title: string
  artist: string
  color: string
  accent: string
  finish: VinylFinish
  /** idb key of the cover image blob, if any */
  coverKey?: string
  /** idb key of the audio blob */
  audioKey: string
  duration: number
  /** 0 = spotless, 1 = filthy */
  dust: number
  pressedAt: number
  plays: number
  /** the house band's demo pressing, whose sound can be made again if it goes missing */
  demo?: boolean
}

export interface Turntable {
  id: string
  name: string
  body: TurntableBody
  /** record on the platter */
  recordId: string | null
  /** record out of its sleeve, lying on the desk beside the turntable, waiting to be placed */
  heldRecordId?: string | null
  lidOpen: boolean
}

export type View = 'press' | 'rack' | 'desk'
