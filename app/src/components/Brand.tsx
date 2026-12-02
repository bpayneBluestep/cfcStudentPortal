import logo from '../assets/cfc-logo.svg'

/**
 * Center for Change's own logo (from centerforchange.com) plus the portal's name. Shared by
 * the top bar and the sign-in screens. Bundled, so no request leaves this host.
 */
export default function Brand() {
  return (
    <div className="brand">
      <img className="brand__logo" src={logo} alt="Center for Change" width={151} height={50} />
      <span className="brand__sub">Student Portal</span>
    </div>
  )
}
