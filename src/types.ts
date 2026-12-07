export type VinylFinish = 'solid' | 'translucent' | 'marble' | 'splatter'
export type TurntableBody = 'walnut' | 'onyx' | 'ivory' | 'teal'

export type SideId = 'A' | 'B'

/** one song cut into one side of a record */
export interface Track {
  id: string
  title: string
  /** idb key of the audio blob */
  audioKey: string
  /** seconds */
  duration: number
}

export interface VinylRecord {
  id: string
  title: string
  artist: string
  color: string
  accent: string
  finish: VinylFinish
  /** idb key of the cover image blob, if any */
  coverKey?: string
  /** the songs on each side, in groove order: outside edge first */
  sides: Record<SideId, Track[]>
  /** 0 = spotless, 1 = filthy */
  dust: number
  pressedAt: number
  plays: number
  /** the house band's demo pressing, whose sound can be made again if it goes missing */
  demo?: boolean
  /** one of the free starter records every room begins with; its song is served with the site, never uploaded */
  starter?: boolean
  /** who made the music and its licence, shown with the record */
  credit?: string
  /** set once the record is kept online (signed-in mode) */
  cloud?: RecordCloud
}

export interface RecordCloud {
  owner: string
  ownerName?: string
  /** pressed by whoever is signed in here */
  mine: boolean
  /** came down from the server rather than being pressed in this browser */
  pulled?: boolean
  /** what was last saved online, so changes get saved again */
  sig?: string
}

export interface Turntable {
  id: string
  name: string
  body: TurntableBody
  /** record on the platter */
  recordId: string | null
  /** which side of that record faces up */
  side?: SideId
  /** record out of its sleeve, lying on the desk beside the turntable, waiting to be placed */
  heldRecordId?: string | null
  lidOpen: boolean
}

export type View = 'press' | 'rack' | 'desk'
