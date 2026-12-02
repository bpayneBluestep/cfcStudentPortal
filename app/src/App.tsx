import { useCallback, useState } from 'react'
import { Route, Routes, useSearchParams } from 'react-router-dom'
import { logoutUrl, type StudentRow } from './api'
import Brand from './components/Brand'
import StudentPicker from './components/StudentPicker'
import ViewingAsBanner from './components/ViewingAsBanner'
import Home from './routes/Home'
import LoginGate from './routes/LoginGate'
import NotAStudent from './routes/NotAStudent'
import RefusalGate from './routes/RefusalGate'
import { useSession } from './session'

/*
 * Whole-screen states come first, ahead of the frame rather than inside it: a signed-out
 * visitor sees the sign-in card and nothing else. No nav, no data, no shell implying
 * there is something behind it. Checking `loading` first stops a signed-in student from
 * seeing the sign-in form flash before their session arrives.
 */
export default function App() {
  const { session, loading, error, signedOut, refusal, reload, setRefusal } = useSession()

  if (loading) {
    return (
      <div className="boot">
        <span className="brand__mark" aria-hidden="true" />
        <p>Loading…</p>
      </div>
    )
  }

  if (refusal) return <RefusalGate refusal={refusal} />

  if (signedOut) return <LoginGate onAuthenticated={reload} onRefused={setRefusal} />

  if (error) {
    return (
      <div className="boot">
        <h1>Something went wrong</h1>
        <p>{error}</p>
        <p><a className="btn" href={logoutUrl()}>Sign out and start again</a></p>
      </div>
    )
  }

  // Signed in, but neither a current student nor a super: one plain screen, no data.
  // (The endpoint refuses their data calls anyway; this only avoids an empty portal.)
  if (session && !session.isStudent && !session.isSuper) return <NotAStudent />

  return <Shell />
}

/*
 * The signed-in frame.
 *
 * A super can preview the portal as any current student. The chosen id lives in the URL
 * (`/?as=<id>`) so a refresh keeps it; it grants nothing, because the endpoint honours it
 * only for a super and re-checks the student is current. Only the id goes in the URL,
 * never a name.
 */
function Shell() {
  const { session, signOut } = useSession()
  const [params, setParams] = useSearchParams()
  const [picking, setPicking] = useState(false)
  const [viewingName, setViewingName] = useState('')

  const isSuper = !!session?.isSuper
  const asClientId = isSuper ? params.get('as') || '' : ''

  const pick = useCallback((row: StudentRow) => {
    setViewingName(row.name)
    setParams({ as: row.id })
    setPicking(false)
  }, [setParams])

  const exit = useCallback(() => {
    setViewingName('')
    setParams({})
  }, [setParams])

  const closePicker = useCallback(() => setPicking(false), [])

  let page
  if (asClientId) {
    page = <Home key={asClientId} asClientId={asClientId} onLoaded={setViewingName} />
  } else if (session?.isStudent) {
    page = <Home />
  } else {
    // A super who is not a student, with nobody picked yet.
    page = (
      <section className="card">
        <h1>Pick a student to preview</h1>
        <p className="muted">See the portal exactly as a current student sees it.</p>
        <button className="btn" type="button" onClick={() => setPicking(true)}>View as student</button>
      </section>
    )
  }

  return (
    <div className="shell">
      <header className="topbar">
        <Brand />
        <div className="topbar__actions">
          {isSuper && (
            <button className="btn btn--ghost btn--sm" type="button" onClick={() => setPicking(true)}>
              View as student
            </button>
          )}
          <button className="linkbtn" type="button" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {asClientId && (
        <ViewingAsBanner name={viewingName} onChange={() => setPicking(true)} onExit={exit} />
      )}

      <main>
        <Routes>
          <Route path="*" element={page} />
        </Routes>
      </main>

      {picking && <StudentPicker onPick={pick} onClose={closePicker} />}
    </div>
  )
}
