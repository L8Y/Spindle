// An in-memory CloudApi with the same sharing rules as the database, for the
// tests and for trying the online screens locally without a Supabase project.
import type { CloudApi, CloudPlaylist, CloudRecord, CloudUser, InvitePreview } from './api'

interface Pl {
  id: string
  name: string
  owner: string
  members: Map<string, 'owner' | 'member'>
  records: { recordId: string; addedBy: string }[]
}

export interface MemoryWorld {
  users: Map<string, CloudUser>
  /** email to password, for people who set one */
  passwords: Map<string, string>
  records: Map<string, CloudRecord>
  files: Map<string, Blob>
  playlists: Map<string, Pl>
  invites: Map<string, { playlistId: string; revoked: boolean }>
  /** the last sign-in code "emailed" to each address */
  outbox: Map<string, string>
  /** when set, only these emails may make an account (like the database's invite list) */
  inviteList?: Set<string>
  admins: Set<string>
  /** who asked to join, like the database's access_requests */
  requests: Map<string, { name: string; note: string; at: string; declined: boolean }>
}

export const memoryWorld = (): MemoryWorld => ({
  users: new Map(),
  passwords: new Map(),
  records: new Map(),
  files: new Map(),
  playlists: new Map(),
  invites: new Map(),
  outbox: new Map(),
  admins: new Set(),
  requests: new Map(),
})

let n = 0
const id = (p: string) => `${p}-${++n}-${Math.random().toString(36).slice(2, 7)}`

export function memoryApi(world: MemoryWorld = memoryWorld(), signedInAs?: string): CloudApi {
  let me: string | null = signedInAs ?? null
  const listeners = new Set<(u: CloudUser | null) => void>()
  const emit = () => listeners.forEach((cb) => cb(me ? world.users.get(me) ?? null : null))
  const need = () => {
    if (!me) throw new Error('Sign in first')
    return me
  }
  const member = (pl: Pl | undefined) => !!pl && !!me && pl.members.has(me)
  const canSee = (recId: string) => {
    const r = world.records.get(recId)
    if (!r || !me) return false
    if (r.owner === me) return true
    return [...world.playlists.values()].some((pl) => member(pl) && pl.records.some((x) => x.recordId === recId))
  }
  const withName = (r: CloudRecord): CloudRecord => ({ ...r, ownerName: world.users.get(r.owner)?.name })

  return {
    async currentUser() {
      return me ? world.users.get(me) ?? null : null
    },
    onUserChange(cb) {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    async sendSignInLink(email) {
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('That email address doesn’t look right')
      const key = email.toLowerCase()
      const known = [...world.users.values()].some((x) => x.email === key)
      if (!known && world.inviteList && world.users.size && !world.inviteList.has(key))
        throw new Error('Database error saving new user')
      world.outbox.set(key, '123456')
    },
    async verifyCode(email, code) {
      const key = email.toLowerCase()
      if (world.outbox.get(key) !== code) throw new Error('invalid token: expired')
      world.outbox.delete(key)
      let u = [...world.users.values()].find((x) => x.email === key)
      if (!u) {
        u = { id: id('user'), email: key, name: key.split('@')[0] }
        world.users.set(u.id, u)
      }
      me = u.id
      emit()
    },
    async signInWithPassword(email, password) {
      const key = email.toLowerCase()
      const u = [...world.users.values()].find((x) => x.email === key)
      if (!u || !password || world.passwords.get(key) !== password) throw new Error('Invalid login credentials')
      me = u.id
      emit()
    },
    async setPassword(password) {
      const u = world.users.get(need())
      if (!u) throw new Error('Sign in first')
      if (password.length < 8) throw new Error('Password should be at least 8 characters.')
      if (world.passwords.get(u.email) === password) throw new Error('New password should be different from the old password.')
      world.passwords.set(u.email, password)
    },
    async signOut() {
      me = null
      emit()
    },
    async setName(name) {
      const u = world.users.get(need())
      if (u) u.name = name.slice(0, 40)
      emit()
    },

    async upload(path, blob) {
      if (path.split('/')[0] !== need()) throw new Error('new row violates row-level security policy')
      world.files.set(path, blob)
    },
    async download(path) {
      need()
      const [owner, recId] = path.split('/')
      if (owner !== me && !canSee(recId)) throw new Error('Object not found')
      const b = world.files.get(path)
      if (!b) throw new Error('Object not found')
      return b
    },
    async removeFiles(paths) {
      for (const p of paths) if (p.split('/')[0] === need()) world.files.delete(p)
    },

    async saveRecord(rec) {
      const who = need()
      const old = world.records.get(rec.id)
      if (rec.owner !== who || (old && old.owner !== who)) throw new Error('new row violates row-level security policy')
      world.records.set(rec.id, { ...rec })
    },
    async deleteRecord(recId) {
      const r = world.records.get(recId)
      if (r && r.owner === need()) {
        world.records.delete(recId)
        for (const pl of world.playlists.values()) pl.records = pl.records.filter((x) => x.recordId !== recId)
      }
    },
    async myRecords() {
      const who = need()
      return [...world.records.values()].filter((r) => r.owner === who).map(withName)
    },

    async playlists() {
      need()
      return [...world.playlists.values()].filter(member).map(
        (pl): CloudPlaylist => ({
          id: pl.id,
          name: pl.name,
          owner: pl.owner,
          members: [...pl.members].map(([uid, role]) => ({ id: uid, name: world.users.get(uid)?.name || 'A friend', role })),
          records: pl.records
            .filter((x) => world.records.has(x.recordId))
            .map((x) => ({ ...withName(world.records.get(x.recordId) as CloudRecord), addedBy: x.addedBy })),
        }),
      )
    },
    async createPlaylist(name) {
      const who = need()
      const pl: Pl = { id: id('pl'), name, owner: who, members: new Map([[who, 'owner']]), records: [] }
      world.playlists.set(pl.id, pl)
      return pl.id
    },
    async addToPlaylist(plId, recId) {
      const who = need()
      const pl = world.playlists.get(plId)
      const r = world.records.get(recId)
      if (!member(pl) || !r || r.owner !== who) throw new Error('new row violates row-level security policy')
      if (!pl!.records.some((x) => x.recordId === recId)) pl!.records.push({ recordId: recId, addedBy: who })
    },
    async removeFromPlaylist(plId, recId) {
      const who = need()
      const pl = world.playlists.get(plId)
      if (!pl) return
      pl.records = pl.records.filter((x) => !(x.recordId === recId && (x.addedBy === who || pl.owner === who)))
    },
    async leavePlaylist(plId) {
      const pl = world.playlists.get(plId)
      if (pl && pl.owner !== need()) pl.members.delete(me!)
    },
    async deletePlaylist(plId) {
      const pl = world.playlists.get(plId)
      if (pl && pl.owner === need()) world.playlists.delete(plId)
    },
    async makeInvite(plId) {
      need()
      if (!member(world.playlists.get(plId))) throw new Error('new row violates row-level security policy')
      const token = id('t').replace(/-/g, '')
      world.invites.set(token, { playlistId: plId, revoked: false })
      return token
    },
    async previewInvite(token): Promise<InvitePreview | null> {
      const inv = world.invites.get(token)
      const pl = inv && !inv.revoked ? world.playlists.get(inv.playlistId) : undefined
      if (!pl) return null
      return { playlistId: pl.id, name: pl.name, ownerName: world.users.get(pl.owner)?.name ?? '', records: pl.records.length }
    },
    async joinPlaylist(token) {
      const who = need()
      const inv = world.invites.get(token)
      const pl = inv && !inv.revoked ? world.playlists.get(inv.playlistId) : undefined
      if (!pl) throw new Error('This link has expired or was switched off')
      if (!pl.members.has(who)) pl.members.set(who, 'member')
      return pl.id
    },
  
    async amAdmin() {
      return !!me && world.admins.has(me)
    },
    async invitedPeople() {
      if (!me || !world.admins.has(me)) throw new Error('Only an admin can see the invite list')
      const emails = new Set([...world.users.values()].map((u) => u.email))
      return [...(world.inviteList ?? [])].reverse().map((email) => ({ email, joined: emails.has(email) }))
    },
    async invitePerson(email) {
      if (!me || !world.admins.has(me)) throw new Error('Only an admin can invite people')
      const clean = email.trim().toLowerCase()
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) throw new Error('That email address doesn’t look right')
      world.inviteList = world.inviteList ?? new Set()
      world.inviteList.add(clean)
      world.requests.delete(clean)
    },
    async uninvitePerson(email) {
      if (!me || !world.admins.has(me)) throw new Error('Only an admin can change the invite list')
      world.inviteList?.delete(email.trim().toLowerCase())
    },
    async requestAccess(email, name, note) {
      const clean = email.trim().toLowerCase()
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) throw new Error('That email address doesn’t look right')
      if (world.inviteList?.has(clean)) return
      const had = world.requests.get(clean)
      if (had?.declined) return
      world.requests.set(clean, { name: name.trim().slice(0, 60), note: note.trim().slice(0, 280), at: new Date().toISOString(), declined: false })
    },
    async accessRequests() {
      if (!me || !world.admins.has(me)) throw new Error('Only an admin can see requests to join')
      return [...world.requests.entries()]
        .filter(([, r]) => !r.declined)
        .reverse()
        .map(([email, r]) => ({ email, name: r.name, note: r.note, at: r.at }))
    },
    async approveRequest(email) {
      if (!me || !world.admins.has(me)) throw new Error('Only an admin can let people in')
      const clean = email.trim().toLowerCase()
      if (!world.requests.has(clean)) throw new Error('That request isn’t there any more')
      world.inviteList = world.inviteList ?? new Set()
      world.inviteList.add(clean)
      world.requests.delete(clean)
    },
    async declineRequest(email) {
      if (!me || !world.admins.has(me)) throw new Error('Only an admin can turn down requests')
      const r = world.requests.get(email.trim().toLowerCase())
      if (r) r.declined = true
    },
  }
}
