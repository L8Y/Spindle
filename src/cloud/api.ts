// The only file that talks to Supabase. Everything online goes through CloudApi,
// so the rest of the app (and the tests) never touch the client directly.
import type { SideId } from '../types'

export interface CloudUser {
  id: string
  email: string
  name: string
}

export interface CloudTrack {
  id: string
  title: string
  /** where the song file sits in the bucket: <owner>/<record>/<file> */
  path: string
  duration: number
}

export interface CloudRecord {
  id: string
  owner: string
  ownerName?: string
  title: string
  artist: string
  color: string
  accent: string
  finish: string
  coverPath: string | null
  sides: Record<SideId, CloudTrack[]>
  pressedAt: string
}

export interface CloudMember {
  id: string
  name: string
  role: 'owner' | 'member'
}

export interface CloudPlaylist {
  id: string
  name: string
  owner: string
  members: CloudMember[]
  /** the records on it you can see, with who put each one there */
  records: (CloudRecord & { addedBy: string })[]
}

export interface InvitePreview {
  playlistId: string
  name: string
  ownerName: string
  records: number
}

/** an email on the invite list, and whether they've signed up yet */
export interface PersonInvite {
  email: string
  joined: boolean
}

/** someone who asked to join, waiting for the admin's yes or no */
export interface AccessRequest {
  email: string
  name: string
  note: string
  at: string
}

export interface CloudApi {
  currentUser(): Promise<CloudUser | null>
  onUserChange(cb: (u: CloudUser | null) => void): () => void
  /** email a sign-in link (and code) to this address */
  sendSignInLink(email: string, returnTo: string): Promise<void>
  verifyCode(email: string, code: string): Promise<void>
  /** for someone who has set a password in their account */
  signInWithPassword(email: string, password: string): Promise<void>
  /** sets or changes the signed-in person's own password */
  setPassword(password: string): Promise<void>
  signOut(): Promise<void>
  setName(name: string): Promise<void>

  upload(path: string, blob: Blob): Promise<void>
  download(path: string): Promise<Blob>
  removeFiles(paths: string[]): Promise<void>

  saveRecord(rec: CloudRecord): Promise<void>
  deleteRecord(id: string): Promise<void>
  myRecords(): Promise<CloudRecord[]>

  playlists(): Promise<CloudPlaylist[]>
  createPlaylist(name: string): Promise<string>
  addToPlaylist(playlistId: string, recordId: string): Promise<void>
  removeFromPlaylist(playlistId: string, recordId: string): Promise<void>
  leavePlaylist(playlistId: string): Promise<void>
  deletePlaylist(playlistId: string): Promise<void>
  /** a fresh share token for this playlist */
  makeInvite(playlistId: string): Promise<string>
  previewInvite(token: string): Promise<InvitePreview | null>
  joinPlaylist(token: string): Promise<string>

  /** sign-in is invite only; admins keep the list */
  amAdmin(): Promise<boolean>
  invitedPeople(): Promise<PersonInvite[]>
  invitePerson(email: string): Promise<void>
  uninvitePerson(email: string): Promise<void>
  /** anyone can ask to join; it never says whether the email was already on the list */
  requestAccess(email: string, name: string, note: string): Promise<void>
  accessRequests(): Promise<AccessRequest[]>
  approveRequest(email: string): Promise<void>
  declineRequest(email: string): Promise<void>
}

/** what to say when an email that isn't on the invite list tries to sign in */
export const NOT_INVITED = 'Spindle sign-in is invite only for now, and that email isn’t on the list yet.'

/** turn whatever a call threw into one plain sentence */
export function plainError(e: unknown): string {
  const msg =
    e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e ?? '')
  if (/invite only|not on the invite list|database error saving new user|signups? not allowed/i.test(msg)) return NOT_INVITED
  if (/invalid login credentials/i.test(msg))
    return 'That email and password don’t match. Haven’t set a password yet? Use an email link instead.'
  if (/reauthenticat/i.test(msg)) return 'For safety, sign in with an email link first, then set your password.'
  if (/should be different from the old password/i.test(msg)) return 'That’s already your password.'
  if (/password should be|weak password|at least \d+ characters/i.test(msg)) return 'Use a longer password, at least 8 characters.'
  if (/failed to fetch|network/i.test(msg)) return 'Couldn’t reach the server. Check your connection and try again.'
  if (/rate limit|too many/i.test(msg)) return 'Too many sign-in emails just now. Wait a few minutes, then try again.'
  if (/expired|invalid.*(otp|token)|token.*(invalid|expired)/i.test(msg))
    return 'That code or link has expired. Ask for a new one.'
  if (/payload too large|exceeded the maximum|too large/i.test(msg))
    return 'That song file is too big to keep online (50 MB at most).'
  return msg || 'Something went wrong. Try again.'
}
