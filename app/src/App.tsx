import { Route, Routes } from 'react-router-dom'
import { logoutUrl } from './api'
import Brand from './components/Brand'
import Home from './routes/Home'
import LoginGate from './routes/LoginGate'
import RefusalGate from './routes/RefusalGate'
import { useSession } from './session'

/*
 * Whole-screen states come first, ahead of the frame rather than inside it: a signed-out
 * visitor sees the sign-in card and nothing else. No nav, no data, no shell implying
 * there is something behind it. Checking `loading` first stops a signed-in student from
 * seeing the sign-in form flash before their session arrives.
 */
export default function App() {
  const { loading, error, signedOut, refusal, reload, setRefusal, signOut } = useSession()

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

  return (
    <div className="shell">
      <header className="topbar">
        <Brand />
        <button className="linkbtn" type="button" onClick={signOut}>Sign out</button>
      </header>

      <main>
        <Routes>
          <Route path="*" element={<Home />} />
        </Routes>
      </main>
    </div>
  )
}
