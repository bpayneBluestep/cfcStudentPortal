/** Shown above the page while a super previews a student, so it is never mistaken for their own view. */
export default function ViewingAsBanner({ name, onChange, onExit }: {
  name: string
  onChange: () => void
  onExit: () => void
}) {
  return (
    <div className="viewing" role="status">
      <span>Viewing as <strong>{name || 'a student'}</strong></span>
      <span className="viewing__actions">
        <button className="linkbtn" type="button" onClick={onChange}>Change</button>
        <span aria-hidden="true">·</span>
        <button className="linkbtn" type="button" onClick={onExit}>Exit</button>
      </span>
    </div>
  )
}
