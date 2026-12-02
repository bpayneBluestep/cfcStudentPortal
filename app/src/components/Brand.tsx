/** The portal's name, shared by the top bar and the sign-in screens. */
export default function Brand() {
  return (
    <div className="brand">
      <span className="brand__mark" aria-hidden="true" />
      <span className="brand__name">Center for Change</span>
      <span className="brand__sub">Student Portal</span>
    </div>
  )
}
