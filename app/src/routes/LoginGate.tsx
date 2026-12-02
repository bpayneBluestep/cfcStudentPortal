import { useState, type FormEvent } from 'react'
import { globalLoginUrl, login, nativeLoginSubmit, ssoLoginUrl, type SessionRefusal } from '../api'
import Brand from '../components/Brand'

/*
 * The sign-in screen. Nothing else in the portal renders until this succeeds.
 *
 * Ported from Cobalt's LoginGate. Students use username + password: a same-origin form
 * POST to the platform's login handler, then an authoritative re-probe of the session.
 * Below it, a low-key "Staff sign-in" block (Microsoft, Google, global account) so supers
 * and BlueStep staff can get in with their global accounts.
 *
 * The password goes to this BlueStep host and nowhere else; the two `useState` values
 * are gone with the component.
 */
/** Provider buttons, with the favicons the platform's own login page uses. */
const PROVIDERS = [
  { id: 'microsoft', label: 'Microsoft', favicon: 'https://www.microsoft.com/favicon.ico' },
  { id: 'google', label: 'Google', favicon: 'https://www.google.com/favicon.ico' },
] as const

export default function LoginGate({ onAuthenticated, onRefused }: {
  onAuthenticated: () => void
  /** The password was right but the platform wants something first: show the refusal gate. */
  onRefused: (refusal: SessionRefusal) => void
}) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setError('')
    if (!username.trim() || !password) {
      setError('Enter your username and password.')
      return
    }

    setBusy(true)
    const result = await login(username.trim(), password)

    if (result.ok) {
      // Stay busy: the whole screen is about to be replaced.
      onAuthenticated()
      return
    }
    if (result.reason === 'twoFactor') {
      // Staff/global accounts only: the platform's e-mail step needs its own page.
      nativeLoginSubmit(username.trim(), password)
      return
    }
    if (result.reason === 'refused') {
      onRefused(result.refusal)
      return
    }
    setError(result.error)
    setBusy(false)
  }

  return (
    <div className="login">
      <main className="login__card">
        <Brand />

        <h1 className="login__title">Sign in</h1>
        <p className="login__lede">Use the username and password your staff gave you.</p>

        {error && <p className="login__err" role="alert">{error}</p>}

        <form className="login__form" onSubmit={submit} noValidate>
          <label className="login__field">
            <span>Username</span>
            <input
              type="text"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              value={username}
              disabled={busy}
              onChange={e => setUsername(e.target.value)}
            />
          </label>

          <label className="login__field">
            <span>Password</span>
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              disabled={busy}
              onChange={e => setPassword(e.target.value)}
            />
          </label>

          <button className="btn login__go" type="submit" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p className="login__hint">Forgot your password? Ask a staff member to reset it.</p>

        <div className="login__or"><span>Staff sign-in</span></div>

        <div className="login__sso">
          {PROVIDERS.map(p => (
            <a className="login__provider" key={p.id} href={ssoLoginUrl(p.id)}>
              <img src={p.favicon} alt="" width={16} height={16} />
              <span>Continue with {p.label}</span>
            </a>
          ))}
        </div>

        <p className="login__hint">
          <a href={globalLoginUrl()}>Sign in with a global account</a>
        </p>
      </main>
    </div>
  )
}
