import Brand from '../components/Brand'
import { useSession } from '../session'

/*
 * Signed in, but not a current student (and not a super): staff, a discharged client, or
 * anyone else. The endpoint refuses their data calls regardless; this screen just says so
 * plainly instead of showing an empty portal or an error.
 */
export default function NotAStudent() {
  const { session, signOut } = useSession()
  const name = session?.firstName

  return (
    <div className="login">
      <main className="login__card">
        <Brand />
        <h1 className="login__title">{name ? `Hi ${name}` : 'Signed in'}</h1>
        <p className="login__lede">
          This portal is for current Center for Change students. Your account isn't set up
          to use it.
        </p>
        <p className="login__lede">If you think that's a mistake, ask a staff member.</p>
        <button className="btn login__go" type="button" onClick={signOut}>Sign out</button>
      </main>
    </div>
  )
}
