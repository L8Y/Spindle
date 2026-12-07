import { useEffect, useState } from 'react'
import { approvedMessage, inviteMessage, useCloud } from '../cloud/cloudStore'
import { useLibrary } from '../library/libraryStore'
import { useWelcome } from './welcomeStore'
import { tourPointsAtAccount } from './Tour'
import { useSpindle } from '../store'
import { demoAdmin, demoBuild } from '../cloud/config'
import { sidesSummary } from '../lib/sides'
import type { CloudPlaylist } from '../cloud/api'

/** the little button in the corner: guest, or who's signed in */
export function AccountButton() {
  const status = useCloud((s) => s.status)
  const user = useCloud((s) => s.user)
  const invite = useCloud((s) => s.joinToken)
  const asking = useCloud((s) => (s.admin ? s.requests.length : 0))
  const glow = useWelcome((s) => tourPointsAtAccount(s.tour))
  const label = status === 'signed-in' ? user?.name || 'You' : 'Guest'
  return (
    <button
      className={`account-btn ${status === 'signed-in' ? 'in' : ''} ${glow ? 'tour-glow' : ''}`}
      onClick={() => useCloud.getState().setOpen(true)}
      aria-label={
        status === 'signed-in' ? `Account and playlists, signed in as ${label}` : 'Guest mode: sign in or share'
      }
    >
      <span className="account-face" aria-hidden>
        {status === 'signed-in' ? (label[0] || '♪').toUpperCase() : '♪'}
      </span>
      <span className="account-label">{label}</span>
      {(invite || asking > 0) && <i className="account-dot" aria-hidden />}
    </button>
  )
}

export function CloudSheet() {
  const open = useCloud((s) => s.open)
  const status = useCloud((s) => s.status)
  const busy = useCloud((s) => s.busy)
  const error = useCloud((s) => s.error)
  const choosePassword = useCloud((s) => s.choosePassword)
  const user = useCloud((s) => s.user)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && useCloud.getState().setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  if (!open) return null
  return (
    <div className="sheet-backdrop" onClick={() => useCloud.getState().setOpen(false)}>
      <aside className="panel cloud-sheet" aria-label="Account and playlists" onClick={(e) => e.stopPropagation()}>
        <header className="panel-head">
          <h2>{status === 'signed-in' ? (choosePassword ? 'Welcome in' : 'Your playlists') : 'Sign in'}</h2>
          <button className="btn small ghost" onClick={() => useCloud.getState().setOpen(false)}>
            Close
          </button>
        </header>
        <div className="panel-body">
          <JoinCard />
          {status === 'off' && <OffNote />}
          {status === 'starting' && <p className="note">Checking your account…</p>}
          {status === 'guest' && <SignIn />}
          {status === 'signed-in' && choosePassword && user && <ChoosePassword email={user.email} />}
          {status === 'signed-in' && !choosePassword && <SignedIn />}
          {busy && (
            <p className="cloud-busy" role="status">
              <span className="spin-dot" aria-hidden /> {busy}
            </p>
          )}
          {error && (
            <p className="cloud-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </aside>
    </div>
  )
}

function OffNote() {
  return (
    <div className="stack">
      <p className="note">
        You’re using Spindle as a guest. Your records live in this browser only, and nothing is sent anywhere.
      </p>
      <p className="note">
        Online accounts aren’t switched on for this site yet. With them, your songs follow you to any device and friends
        can join your playlists from a link.
      </p>
      <PlayOwnMusic />
    </div>
  )
}

export function SignIn({ onCover = false }: { onCover?: boolean }) {
  const sent = useCloud((s) => s.linkSentTo)
  const busy = useCloud((s) => s.busy)
  const notInvited = useCloud((s) => s.notInvited)
  const requested = useCloud((s) => s.requestSentFor)
  const [mode, setMode] = useState<'password' | 'code'>('password')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  if (notInvited !== null) return <AskToJoin email={notInvited} />
  if (requested)
    return (
      <div className="stack" data-testid="request-sent">
        <div className="join-card">
          <small>Request sent</small>
          <b>You’re on the waiting list</b>
          <p className="note">
            Whoever runs Spindle will see your request. Once they say yes, come back and sign in with <b>{requested}</b>.
          </p>
        </div>
        <p className="note">Meanwhile, Spindle is all yours as a guest.</p>
        <PlayOwnMusic />
        <button className="btn ghost small" onClick={() => useCloud.getState().startOver()}>
          Back to sign in
        </button>
      </div>
    )

  // step 2 of the code sign-in: type what we emailed
  if (sent)
    return (
      <div className="stack" data-testid="code-step">
        <h3 className="sheet-h">Type your code</h3>
        <p className="note">
          We emailed a sign-in code to <b>{sent}</b>. Type it here.
        </p>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            void useCloud.getState().verifyCode(code)
          }}
        >
          <input
            className="code-input"
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-label="Code from the email"
            placeholder="Code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button className="btn primary" disabled={!code.trim() || !!busy}>
            Sign in
          </button>
        </form>
        <button
          className="btn ghost small"
          onClick={() => {
            setCode('')
            useCloud.setState({ linkSentTo: null, error: null })
          }}
        >
          Back
        </button>
      </div>
    )

  // step 1 of the code sign-in: for the first time, or a forgotten password
  if (mode === 'code')
    return (
      <div className="stack" data-testid="get-code">
        <h3 className="sheet-h">Get a sign-in code</h3>
        <p className="note">
          For your first sign-in, or if you forgot your password. We’ll email you a code, and you choose a password right
          after.
        </p>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            void useCloud.getState().sendLink(email)
          }}
        >
          <label className="field">
            <span>Your email</span>
            <input
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <button className="btn primary" disabled={!email.trim() || !!busy}>
            Email me a code
          </button>
        </form>
        <button
          className="btn ghost small"
          onClick={() => {
            setMode('password')
            useCloud.setState({ error: null })
          }}
        >
          Back to sign in
        </button>
        <DemoHint />
      </div>
    )

  // the everyday way in: email and password
  return (
    <div className="stack" data-testid="sign-in">
      <p className="note">
        Spindle sign-in is <b>invite only</b>. Signed in, your songs stay online and you can share playlists by link.
      </p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          void useCloud.getState().signInWithPassword(email, password)
        }}
      >
        <label className="field">
          <span>Email</span>
          <input
            type="email"
            autoComplete="username"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Password</span>
          <input
            type="password"
            autoComplete="current-password"
            placeholder="Your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button className="btn primary" disabled={!email.trim() || !password || !!busy}>
          Sign in
        </button>
      </form>
      <button
        className="btn ghost small"
        onClick={() => {
          setMode('code')
          setPassword('')
          useCloud.setState({ error: null })
        }}
      >
        First time, or forgot your password?
      </button>
      <div className="or-line" aria-hidden>
        <span>not invited yet?</span>
      </div>
      <button className="btn" onClick={() => useCloud.getState().startAskToJoin()}>
        Ask to join
      </button>
      {!onCover && <PlayOwnMusic />}
      <DemoHint />
    </div>
  )
}

function DemoHint() {
  if (!demoBuild) return null
  return (
    <p className="fine demo-hint" data-testid="demo-hint">
      Demo: <b>{demoAdmin}</b> is the admin, and every code is <b>123456</b>. Any other email isn’t invited.
    </p>
  )
}

/** right after a code sign-in: choose a password so next time is just email and password */
export function ChoosePassword({ email }: { email: string }) {
  const busy = useCloud((s) => s.busy)
  const [password, setPassword] = useState('')
  return (
    <div className="stack" data-testid="choose-password">
      <div className="join-card">
        <small>You’re signed in</small>
        <b>Choose a password</b>
        <p className="note">
          Next time, sign in with <b>{email}</b> and this password. No code needed.
        </p>
      </div>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          void useCloud.getState().setPassword(password)
        }}
      >
        <input type="email" autoComplete="username" value={email} readOnly hidden />
        <label className="field">
          <span>New password</span>
          <input
            type="password"
            autoComplete="new-password"
            placeholder="8 or more characters"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button className="btn primary" disabled={password.length < 8 || !!busy}>
          Save password
        </button>
      </form>
      <button className="btn ghost small" onClick={() => useCloud.getState().skipPassword()}>
        Skip for now
      </button>
    </div>
  )
}

function PlayOwnMusic() {
  return (
    <button
      className="btn"
      onClick={() => {
        useCloud.getState().setOpen(false)
        useWelcome.getState().enter(false)
        useLibrary.getState().setOpen(true)
      }}
    >
      Play my own music
    </button>
  )
}

/** turned away at sign-in: ask whoever runs Spindle for a place */
function AskToJoin({ email }: { email: string }) {
  const busy = useCloud((s) => s.busy)
  const [typed, setTyped] = useState('')
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  return (
    <form
      className="stack"
      data-testid="ask-to-join"
      onSubmit={(e) => {
        e.preventDefault()
        void useCloud.getState().askToJoin(name, note, typed)
      }}
    >
      <div className="join-card">
        <small>Invite only</small>
        <b>{email ? 'You’re not on the list yet' : 'Ask to join Spindle'}</b>
        <p className="note">
          {email ? (
            <>
              <b>{email}</b> can’t sign in yet.{' '}
            </>
          ) : null}
          Ask to join, and whoever runs Spindle can let you in.
        </p>
      </div>
      {!email && (
        <label className="field">
          <span>Your email</span>
          <input
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
      )}
      <label className="field">
        <span>Your name</span>
        <input
          autoComplete="name"
          maxLength={60}
          placeholder="So they know who’s asking"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className="field">
        <span>A note (optional)</span>
        <textarea
          rows={2}
          maxLength={280}
          placeholder="How do they know you?"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <button className="btn primary" disabled={!name.trim() || (!email && !typed.trim()) || !!busy}>
        Ask to join
      </button>
      <button type="button" className="btn ghost small" onClick={() => useCloud.getState().startOver()}>
        {email ? 'Use another email' : 'Back to sign in'}
      </button>
      <p className="fine">Only your email, name and note are sent, and only the person who runs Spindle sees them.</p>
      <PlayOwnMusic />
    </form>
  )
}

function JoinCard() {
  const token = useCloud((s) => s.joinToken)
  const invite = useCloud((s) => s.invite)
  const status = useCloud((s) => s.status)
  const busy = useCloud((s) => s.busy)
  if (!token) return null
  if (status === 'off')
    return (
      <div className="join-card">
        <b>Someone shared a playlist with you</b>
        <p className="note">This site can’t open shared playlists yet, because online accounts aren’t switched on.</p>
      </div>
    )
  if (invite === 'invalid')
    return (
      <div className="join-card">
        <b>That share link doesn’t work</b>
        <p className="note">It has expired or was switched off. Ask your friend for a new one.</p>
        <button className="btn ghost small" onClick={() => useCloud.getState().dismissInvite()}>
          Never mind
        </button>
      </div>
    )
  if (!invite) return <p className="note">Opening the shared playlist…</p>
  return (
    <div className="join-card" data-testid="join-card">
      <small>Shared with you</small>
      <b>“{invite.name}”</b>
      <p className="note">
        From {invite.ownerName || 'a friend'} · {invite.records} {invite.records === 1 ? 'record' : 'records'}
      </p>
      {status === 'signed-in' ? (
        <div className="actions">
          <button className="btn primary" disabled={!!busy} onClick={() => void useCloud.getState().join()}>
            Join the playlist
          </button>
          <button className="btn ghost" onClick={() => useCloud.getState().dismissInvite()}>
            Not now
          </button>
        </div>
      ) : (
        <p className="fine">
          Sign in below to join it, with the email you were invited with. You’ll come straight back here.
        </p>
      )}
    </div>
  )
}

function SignedIn() {
  const user = useCloud((s) => s.user)
  const lists = useCloud((s) => s.playlists)
  const busy = useCloud((s) => s.busy)
  const records = useSpindle((s) => s.records)
  const [name, setName] = useState('')
  const [editing, setEditing] = useState(false)
  const [newName, setNewName] = useState('')
  const online = records.filter((r) => r.cloud?.mine).length
  const waiting = records.filter((r) => !r.demo && !r.starter && !r.cloud).length
  if (!user) return null
  return (
    <div className="stack">
      <div className="me-row">
        <span className="account-face big" aria-hidden>
          {(user.name || user.email)[0]?.toUpperCase()}
        </span>
        {editing ? (
          <form
            className="inline-form"
            onSubmit={(e) => {
              e.preventDefault()
              void useCloud.getState().setName(name)
              setEditing(false)
            }}
          >
            <input aria-label="Your name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
            <button className="btn small primary">Save</button>
          </form>
        ) : (
          <div className="me-text">
            <b>{user.name || 'You'}</b>
            <small>{user.email}</small>
          </div>
        )}
        {!editing && (
          <button
            className="btn small ghost"
            onClick={() => {
              setName(user.name)
              setEditing(true)
            }}
          >
            Rename
          </button>
        )}
      </div>
      <p className="note">
        {online
          ? `${online} of your ${online === 1 ? 'records is' : 'records are'} kept online.`
          : 'Records you press now go online by themselves.'}
        {waiting ? ` ${waiting} pressed in this browser ${waiting === 1 ? 'isn’t' : 'aren’t'} yet.` : ''}
      </p>
      {waiting > 0 && (
        <button className="btn small" disabled={!!busy} onClick={() => void useCloud.getState().syncAll()}>
          Put {waiting === 1 ? 'it' : 'them'} online
        </button>
      )}

      <h4 className="sheet-h">Playlists</h4>
      {!lists.length && (
        <p className="note">Start a playlist, add your records, then send the link to friends on WhatsApp.</p>
      )}
      {lists.map((pl) => (
        <PlaylistCard key={pl.id} pl={pl} />
      ))}
      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault()
          void useCloud.getState().createPlaylist(newName)
          setNewName('')
        }}
      >
        <input
          aria-label="New playlist name"
          placeholder="New playlist name"
          maxLength={80}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <button className="btn primary" disabled={!newName.trim() || !!busy}>
          Start it
        </button>
      </form>

      <PasswordForm email={user.email} />

      <InviteList />

      <div className="actions end">
        <button className="btn small ghost" onClick={() => void useCloud.getState().refresh()}>
          Refresh
        </button>
        <button className="btn small ghost" onClick={() => void useCloud.getState().signOut()}>
          Sign out
        </button>
      </div>
    </div>
  )
}

/** set or change your own password, so later sign-ins need no email */
function PasswordForm({ email }: { email: string }) {
  const busy = useCloud((s) => s.busy)
  const [password, setPassword] = useState('')
  return (
    <div className="stack" data-testid="password-form">
      <h4 className="sheet-h">Password</h4>
      <p className="note">Set a password and you can sign in with your email and password, with no email link.</p>
      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault()
          void useCloud
            .getState()
            .setPassword(password)
            .then((ok) => ok && setPassword(''))
        }}
      >
        {/* lets the browser's password manager save it with the right email */}
        <input type="email" autoComplete="username" value={email} readOnly hidden />
        <input
          type="password"
          autoComplete="new-password"
          aria-label="New password"
          placeholder="New password, 8 or more characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button className="btn primary" disabled={password.length < 8 || !!busy}>
          Save
        </button>
      </form>
    </div>
  )
}

/** admins only: people asking to join */
function Requests() {
  const requests = useCloud((s) => s.requests)
  const busy = useCloud((s) => s.busy)
  const [letIn, setLetIn] = useState<string | null>(null)
  return (
    <div className="requests" data-testid="requests">
      <h4 className="sheet-h">
        Asking to join {requests.length > 0 && <span className="count-pill">{requests.length}</span>}
      </h4>
      {letIn && (
        <div className="join-card">
          <small>Let in</small>
          <b>{letIn} can sign in now</b>
          <p className="note">Spindle doesn’t message them, so let them know.</p>
          <div className="share-row">
            <a
              className="btn small"
              href={`mailto:${letIn}?subject=${encodeURIComponent('You can sign in to Spindle')}&body=${encodeURIComponent(approvedMessage(letIn))}`}
            >
              Email them
            </a>
            <button className="btn small ghost" onClick={() => setLetIn(null)}>
              Done
            </button>
          </div>
        </div>
      )}
      {requests.length === 0 ? (
        <p className="note">
          Nobody’s waiting. When someone who isn’t on the list tries to sign in, they can ask, and they show up here.
        </p>
      ) : (
        <ul className="request-rows">
          {requests.map((r) => (
            <li key={r.email}>
              <div className="request-who">
                <b>{r.name || r.email}</b>
                {r.name && <small>{r.email}</small>}
                {r.note && <q>{r.note}</q>}
              </div>
              <div className="request-acts">
                <button
                  className="btn small primary"
                  disabled={!!busy}
                  onClick={async () => {
                    if (await useCloud.getState().approveRequest(r.email)) setLetIn(r.email)
                  }}
                >
                  Let in
                </button>
                <button
                  className="btn small ghost"
                  disabled={!!busy}
                  onClick={() => {
                    if (window.confirm(`Turn down ${r.email}? They won’t be told, and asking again won’t bring it back.`))
                      void useCloud.getState().declineRequest(r.email)
                  }}
                >
                  Turn down
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** admins only: who may sign in */
function InviteList() {
  const admin = useCloud((s) => s.admin)
  const people = useCloud((s) => s.people)
  const busy = useCloud((s) => s.busy)
  const me = useCloud((s) => s.user?.email?.toLowerCase())
  const [email, setEmail] = useState('')
  const [last, setLast] = useState<string | null>(null)
  if (!admin) return null
  const waiting = people.filter((p) => !p.joined).length
  return (
    <section className="invite-list" data-testid="invite-list">
      <Requests />
      <h4 className="sheet-h">Who can sign in</h4>
      <p className="note">
        Sign-in is invite only. Add someone’s email, then send them the invite.
        {people.length ? ` ${people.length} invited, ${waiting} not signed in yet.` : ''}
      </p>
      <form
        className="inline-form"
        onSubmit={async (e) => {
          e.preventDefault()
          const clean = email.trim().toLowerCase()
          if (await useCloud.getState().invitePerson(clean)) {
            setLast(clean)
            setEmail('')
          }
        }}
      >
        <input
          type="email"
          aria-label="Email to invite"
          placeholder="friend@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button className="btn primary" disabled={!email.trim() || !!busy}>
          Invite
        </button>
      </form>
      {last && (
        <div className="share-row">
          <a
            className="btn small whatsapp"
            href={`https://wa.me/?text=${encodeURIComponent(inviteMessage(last))}`}
            target="_blank"
            rel="noreferrer"
          >
            Tell {last.split('@')[0]} on WhatsApp
          </a>
          <button className="btn small ghost" onClick={() => setLast(null)}>
            Done
          </button>
        </div>
      )}
      {people.length > 0 && (
        <ul className="invite-rows">
          {people.map((p) => (
            <li key={p.email}>
              <span className="invite-email">{p.email}</span>
              <small className={p.joined ? 'joined' : ''}>
                {p.email === me ? 'You' : p.joined ? 'Signed up' : 'Not yet'}
              </small>
              {p.email !== me && (
                <button
                  className="btn small ghost"
                  aria-label={`Take ${p.email} off the list`}
                  disabled={!!busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        p.joined
                          ? `Take ${p.email} off the list? Their account stays; this only matters if it’s ever deleted.`
                          : `Take ${p.email} off the list? They won’t be able to sign up.`,
                      )
                    )
                      void useCloud.getState().uninvitePerson(p.email)
                  }}
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function PlaylistCard({ pl }: { pl: CloudPlaylist }) {
  const me = useCloud((s) => s.user)
  const busy = useCloud((s) => s.busy)
  const records = useSpindle((s) => s.records)
  const [link, setLink] = useState<string | null>(null)
  const [pick, setPick] = useState('')
  const owner = pl.owner === me?.id
  const onIt = new Set(pl.records.map((r) => r.id))
  const mine = records.filter((r) => !r.demo && !r.starter && (!r.cloud || r.cloud.mine) && !onIt.has(r.id))
  const text = (url: string) => `Join my Spindle playlist “${pl.name}” and hear my records: ${url}`

  async function getLink() {
    if (link) return link
    const url = await useCloud.getState().shareLink(pl.id)
    if (url) setLink(url)
    return url
  }

  return (
    <section className="playlist-card" aria-label={`Playlist ${pl.name}`}>
      <header>
        <b>{pl.name}</b>
        <small>
          {pl.members.length === 1 ? 'Just you' : pl.members.map((m) => (m.id === me?.id ? 'you' : m.name)).join(', ')}
        </small>
      </header>
      {pl.records.length ? (
        <ol className="pl-records">
          {pl.records.map((r) => {
            const local = records.find((x) => x.id === r.id)
            return (
              <li key={r.id}>
                <span className="pl-title">
                  {r.title}
                  <small>
                    {r.owner === me?.id ? 'yours' : `from ${r.ownerName || 'a friend'}`}
                    {local ? ` · ${sidesSummary(local)}` : ''}
                  </small>
                </span>
                {(r.addedBy === me?.id || owner) && (
                  <button
                    className="icon-x"
                    aria-label={`Take ${r.title} off`}
                    title="Take it off"
                    onClick={() => void useCloud.getState().removeFromPlaylist(pl.id, r.id)}
                  >
                    ×
                  </button>
                )}
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="fine">No records on it yet.</p>
      )}
      {mine.length > 0 && (
        <div className="inline-form">
          <select aria-label="Record to add" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Add one of your records…</option>
            {mine.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
          <button
            className="btn small"
            disabled={!pick || !!busy}
            onClick={() => {
              void useCloud.getState().addToPlaylist(pl.id, pick)
              setPick('')
            }}
          >
            Add
          </button>
        </div>
      )}
      <div className="share-row">
        <button
          className="btn small whatsapp"
          disabled={!!busy}
          onClick={async () => {
            // open the window first so phones don't block it, then point it at WhatsApp
            const w = window.open('', '_blank')
            const url = await getLink()
            if (!url) return w?.close()
            const wa = `https://wa.me/?text=${encodeURIComponent(text(url))}`
            if (w) w.location.href = wa
            else window.location.href = wa
          }}
        >
          Share on WhatsApp
        </button>
        <button
          className="btn small ghost"
          disabled={!!busy}
          onClick={async () => {
            const url = await getLink()
            if (!url) return
            try {
              if (navigator.share) await navigator.share({ title: pl.name, text: text(url), url })
              else {
                await navigator.clipboard.writeText(url)
                useSpindle.getState().toast('Link copied. Paste it to a friend.')
              }
            } catch {
              /* they closed the share sheet */
            }
          }}
        >
          {typeof navigator !== 'undefined' && 'share' in navigator ? 'Share…' : 'Copy link'}
        </button>
      </div>
      {link && (
        <p className="share-link">
          <input readOnly aria-label="Share link" value={link} onFocus={(e) => e.target.select()} />
        </p>
      )}
      <div className="actions end">
        {owner ? (
          <button
            className="btn small danger"
            onClick={() => {
              if (window.confirm(`Delete “${pl.name}” for everyone on it? Their own records stay theirs.`))
                void useCloud.getState().deletePlaylist(pl.id)
            }}
          >
            Delete playlist
          </button>
        ) : (
          <button className="btn small ghost" onClick={() => void useCloud.getState().leavePlaylist(pl.id)}>
            Leave
          </button>
        )}
      </div>
    </section>
  )
}
