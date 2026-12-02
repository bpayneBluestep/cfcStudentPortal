import { useEffect, useState } from 'react'
import { ApiError, getMe, photoUrl, type Student } from '../api'
import { formatDate, initials } from '../lib/format'

/*
 * The student's home: photo, name, date of birth.
 *
 * `asClientId` is set only when a super is previewing a student. It is a request, not a
 * permission: the endpoint honours it for supers only and re-checks the student is current.
 * A student's own view passes nothing, and the endpoint reads their record from the session.
 */
export default function Home({ asClientId, onLoaded }: {
  asClientId?: string
  /** Tells the shell whose page this is (the super banner shows the name after a refresh). */
  onLoaded?: (name: string) => void
}) {
  const [student, setStudent] = useState<Student | null>(null)
  const [error, setError] = useState('')
  const [photoFailed, setPhotoFailed] = useState(false)

  useEffect(() => {
    let alive = true
    setStudent(null)
    setError('')
    setPhotoFailed(false)
    getMe(asClientId)
      .then(s => {
        if (!alive) return
        setStudent(s)
        onLoaded?.(`${s.preferredName || s.firstName} ${s.lastName}`.trim())
      })
      .catch((e: unknown) => {
        if (!alive) return
        // Session loss is handled globally (the gate takes over); anything else is shown here.
        if (e instanceof ApiError && e.needsLogin) return
        setError(
          e instanceof ApiError && e.code === 'NOT_FOUND'
            ? 'That student is not a current client.'
            : e instanceof Error ? e.message : 'Could not load your details.',
        )
      })
    return () => { alive = false }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- onLoaded is a notifier, not an input
  }, [asClientId])

  if (error) return <section className="card"><p className="muted">{error}</p></section>
  if (!student) return <section className="card"><p className="muted">Loading…</p></section>

  const first = student.preferredName || student.firstName
  const dob = formatDate(student.birthDate)
  const showPhoto = student.hasPhoto && !photoFailed

  return (
    <section className="card profile">
      {showPhoto ? (
        <img
          className="profile__photo"
          src={photoUrl(asClientId)}
          alt={`Photo of ${first}`}
          onError={() => setPhotoFailed(true)}
        />
      ) : (
        <div className="profile__photo profile__photo--empty" aria-hidden="true">
          {initials(first, student.lastName)}
        </div>
      )}

      <h1 className="profile__name">{first} {student.lastName}</h1>

      <dl className="profile__facts">
        <div>
          <dt>Date of birth</dt>
          <dd>{dob || 'Not on file'}</dd>
        </div>
      </dl>
    </section>
  )
}
