import { useEffect, useMemo, useRef, useState } from 'react'
import { getStudents, type StudentRow } from '../api'

/*
 * Super-only: choose a current client to preview the portal as. The list comes from the
 * endpoint, which refuses it to anyone but a super; this component is only ever rendered
 * for a super, but that is presentation, not the guard.
 *
 * The whole list is fetched once and filtered here, so typing is instant.
 */
export default function StudentPicker({ onPick, onClose }: {
  onPick: (row: StudentRow) => void
  onClose: () => void
}) {
  const [rows, setRows] = useState<StudentRow[] | null>(null)
  const [truncated, setTruncated] = useState(false)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let alive = true
    getStudents()
      .then(list => {
        if (!alive) return
        setRows(list.students)
        setTruncated(list.truncated)
      })
      .catch((e: unknown) => { if (alive) setError(e instanceof Error ? e.message : 'Could not load students.') })
    input.current?.focus()
    return () => { alive = false }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const shown = useMemo(() => {
    if (!rows) return []
    const needle = q.trim().toLowerCase()
    return needle ? rows.filter(r => r.name.toLowerCase().includes(needle)) : rows
  }, [rows, q])

  return (
    <div className="picker" role="dialog" aria-modal="true" aria-label="View as student" onClick={onClose}>
      <div className="picker__panel" onClick={e => e.stopPropagation()}>
        <div className="picker__head">
          <h2>View as student</h2>
          <button className="linkbtn" type="button" onClick={onClose}>Close</button>
        </div>

        <input
          ref={input}
          className="picker__search"
          type="search"
          placeholder="Search by name"
          value={q}
          onChange={e => setQ(e.target.value)}
        />

        {error && <p className="login__err" role="alert">{error}</p>}
        {!rows && !error && <p className="muted">Loading students…</p>}

        {rows && (
          <>
            <p className="picker__count muted">
              {shown.length} of {rows.length} current students{truncated ? ' (list cut short)' : ''}
            </p>
            <ul className="picker__list">
              {shown.map(r => (
                <li key={r.id}>
                  <button type="button" onClick={() => onPick(r)}>{r.name}</button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}
