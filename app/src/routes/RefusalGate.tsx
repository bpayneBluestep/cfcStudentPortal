import { useState, type FormEvent } from 'react'
import { canChangePasswordInApp, changeExpiredPassword, type SessionRefusal } from '../api'
import Brand from '../components/Brand'
import { useSession } from '../session'

/*
 * The screen for a session the platform refuses: signed in, but not usable until
 * something is put right. Ported from Cobalt's RefusalGate.
 *
 * The expected case: staff created the login and set the password, so the platform
 * makes the student choose their own on first sign-in. That form is shown here, in the
 * portal (`changeExpiredPassword`). Anything the portal cannot finish is handed to the
 * platform's own page; anything nobody can fix from here (org locked, address not
 * allowed) just says so.
 */
export default function RefusalGate({ refusal }: { refusal: SessionRefusal }) {
  const { reload, signOut } = useSession()
  // Once an in-place save proves impossible, stay on the hand-off for this refusal.
  const [handoffError, setHandoffError] = useState('')
  const inApp = canChangePasswordInApp(refusal) && !handoffError

  let body
  if (refusal.kind === 'CREDENTIAL' && inApp) {
    body = <PasswordForm refusal={refusal} onDone={reload} onCannot={setHandoffError} onLost={signOut} />
  } else if (refusal.kind === 'CREDENTIAL' && refusal.fixUrl) {
    const isPassword = refusal.reason === 'PASSWORD_CHANGE_REQUIRED'
    body = (
      <>
        <h1 className="login__title">{isPassword ? 'Set a new password' : 'Your account needs attention'}</h1>
        <p className="login__lede">
          {isPassword
            ? 'Before you carry on, choose your own password. Your profile page opens to do it.'
            : plainText(refusal.message)}
        </p>
        {handoffError && <p className="login__err" role="alert">{handoffError}</p>}
        <a className="btn login__go login__link" href={refusal.fixUrl}>Continue</a>
        <p className="login__hint">When you are done there, come back to {window.location.host}.</p>
      </>
    )
  } else {
    const title =
      refusal.reason === 'ORGANIZATION_LOCKED' ? 'The portal is locked right now'
      : refusal.kind === 'PLACE' ? 'Not available from here'
      : refusal.kind === 'UNAVAILABLE' ? 'We could not check your access'
      : 'Your account needs attention'
    body = (
      <>
        <h1 className="login__title">{title}</h1>
        <p className="login__err" role="alert">{plainText(refusal.message) || 'Your account cannot be used right now.'}</p>
        {refusal.kind === 'UNAVAILABLE' && (
          <button className="btn login__go" type="button" onClick={reload}>Try again</button>
        )}
      </>
    )
  }

  return (
    <div className="login">
      <main className="login__card">
        <Brand />
        {body}
        <p className="login__hint">
          <button className="linkbtn" type="button" onClick={signOut}>Sign out</button>
        </p>
      </main>
    </div>
  )
}

/** The platform's message may be HTML (an org lock message). Show it as plain text only. */
function plainText(html: string): string {
  return (new DOMParser().parseFromString(html || '', 'text/html').body.textContent || '').trim()
}

function PasswordForm({ refusal, onDone, onCannot, onLost }: {
  refusal: SessionRefusal
  onDone: () => void
  onCannot: (error: string) => void
  onLost: () => void
}) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    if (!password) { setError('Enter a new password.'); return }
    if (password !== confirm) { setError('The two passwords do not match.'); return }

    setBusy(true)
    const result = await changeExpiredPassword(refusal.fixUrl!, password)
    if (result.ok) {
      onDone()
      return
    }
    setBusy(false)
    if (result.reason === 'invalid') setError(result.error)
    else if (result.reason === 'sessionLost') onLost()
    else onCannot(result.error)
  }

  return (
    <>
      <h1 className="login__title">Choose your password</h1>
      <p className="login__lede">
        Your password was set by staff. Pick your own before you carry on.
      </p>

      {error && <p className="login__err" role="alert">{error}</p>}

      <form className="login__form" onSubmit={submit} noValidate>
        <label className="login__field">
          <span>New password</span>
          <input
            type="password"
            name="new-password"
            autoComplete="new-password"
            autoFocus
            value={password}
            disabled={busy}
            onChange={e => setPassword(e.target.value)}
          />
        </label>

        <label className="login__field">
          <span>Type it again</span>
          <input
            type="password"
            name="confirm-password"
            autoComplete="new-password"
            value={confirm}
            disabled={busy}
            onChange={e => setConfirm(e.target.value)}
          />
        </label>

        <p className="login__hint login__hint--left">
          Make it long or hard to guess. Weak or common passwords are refused.
        </p>

        <button className="btn login__go" type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save and continue'}
        </button>
      </form>
    </>
  )
}
