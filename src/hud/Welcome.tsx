import { useEffect, useState } from 'react'
import { useCloud } from '../cloud/cloudStore'
import { VinylSvg } from '../components/VinylSvg'
import { ChoosePassword, SignIn } from './CloudSheet'
import { useWelcome } from './welcomeStore'

/** the first page: a record sleeve with Sign in and Continue as guest; its back holds the sign-in form */
export function Welcome() {
  const open = useWelcome((s) => s.open)
  const side = useWelcome((s) => s.side)
  const status = useCloud((s) => s.status)
  const invite = useCloud((s) => s.invite)
  const choosePassword = useCloud((s) => s.choosePassword)
  const user = useCloud((s) => s.user)
  const busy = useCloud((s) => s.busy)
  const error = useCloud((s) => s.error)
  const [leaving, setLeaving] = useState(false)

  // signed in (or still signed in from last time): straight into the room
  useEffect(() => {
    if (open && status === 'signed-in' && !choosePassword) useWelcome.getState().enter(false)
  }, [open, status, choosePassword])
  // a shared playlist link opens the account sheet instead
  useEffect(() => {
    if (open && invite) useWelcome.getState().enter(false)
  }, [open, invite])

  if (!open || invite || status === 'starting') return null
  if (status === 'signed-in' && !choosePassword) return null
  const online = status !== 'off'
  const guest = () => {
    setLeaving(true)
    setTimeout(() => {
      setLeaving(false)
      useWelcome.getState().enter(true)
    }, 450)
  }

  return (
    <div className={`welcome ${leaving ? 'leaving' : ''}`} role="dialog" aria-modal="true" aria-label="Welcome to Spindle">
      {side === 'cover' ? (
        <div className="sleeve-stage" key="cover">
          <div className="sleeve-disc" aria-hidden>
            <VinylSvg color="#121212" accent="#f2a516" finish="solid" labelText="Spindle" size={300} spinning />
          </div>
          <section className="sleeve cover" data-testid="welcome-cover">
            <span className="sleeve-cat">SPN · 001</span>
            <small className="sleeve-kicker">The record room</small>
            <h1 className="sleeve-title">Spindle</h1>
            <p className="sleeve-tag">Press your songs into vinyl, put them on, and drop the needle.</p>
            <div className="sleeve-actions">
              {online && (
                <button className="btn primary big" onClick={() => useWelcome.getState().flip('back')}>
                  Sign in
                </button>
              )}
              <button className={`btn big ${online ? '' : 'primary'}`} onClick={guest}>
                Continue as guest
              </button>
            </div>
            <p className="sleeve-fine">
              {online ? 'Sign-in is invite only. ' : ''}As a guest, your music stays in this browser.
            </p>
          </section>
        </div>
      ) : (
        <div className="sleeve-stage back" key="back">
          <section className="sleeve back" data-testid="welcome-back">
            <header className="sleeve-head">
              <h2>{choosePassword ? 'Welcome in' : 'Sign in'}</h2>
              {!choosePassword && (
                <button
                  className="btn small ghost"
                  onClick={() => {
                    useCloud.getState().startOver()
                    useWelcome.getState().flip('cover')
                  }}
                >
                  Back to cover
                </button>
              )}
            </header>
            <div className="sleeve-body">
              {choosePassword && user ? <ChoosePassword email={user.email} /> : <SignIn onCover />}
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
              {!choosePassword && (
                <button className="btn ghost small" onClick={guest}>
                  Continue as guest instead
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
