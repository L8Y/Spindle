// Online mode: who's signed in, their playlists, and keeping the wall in step
// with what's kept online. Guest mode never touches any of this beyond `status: 'off' | 'guest'`.
import { create } from 'zustand'
import { useSpindle } from '../store'
import { CLOUD_PREFIX, getBlob, setCloudFetch } from '../lib/db'
import { SIDES, allTracks } from '../lib/sides'
import type { SideId, VinylFinish, VinylRecord } from '../types'
import { cloudConfigured } from './config'
import { NOT_INVITED, plainError, type AccessRequest, type CloudApi, type CloudPlaylist, type CloudRecord, type CloudUser, type InvitePreview, type PersonInvite } from './api'

export type CloudStatus = 'starting' | 'off' | 'guest' | 'signed-in'

interface CloudState {
  status: CloudStatus
  user: CloudUser | null
  playlists: CloudPlaylist[]
  /** the sheet with your account and playlists */
  open: boolean
  /** a share link this page was opened with */
  joinToken: string | null
  invite: InvitePreview | 'invalid' | null
  /** where the last sign-in email went */
  linkSentTo: string | null
  busy: string | null
  error: string | null
  /** keeps the invite list */
  admin: boolean
  /** the invite list, for admins */
  people: PersonInvite[]
  /** people who asked to join, for admins */
  requests: AccessRequest[]
  /** the email that just tried to sign in without being on the list ('' when asking without trying first) */
  notInvited: string | null
  /** just signed in with an emailed code: offer to choose a password */
  choosePassword: boolean
  /** the email we've sent a request to join for */
  requestSentFor: string | null

  setOpen: (open: boolean) => void
  sendLink: (email: string) => Promise<void>
  verifyCode: (code: string) => Promise<void>
  signInWithPassword: (email: string, password: string) => Promise<void>
  setPassword: (password: string) => Promise<boolean>
  signOut: () => Promise<void>
  setName: (name: string) => Promise<void>
  refresh: () => Promise<void>
  /** put every record pressed in this browser online */
  syncAll: () => Promise<void>
  createPlaylist: (name: string) => Promise<void>
  addToPlaylist: (playlistId: string, recordId: string) => Promise<void>
  removeFromPlaylist: (playlistId: string, recordId: string) => Promise<void>
  leavePlaylist: (playlistId: string) => Promise<void>
  deletePlaylist: (playlistId: string) => Promise<void>
  shareLink: (playlistId: string) => Promise<string | null>
  join: () => Promise<void>
  dismissInvite: () => void
  loadPeople: () => Promise<void>
  invitePerson: (email: string) => Promise<boolean>
  uninvitePerson: (email: string) => Promise<void>
  /** after being turned away: ask the admin to let this email in */
  askToJoin: (name: string, note: string, email?: string) => Promise<void>
  /** open the ask-to-join form without trying to sign in first */
  startAskToJoin: () => void
  skipPassword: () => void
  approveRequest: (email: string) => Promise<boolean>
  declineRequest: (email: string) => Promise<void>
  /** back to the plain sign-in form */
  startOver: () => void
}

let api: CloudApi | null = null
const HIDDEN_KEY = 'spindle-hidden-shared'
const JOIN_KEY = 'spindle-join'

const hidden = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(HIDDEN_KEY) || '[]')
  } catch {
    return []
  }
}
const hide = (id: string) => {
  try {
    localStorage.setItem(HIDDEN_KEY, JSON.stringify([...new Set([...hidden(), id])]))
  } catch {
    /* private mode: it just comes back next time */
  }
}

/** what a record looked like when it was last saved online */
const sigOf = (r: VinylRecord) =>
  JSON.stringify([r.title, r.artist, r.color, r.accent, r.finish, r.coverKey ?? '', SIDES.map((s) => r.sides[s].map((t) => t.title))])

const toast = (text: string) => useSpindle.getState().toast(text)

/** the address this page should come back to from the emailed link (keeps a ?join= token) */
export function returnAddress() {
  const u = new URL(window.location.href)
  u.hash = ''
  for (const k of [...u.searchParams.keys()]) if (k !== 'join') u.searchParams.delete(k)
  return u.toString()
}

export function shareAddress(token: string) {
  const u = new URL(window.location.href)
  u.hash = ''
  u.search = ''
  u.searchParams.set('join', token)
  return u.toString()
}

export const useCloud = create<CloudState>()((set, get) => {
  /** run an online call, showing what's happening and any error in plain words */
  async function run<T>(what: string, fn: (a: CloudApi) => Promise<T>): Promise<T | undefined> {
    if (!api) return undefined
    set({ busy: what, error: null })
    try {
      return await fn(api)
    } catch (e) {
      set({ error: plainError(e) })
      return undefined
    } finally {
      set({ busy: null })
    }
  }

  return {
    status: 'starting',
    user: null,
    playlists: [],
    open: false,
    joinToken: null,
    invite: null,
    linkSentTo: null,
    busy: null,
    error: null,
    admin: false,
    people: [],
    requests: [],
    notInvited: null,
    choosePassword: false,
    requestSentFor: null,

    setOpen: (open) => set({ open, error: null }),

    async sendLink(email) {
      const clean = email.trim().toLowerCase()
      if (!/^\S+@\S+\.\S+$/.test(clean)) return set({ error: 'That email address doesn’t look right.' })
      const ok = await run('Emailing you a code…', async (a) => {
        await a.sendSignInLink(clean, returnAddress())
        return true
      })
      if (ok) set({ linkSentTo: clean })
      // not on the list: offer to ask for a place instead of just saying no
      else if (get().error === NOT_INVITED) set({ error: null, notInvited: clean })
    },
    async askToJoin(name, note, typed) {
      const email = (get().notInvited || typed || '').trim().toLowerCase()
      if (!/^\S+@\S+\.\S+$/.test(email)) return set({ error: 'That email address doesn’t look right.' })
      const ok = await run('Sending your request…', async (a) => {
        await a.requestAccess(email, name.trim(), note.trim())
        return true
      })
      if (ok) set({ notInvited: null, requestSentFor: email })
    },
    startOver: () => set({ notInvited: null, requestSentFor: null, linkSentTo: null, error: null }),
    startAskToJoin: () => set({ notInvited: '', requestSentFor: null, linkSentTo: null, error: null }),
    skipPassword: () => set({ choosePassword: false }),
    async verifyCode(code) {
      const email = get().linkSentTo
      if (!email) return
      // set first: the sign-in lands before verifyCode returns, and the first page must still ask for a password
      set({ choosePassword: true })
      const ok = await run('Signing you in…', async (a) => {
        await a.verifyCode(email, code.replace(/\s+/g, ''))
        return true
      })
      if (!ok) set({ choosePassword: false })
    },
    async signInWithPassword(email, password) {
      const clean = email.trim().toLowerCase()
      if (!/^\S+@\S+\.\S+$/.test(clean)) return set({ error: 'That email address doesn’t look right.' })
      if (!password) return set({ error: 'Type your password, or use an email link.' })
      await run('Signing you in…', (a) => a.signInWithPassword(clean, password))
    },
    async setPassword(password) {
      if (password.length < 8) {
        set({ error: 'Use a longer password, at least 8 characters.' })
        return false
      }
      const ok = await run('Saving your password…', async (a) => {
        await a.setPassword(password)
        return true
      })
      if (ok) {
        set({ choosePassword: false })
        toast('Password saved. Next time, sign in with your email and password.')
      }
      return !!ok
    },
    async signOut() {
      await run('Signing out…', (a) => a.signOut())
    },
    async setName(name) {
      const n = name.trim()
      if (!n) return
      await run('Saving your name…', (a) => a.setName(n))
      const u = get().user
      if (u) set({ user: { ...u, name: n } })
    },

    async refresh() {
      const me = get().user
      if (!api || !me) return
      const got = await run('Fetching your records…', async (a) => ({ mine: await a.myRecords(), lists: await a.playlists() }))
      if (!got) return
      set({ playlists: got.lists })
      mergeIntoWall(me, got.mine, got.lists)
    },

    async syncAll() {
      const me = get().user
      if (!api || !me) return
      const todo = useSpindle.getState().records.filter((r) => needsUpload(r))
      if (!todo.length) return
      let done = 0
      for (const r of todo) {
        set({ busy: `Putting your records online… ${done + 1} of ${todo.length}`, error: null })
        try {
          await uploadRecord(api, me, r)
          done++
        } catch (e) {
          set({ error: `“${r.title}” didn’t go online: ${plainError(e)}` })
        }
      }
      set({ busy: null })
      if (done) toast(done === 1 ? 'Your record is online now.' : `${done} records are online now.`)
    },

    async createPlaylist(name) {
      const n = name.trim().slice(0, 80)
      if (!n) return
      const ok = await run('Starting the playlist…', (a) => a.createPlaylist(n))
      if (ok) await get().refresh()
    },
    async addToPlaylist(playlistId, recordId) {
      const me = get().user
      const rec = useSpindle.getState().records.find((r) => r.id === recordId)
      if (!api || !me || !rec) return
      const ok = await run(`Adding “${rec.title}”…`, async (a) => {
        if (needsUpload(rec) || !rec.cloud) await uploadRecord(a, me, rec)
        await a.addToPlaylist(playlistId, recordId)
        return true
      })
      if (ok) await get().refresh()
    },
    async removeFromPlaylist(playlistId, recordId) {
      const ok = await run('Taking it off…', async (a) => {
        await a.removeFromPlaylist(playlistId, recordId)
        return true
      })
      if (ok) await get().refresh()
    },
    async leavePlaylist(playlistId) {
      const ok = await run('Leaving…', async (a) => {
        await a.leavePlaylist(playlistId)
        return true
      })
      if (ok) await get().refresh()
    },
    async deletePlaylist(playlistId) {
      const ok = await run('Deleting the playlist…', async (a) => {
        await a.deletePlaylist(playlistId)
        return true
      })
      if (ok) await get().refresh()
    },
    async shareLink(playlistId) {
      const token = await run('Making a share link…', (a) => a.makeInvite(playlistId))
      return token ? shareAddress(token) : null
    },

    async join() {
      const token = get().joinToken
      if (!token) return
      const joined = await run('Joining…', (a) => a.joinPlaylist(token))
      if (!joined) return
      const name = typeof get().invite === 'object' && get().invite ? (get().invite as InvitePreview).name : 'the playlist'
      forgetJoin()
      set({ joinToken: null, invite: null })
      await get().refresh()
      toast(`You joined “${name}”. Its records are on your wall.`)
    },
    dismissInvite() {
      forgetJoin()
      set({ joinToken: null, invite: null })
    },

    async loadPeople() {
      if (!get().admin) return
      const got = await run('Fetching the invite list…', async (a) => ({
        people: await a.invitedPeople(),
        requests: await a.accessRequests(),
      }))
      if (got) set(got)
    },
    async invitePerson(email) {
      const clean = email.trim().toLowerCase()
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) {
        set({ error: 'That email address doesn’t look right.' })
        return false
      }
      const ok = await run('Adding them to the list…', async (a) => {
        await a.invitePerson(clean)
        return true
      })
      if (!ok) return false
      await get().loadPeople()
      toast(`${clean} can sign in now.`)
      return true
    },
    async approveRequest(email) {
      const ok = await run('Letting them in…', async (a) => {
        await a.approveRequest(email)
        return true
      })
      if (ok) useSpindle.getState().toast(`${email} can sign in now.`)
      await get().loadPeople()
      return !!ok
    },
    async declineRequest(email) {
      await run('Turning it down…', (a) => a.declineRequest(email))
      await get().loadPeople()
    },
    async uninvitePerson(email) {
      const ok = await run('Taking them off the list…', async (a) => {
        await a.uninvitePerson(email)
        return true
      })
      if (ok) await get().loadPeople()
    },
  }
})

/** the message an admin sends someone they've invited */
/** the note an admin sends someone whose request they've said yes to */
export function approvedMessage(email: string) {
  const u = new URL(window.location.href)
  u.hash = ''
  u.search = ''
  return `Good news: you can sign in to Spindle now. Open ${u.toString()} , tap Guest at the top, and sign in with ${email}.`
}

export function inviteMessage(email: string) {
  const u = new URL(window.location.href)
  u.hash = ''
  u.search = ''
  return `You’re invited to Spindle, my record room. Open ${u.toString()} , tap Guest at the top, and sign in with ${email}.`
}

function forgetJoin() {
  try {
    sessionStorage.removeItem(JOIN_KEY)
  } catch {
    /* fine */
  }
  const u = new URL(window.location.href)
  if (u.searchParams.has('join')) {
    u.searchParams.delete('join')
    window.history.replaceState(null, '', u.toString())
  }
}

const needsUpload = (r: VinylRecord) =>
  !r.demo && !r.starter && (!r.cloud || (r.cloud.mine && r.cloud.sig !== sigOf(r))) && !(r.cloud && !r.cloud.mine)

/** send a record's songs and sleeve up (once), then save its details */
async function uploadRecord(a: CloudApi, me: CloudUser, r: VinylRecord) {
  if (r.cloud && !r.cloud.mine) return
  const base = `${me.id}/${r.id}`
  const pathFor = async (key: string, file: string) => {
    if (key.startsWith(CLOUD_PREFIX)) return key.slice(CLOUD_PREFIX.length)
    const path = `${base}/${file}`
    // songs never change once pressed, so a record that's been online once skips them
    if (!r.cloud || file === 'cover') {
      const blob = await getBlob(key)
      if (!blob) throw new Error('its song file is missing from this browser')
      await a.upload(path, blob)
    }
    return path
  }
  const sides = { A: [], B: [] } as CloudRecord['sides']
  for (const s of SIDES)
    for (const t of r.sides[s]) sides[s].push({ id: t.id, title: t.title, duration: t.duration, path: await pathFor(t.audioKey, t.id) })
  const coverPath = r.coverKey ? await pathFor(r.coverKey, 'cover') : null
  await a.saveRecord({
    id: r.id,
    owner: me.id,
    title: r.title,
    artist: r.artist,
    color: r.color,
    accent: r.accent,
    finish: r.finish,
    coverPath,
    sides,
    pressedAt: new Date(r.pressedAt || Date.now()).toISOString(),
  })
  const now = useSpindle.getState().records.find((x) => x.id === r.id)
  if (now)
    useSpindle.getState().updateRecord(r.id, {
      cloud: { owner: me.id, ownerName: me.name, mine: true, pulled: now.cloud?.pulled, sig: sigOf(now) },
    })
}

/** put what's online onto the wall: your own records from other devices, and friends' shared ones */
function mergeIntoWall(me: CloudUser, mine: CloudRecord[], lists: CloudPlaylist[]) {
  const seen = new Map<string, CloudRecord>()
  for (const r of mine) seen.set(r.id, r)
  for (const pl of lists) for (const r of pl.records) if (!seen.has(r.id)) seen.set(r.id, r)
  const skip = new Set(hidden())
  const st = useSpindle.getState()
  const local = new Map(st.records.map((r) => [r.id, r]))
  for (const c of seen.values()) {
    const isMine = c.owner === me.id
    if (!isMine && skip.has(c.id)) continue
    const have = local.get(c.id)
    const cloud = { owner: c.owner, ownerName: isMine ? me.name : c.ownerName, mine: isMine }
    if (have) {
      // pressed here: just note it's online. Pulled: take the latest details.
      if (have.cloud?.pulled && !isMine)
        st.updateRecord(c.id, { ...fromCloud(c), dust: have.dust, plays: have.plays, cloud: { ...cloud, pulled: true } })
      else if (!have.cloud) st.updateRecord(c.id, { cloud: { ...cloud, pulled: false } })
      continue
    }
    const rec: VinylRecord = { ...fromCloud(c), dust: 0, plays: 0, cloud: { ...cloud, pulled: true } }
    st.addRecord(isMine ? { ...rec, cloud: { ...rec.cloud!, sig: sigOf(rec) } } : rec)
  }
  // friends' records from playlists you've left go away
  for (const r of useSpindle.getState().records)
    if (r.cloud?.pulled && !r.cloud.mine && !seen.has(r.id)) useSpindle.getState().deleteRecord(r.id)
}

function fromCloud(c: CloudRecord): Omit<VinylRecord, 'dust' | 'plays'> {
  const sides = {} as Record<SideId, VinylRecord['sides'][SideId]>
  for (const s of SIDES)
    sides[s] = (c.sides[s] ?? []).map((t) => ({ id: t.id, title: t.title, duration: t.duration, audioKey: CLOUD_PREFIX + t.path }))
  return {
    id: c.id,
    title: c.title,
    artist: c.artist,
    color: c.color,
    accent: c.accent,
    finish: c.finish as VinylFinish,
    coverKey: c.coverPath ? CLOUD_PREFIX + c.coverPath : undefined,
    sides,
    pressedAt: Date.parse(c.pressedAt) || Date.now(),
  }
}

/** a record taken off the wall: gone online too if it's yours; a friend's just stays hidden here */
export async function forgetRecord(r: VinylRecord) {
  const me = useCloud.getState().user
  if (!r.cloud || !api || !me) return
  if (!r.cloud.mine) return hide(r.id)
  try {
    await api.deleteRecord(r.id)
    const paths = [...allTracks(r).map((t) => t.audioKey), r.coverKey ?? '']
      .filter(Boolean)
      .map((k) => (k.startsWith(CLOUD_PREFIX) ? k.slice(CLOUD_PREFIX.length) : ''))
      .filter(Boolean)
    const own = `${me.id}/${r.id}/`
    await api.removeFiles([...new Set([...paths, ...allTracks(r).map((t) => own + t.id), own + 'cover'])].filter((p) => p.startsWith(own)))
  } catch (e) {
    toast(`It’s gone from this wall, but not from online: ${plainError(e)}`)
  }
}

let unsubWall: (() => void) | null = null
let timer: ReturnType<typeof setTimeout> | undefined

/** while signed in, new pressings and changes to your records go online by themselves */
function watchWall() {
  unsubWall?.()
  unsubWall = useSpindle.subscribe((s, prev) => {
    if (s.records === prev.records) return
    clearTimeout(timer)
    timer = setTimeout(() => {
      const me = useCloud.getState().user
      if (!me || !api) return
      const todo = useSpindle.getState().records.filter((r) => needsUpload(r) && (!r.cloud || r.cloud.mine))
      if (todo.length) void useCloud.getState().syncAll()
    }, 1200)
  })
}

async function onUser(u: CloudUser | null, initial = false) {
  const was = useCloud.getState().user
  if (u?.id === was?.id && u?.name === was?.name) return
  useCloud.setState({ user: u, status: u ? 'signed-in' : 'guest', linkSentTo: u ? null : useCloud.getState().linkSentTo, choosePassword: u ? useCloud.getState().choosePassword : false })
  if (u && u.id !== was?.id) {
    const admin = api ? await api.amAdmin().catch(() => false) : false
    useCloud.setState({ admin, people: [], requests: [] })
    if (admin)
      void useCloud
        .getState()
        .loadPeople()
        .then(() => {
          const n = useCloud.getState().requests.length
          if (n) toast(`${n} ${n === 1 ? 'person is' : 'people are'} asking to join Spindle.`)
        })
    watchWall()
    await useCloud.getState().refresh()
    await useCloud.getState().syncAll()
    if (!was && !initial) toast(`Signed in as ${u.name || u.email}. Your records will be kept online.`)
  }
  if (!u && was) {
    unsubWall?.()
    unsubWall = null
    useCloud.setState({ playlists: [], admin: false, people: [], requests: [] })
    // what came down from online leaves this browser with you
    for (const r of useSpindle.getState().records) if (r.cloud?.pulled) useSpindle.getState().deleteRecord(r.id)
    toast('Signed out. Records you pressed in this browser stay here.')
  }
}

/** start online mode, if this site has it; the page's ?join= link is noticed either way.
 *  Pass an api to use it, or null to run as a site with no backend. */
export async function initCloud(given?: CloudApi | null) {
  let token: string | null = null
  try {
    token = new URL(window.location.href).searchParams.get('join') || sessionStorage.getItem(JOIN_KEY)
    if (token) sessionStorage.setItem(JOIN_KEY, token)
  } catch {
    /* no storage: the link in the address bar is enough */
  }
  if (token) useCloud.setState({ joinToken: token, open: true })

  if (given !== undefined) api = given
  else if (cloudConfigured()) {
    try {
      api = (await import('./supabaseApi')).supabaseApi()
    } catch (e) {
      console.error('Spindle could not start online mode', e)
      api = null
    }
  } else api = null

  if (!api) {
    setCloudFetch(null)
    useCloud.setState({ status: 'off' })
    return
  }
  const a = api
  setCloudFetch((path) => a.download(path))
  a.onUserChange((u) => void onUser(u))
  const u = await a.currentUser().catch(() => null)
  useCloud.setState({ status: u ? 'signed-in' : 'guest' })
  if (token) {
    const p = await a.previewInvite(token).catch(() => null)
    useCloud.setState({ invite: p ?? 'invalid' })
  }
  await onUser(u, true)
}

/** for tests: forget the running api */
export function resetCloud() {
  api = null
  unsubWall?.()
  unsubWall = null
  setCloudFetch(null)
  useCloud.setState({ status: 'starting', user: null, playlists: [], open: false, joinToken: null, invite: null, linkSentTo: null, busy: null, error: null, admin: false, people: [], requests: [], notInvited: null, choosePassword: false, requestSentFor: null })
}
