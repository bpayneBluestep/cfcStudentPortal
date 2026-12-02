/*
 * The caller's session, fetched once and shared. Ported from Cobalt's session.tsx.
 *
 * It is also the gate: the app renders NOTHING but the sign-in screen until this says
 * the visitor is signed in, whether that is false on arrival or becomes false an hour
 * later. This is presentation, not security: the Maestro runs as the signed-in student
 * and the platform's permissions decide what comes back.
 */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { ApiError, detectRefusal, getSession, logout, onSessionLost, type Session, type SessionRefusal } from './api'

interface SessionState {
  session: Session | null
  loading: boolean
  /** Set when the session could not be read at all, not the same as "signed out". */
  error: string
  signedOut: boolean
  /** Signed in, but the platform wants something first (usually: choose your own password). */
  refusal: SessionRefusal | null
  /** Re-probe the session. What the gates call once they have signed someone in. */
  reload: () => void
  /** End the session on the platform, then drop to the gate without a page load. */
  signOut: () => void
  setRefusal: (refusal: SessionRefusal | null) => void
}

const INITIAL: Omit<SessionState, 'reload' | 'signOut' | 'setRefusal'> = {
  session: null,
  loading: true,
  error: '',
  signedOut: false,
  refusal: null,
}

const Ctx = createContext<SessionState>({ ...INITIAL, reload: () => {}, signOut: () => {}, setRefusal: () => {} })

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(INITIAL)
  // Bumping this re-runs the probe, so every path through "load the session" is identical.
  const [attempt, setAttempt] = useState(0)

  const reload = useCallback(() => {
    setState(s => ({ ...s, loading: true, error: '', signedOut: false, refusal: null }))
    setAttempt(n => n + 1)
  }, [])

  const signOut = useCallback(() => {
    logout().then(() => setState({ ...INITIAL, loading: false, signedOut: true }))
  }, [])

  const setRefusal = useCallback((refusal: SessionRefusal | null) => {
    setState(s => ({ ...s, loading: false, refusal, signedOut: refusal ? false : s.signedOut }))
  }, [])

  /* Signed out, or refused? Both look signed out. Ask the platform which. */
  const settleSignedOut = useCallback(async (isCurrent: () => boolean) => {
    const refusal = await detectRefusal()
    if (!isCurrent()) return
    setState({ ...INITIAL, loading: false, signedOut: !refusal, refusal })
  }, [])

  useEffect(() => {
    let alive = true
    getSession()
      .then(session => {
        if (!alive) return
        if (!session.loggedIn) {
          void settleSignedOut(() => alive)
          return
        }
        setState({ session, loading: false, error: '', signedOut: false, refusal: null })
      })
      .catch((e: unknown) => {
        if (!alive) return
        const err = e instanceof ApiError ? e : null
        if (err?.needsLogin) {
          void settleSignedOut(() => alive)
          return
        }
        setState({ ...INITIAL, loading: false, error: err?.message || 'Could not read your session.' })
      })
    return () => {
      alive = false
    }
  }, [attempt, settleSignedOut])

  /* A session can die mid-use; whichever call finds out announces it, and this shows the gate. */
  useEffect(() => {
    let checking = false
    return onSessionLost(() => {
      setState(s => (s.signedOut || s.refusal ? s : { ...INITIAL, loading: false, signedOut: true }))
      if (checking) return
      checking = true
      void detectRefusal().then(refusal => {
        checking = false
        if (refusal) setState(s => (s.signedOut ? { ...INITIAL, loading: false, refusal } : s))
      })
    })
  }, [])

  /*
   * Keep the session alive while the portal is open, as classic BlueStep pages do. The
   * platform session is a 60-minute IDLE timeout; ping /keep-alive every 15 minutes and
   * whenever the tab becomes visible again. Only while signed in.
   */
  const signedIn = !!state.session && !state.signedOut && !state.refusal
  useEffect(() => {
    if (!signedIn) return
    const ping = () => { fetch('/keep-alive', { credentials: 'same-origin', cache: 'no-store' }).catch(() => {}) }
    const timer = window.setInterval(ping, 15 * 60 * 1000)
    const onVisible = () => { if (document.visibilityState === 'visible') ping() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [signedIn])

  return <Ctx.Provider value={{ ...state, reload, signOut, setRefusal }}>{children}</Ctx.Provider>
}

export const useSession = () => useContext(Ctx)
