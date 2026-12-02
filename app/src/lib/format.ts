/** `yyyy-MM-dd` → "Mar 4, 2011". Parsed by hand so no time zone can shift the day. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return ''
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${months[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`
}

/** Up to two initials for the no-photo placeholder. */
export function initials(first: string, last: string): string {
  return ((first.trim()[0] || '') + (last.trim()[0] || '')).toUpperCase() || '?'
}
