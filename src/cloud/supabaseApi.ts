// CloudApi on Supabase: auth by emailed link or code, Postgres tables, and the private bucket.
// Loaded only when online mode is configured, so guest mode never downloads it.
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import type { SideId } from '../types'
import { BUCKET, cloudConfig } from './config'
import type { CloudApi, CloudPlaylist, CloudRecord, CloudTrack, CloudUser } from './api'

interface RecordRow {
  id: string
  owner: string
  title: string
  artist: string
  color: string
  accent: string
  finish: string
  cover_path: string | null
  sides: Record<SideId, CloudTrack[]> | null
  pressed_at: string
  profiles?: { display_name: string } | null
}

const toRecord = (r: RecordRow): CloudRecord => ({
  id: r.id,
  owner: r.owner,
  ownerName: r.profiles?.display_name || undefined,
  title: r.title,
  artist: r.artist,
  color: r.color,
  accent: r.accent,
  finish: r.finish,
  coverPath: r.cover_path,
  sides: { A: r.sides?.A ?? [], B: r.sides?.B ?? [] },
  pressedAt: r.pressed_at,
})

const RECORD_COLS = 'id, owner, title, artist, color, accent, finish, cover_path, sides, pressed_at, profiles(display_name)'

function check<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error
  return res.data
}

export function supabaseApi(client?: SupabaseClient): CloudApi {
  const sb =
    client ??
    createClient(cloudConfig.url, cloudConfig.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        // the emailed link may be opened in another browser than the one that asked for it
        flowType: 'implicit',
        storageKey: 'spindle-auth',
      },
    })

  let names = new Map<string, string>()
  const toUser = async (s: Session | null): Promise<CloudUser | null> => {
    if (!s?.user) return null
    const id = s.user.id
    if (!names.has(id)) {
      const { data } = await sb.from('profiles').select('display_name').eq('id', id).maybeSingle()
      names.set(id, (data as { display_name?: string } | null)?.display_name || '')
    }
    return { id, email: s.user.email ?? '', name: names.get(id) || (s.user.email ?? '').split('@')[0] }
  }
  const uid = async () => {
    const { data } = await sb.auth.getSession()
    const id = data.session?.user.id
    if (!id) throw new Error('Sign in first')
    return id
  }

  return {
    async currentUser() {
      const { data } = await sb.auth.getSession()
      return toUser(data.session)
    },
    onUserChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_event, session) => {
        // run outside the auth callback, as supabase-js asks
        setTimeout(() => void toUser(session).then(cb), 0)
      })
      return () => data.subscription.unsubscribe()
    },
    async sendSignInLink(email, returnTo) {
      const { error } = await sb.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: returnTo, shouldCreateUser: true },
      })
      if (error) throw error
    },
    async verifyCode(email, code) {
      const { error } = await sb.auth.verifyOtp({ email, token: code, type: 'email' })
      if (error) throw error
    },
    async signInWithPassword(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password })
      if (error) throw error
    },
    async setPassword(password) {
      const { error } = await sb.auth.updateUser({ password })
      if (error) throw error
    },
    async signOut() {
      names = new Map()
      const { error } = await sb.auth.signOut()
      if (error) throw error
    },
    async setName(name) {
      const id = await uid()
      check(await sb.from('profiles').update({ display_name: name.slice(0, 40) }).eq('id', id))
      names.set(id, name.slice(0, 40))
    },

    async upload(path, blob) {
      const { error } = await sb.storage
        .from(BUCKET)
        .upload(path, blob, { upsert: true, contentType: blob.type || 'application/octet-stream' })
      if (error) throw error
    },
    async download(path) {
      const { data, error } = await sb.storage.from(BUCKET).download(path)
      if (error || !data) throw error ?? new Error('That song isn’t online any more')
      return data
    },
    async removeFiles(paths) {
      if (!paths.length) return
      const { error } = await sb.storage.from(BUCKET).remove(paths)
      if (error) throw error
    },

    async saveRecord(rec) {
      check(
        await sb.from('records').upsert({
          id: rec.id,
          owner: rec.owner,
          title: rec.title,
          artist: rec.artist,
          color: rec.color,
          accent: rec.accent,
          finish: rec.finish,
          cover_path: rec.coverPath,
          sides: rec.sides,
          pressed_at: rec.pressedAt,
          updated_at: new Date().toISOString(),
        }),
      )
    },
    async deleteRecord(id) {
      check(await sb.from('records').delete().eq('id', id))
    },
    async myRecords() {
      const id = await uid()
      const rows = check(await sb.from('records').select(RECORD_COLS).eq('owner', id)) as unknown as RecordRow[]
      return rows.map(toRecord)
    },

    async playlists() {
      const rows = check(
        await sb
          .from('playlists')
          .select(
            `id, name, owner, created_at,
             playlist_members(user_id, role, profiles(display_name)),
             playlist_records(added_by, added_at, records(${RECORD_COLS}))`,
          )
          .order('created_at', { ascending: false }),
      ) as unknown as {
        id: string
        name: string
        owner: string
        playlist_members: { user_id: string; role: 'owner' | 'member'; profiles: { display_name: string } | null }[]
        playlist_records: { added_by: string; added_at: string; records: RecordRow | null }[]
      }[]
      return rows.map(
        (p): CloudPlaylist => ({
          id: p.id,
          name: p.name,
          owner: p.owner,
          members: p.playlist_members.map((m) => ({ id: m.user_id, name: m.profiles?.display_name || 'A friend', role: m.role })),
          records: p.playlist_records
            .filter((x) => x.records)
            .sort((a, b) => a.added_at.localeCompare(b.added_at))
            .map((x) => ({ ...toRecord(x.records as RecordRow), addedBy: x.added_by })),
        }),
      )
    },
    async createPlaylist(name) {
      const owner = await uid()
      const row = check(await sb.from('playlists').insert({ name, owner }).select('id').single()) as { id: string }
      return row.id
    },
    async addToPlaylist(playlistId, recordId) {
      const added_by = await uid()
      check(await sb.from('playlist_records').upsert({ playlist_id: playlistId, record_id: recordId, added_by }))
    },
    async removeFromPlaylist(playlistId, recordId) {
      check(await sb.from('playlist_records').delete().eq('playlist_id', playlistId).eq('record_id', recordId))
    },
    async leavePlaylist(playlistId) {
      const id = await uid()
      check(await sb.from('playlist_members').delete().eq('playlist_id', playlistId).eq('user_id', id))
    },
    async deletePlaylist(playlistId) {
      check(await sb.from('playlists').delete().eq('id', playlistId))
    },
    async makeInvite(playlistId) {
      const created_by = await uid()
      const row = check(
        await sb.from('playlist_invites').insert({ playlist_id: playlistId, created_by }).select('token').single(),
      ) as { token: string }
      return row.token
    },
    async previewInvite(token) {
      const rows = check(await sb.rpc('invite_preview', { invite: token })) as {
        playlist_id: string
        playlist_name: string
        owner_name: string
        record_count: number
      }[]
      const r = rows?.[0]
      return r ? { playlistId: r.playlist_id, name: r.playlist_name, ownerName: r.owner_name, records: Number(r.record_count) } : null
    },
    async joinPlaylist(token) {
      return check(await sb.rpc('join_playlist', { invite: token })) as string
    },

    async amAdmin() {
      const { data, error } = await sb.rpc('is_admin')
      if (error) return false
      return data === true
    },
    async invitedPeople() {
      const rows = check(await sb.rpc('list_invites')) as { email: string; joined: boolean }[]
      return (rows ?? []).map((r) => ({ email: r.email, joined: !!r.joined }))
    },
    async invitePerson(email) {
      check(await sb.rpc('invite_person', { person: email }))
    },
    async uninvitePerson(email) {
      check(await sb.rpc('uninvite_person', { person: email }))
    },
    async requestAccess(email, name, note) {
      check(await sb.rpc('request_access', { person: email, who: name, why: note }))
    },
    async accessRequests() {
      const rows = check(await sb.rpc('list_requests')) as { email: string; name: string; note: string; created_at: string }[]
      return (rows ?? []).map((r) => ({ email: r.email, name: r.name ?? '', note: r.note ?? '', at: r.created_at }))
    },
    async approveRequest(email) {
      check(await sb.rpc('approve_request', { person: email }))
    },
    async declineRequest(email) {
      check(await sb.rpc('decline_request', { person: email }))
    },
  }
}
