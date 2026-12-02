/*
 * The single seam between this SPA and the platform. Ported from Cobalt
 * (gitsites/cobalt-gitsite/app/src/api.ts), trimmed to what a student needs.
 *
 * Two halves:
 *
 *   1. Data. Everything that reads or writes data goes through ONE endpoint, the
 *      CFC Student Portal Maestro (U141665, script 363769___263), as one action envelope:
 *
 *        GET  /b/studentPortalMaestro?action=<name>&<params>
 *        POST /b/studentPortalMaestro   { action, ...fields }
 *        →    { ok: true, data } | { ok: false, error, detail }
 *
 *      Same-origin fetch, so the BlueStep session cookie rides along automatically.
 *
 *   2. Sign-in. BlueStep login is not a JSON API: it is a form POST to the platform's
 *      login handler on THIS host. That sets the session cookie the Maestro will read,
 *      so the endpoint runs as the signed-in student and the platform's own permissions
 *      are the security boundary. Nothing in this bundle is trusted to enforce anything.
 *
 * Passwords go to this BlueStep host only. They are never sent to the Maestro, never
 * logged, and never kept after the request.
 */

const MAESTRO_URL = '/b/studentPortalMaestro'
const LOGIN_URL = '/shared/login/login.jsp'
// The `.jsp` matters: the extensionless `/shared/login/logout` 404s on GitSite hosts.
const LOGOUT_URL = '/shared/login/logout.jsp'
const PROFILE_URL = '/shared/user/myprofile.jsp'
const GQL_URL = '/gql'
const CSRF_URL = '/csrf-token'

// ------------------------------------------------------------------ session loss

/*
 * Any call can be the one that discovers the session died (60-minute idle timeout).
 * Rather than teach every screen to raise the login gate, `handle` announces it and the
 * session provider listens. One place knows, one place reacts.
 */
type SessionLostListener = () => void
const sessionLostListeners: SessionLostListener[] = []

export function onSessionLost(listener: SessionLostListener): () => void {
  sessionLostListeners.push(listener)
  return () => {
    const i = sessionLostListeners.indexOf(listener)
    if (i >= 0) sessionLostListeners.splice(i, 1)
  }
}

function noteSessionLost(): void {
  for (const listener of sessionLostListeners.slice()) {
    try { listener() } catch { /* a listener must never break the request path */ }
  }
}

export class ApiError extends Error {
  code: string
  status: number
  /** True when the failure means "you aren't signed in", not "the call broke". */
  needsLogin: boolean

  constructor(message: string, opts: { code?: string; status?: number; needsLogin?: boolean } = {}) {
    super(message)
    this.name = 'ApiError'
    this.code = opts.code || 'REQUEST_FAILED'
    this.status = opts.status ?? 0
    this.needsLogin = !!opts.needsLogin
  }
}

// ------------------------------------------------------------------ the Maestro

async function handle(res: Response): Promise<any> {
  let json: any = null
  try {
    json = await res.json()
  } catch {
    // Non-JSON means the endpoint's own code never ran. Either the platform bounced us
    // to its login page (sign in), or the endpoint failed before running (not published).
    //
    // On this org a signed-out call is NOT redirected: the platform answers a bare
    // `403 Forbidden: Not Authorized` (checked 2026-12-02). Every signed-in user holds
    // Reader on the endpoint, so a non-JSON 403 means "not signed in", never "no access".
    const bouncedToLogin = res.status === 401 || res.status === 403 || (res.redirected && res.status < 400)
    if (bouncedToLogin) {
      noteSessionLost()
      throw new ApiError('Sign in to load this.', { code: 'AUTH_REQUIRED', status: res.status, needsLogin: true })
    }
    if (res.status >= 500) {
      throw new ApiError(
        `The Maestro returned HTTP ${res.status} with a non-JSON body. Usually the endpoint ` +
        'exists but has no published code yet.',
        { code: 'NOT_PUBLISHED', status: res.status },
      )
    }
    throw new ApiError(`The Maestro returned a non-JSON response (HTTP ${res.status}).`, {
      code: 'NON_JSON', status: res.status,
    })
  }

  if (!json || json.ok !== true) {
    const code = json?.error || 'REQUEST_FAILED'
    const detail = json?.detail || `Request failed (HTTP ${res.status}).`
    if (code === 'AUTH_REQUIRED') noteSessionLost()
    throw new ApiError(detail, { code, status: res.status, needsLogin: code === 'AUTH_REQUIRED' })
  }
  return json.data
}

export async function maestroGet(action: string, params: Record<string, string> = {}): Promise<any> {
  const qs = new URLSearchParams({ action, ...params })
  let res: Response
  try {
    res = await fetch(`${MAESTRO_URL}?${qs}`, {
      headers: { Accept: 'application/json' },
      credentials: 'include',
      cache: 'no-store',
    })
  } catch {
    throw new ApiError('Could not reach the server. Check your connection.', { code: 'NETWORK' })
  }
  return handle(res)
}

export async function maestroPost(action: string, payload: Record<string, unknown> = {}): Promise<any> {
  let res: Response
  try {
    res = await fetch(MAESTRO_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ action, ...payload }),
    })
  } catch {
    throw new ApiError('Could not reach the server. Check your connection.', { code: 'NETWORK' })
  }
  return handle(res)
}

// ------------------------------------------------------------------ session

/**
 * Who is signed in, as the Maestro sees it. The browser holds no rules: it shows or hides
 * things from these flags, and the endpoint re-checks every call anyway.
 *
 *   isStudent  the caller's own record is a current client (All Active Clients)
 *   isSuper    a BlueStep super: may pick any current client to preview
 *
 * A signed-out visitor never gets here: the platform bounces the call to its login page,
 * `handle` sees non-JSON and reports AUTH_REQUIRED, and the session provider shows the gate.
 */
export interface Session {
  loggedIn: boolean
  isSuper: boolean
  isStudent: boolean
  firstName: string
}

export const getSession = (): Promise<Session> => maestroGet('session')

/** One student's details, as `me` returns them. `birthDate` is `yyyy-MM-dd` or null. */
export interface Student {
  id: string
  firstName: string
  lastName: string
  preferredName: string
  birthDate: string | null
  hasPhoto: boolean
}

/**
 * The signed-in student's own details; or, for a super only, the current client
 * `asClientId` (the endpoint refuses that parameter from anyone else).
 */
export const getMe = (asClientId?: string): Promise<Student> =>
  maestroGet('me', asClientId ? { asClientId } : {})

/** The photo as an image URL (the one binary action), for an `<img src>`. */
export function photoUrl(asClientId?: string): string {
  const qs = new URLSearchParams({ action: 'photo' })
  if (asClientId) qs.set('asClientId', asClientId)
  return `${MAESTRO_URL}?${qs}`
}

/** A row in the super's student picker. */
export interface StudentRow {
  id: string
  name: string
}

export interface StudentList {
  students: StudentRow[]
  total: number
  truncated: boolean
}

/** Every current client, for the super's "View as student" picker. Super only. */
export const getStudents = (q?: string): Promise<StudentList> =>
  maestroGet('students', q ? { q } : {})

/**
 * Read the profile page's answer (used only to tell a refused session from a signed-out one). On this host a signed-out caller is NOT redirected: the
 * page itself is served as the login form (title "… Log in", a `myUserName` input), with
 * HTTP 200. A signed-in caller gets "User Information" with a logout link. The
 * `isLoggedIn = true` marker Cobalt's pages carry is absent here (checked 2026-12-02 with
 * a super signed in via Microsoft), so it is a bonus signal, not a requirement.
 */
function profilePageSignedIn(html: string): boolean {
  if (/myUserName/.test(html)) return false
  return looksSignedIn(html) || /logout\.jsp/.test(html)
}

// ------------------------------------------------------------------ sign-in

function loginFormBody(username: string, password: string): URLSearchParams {
  const body = new URLSearchParams()
  body.set('_postEvent', 'commit')
  body.set('_postFormClass', 'myassn.user.UserLoginWebView')
  // Anything other than "one" makes the handler sign in now rather than serve step one.
  body.set('step', 'two')
  body.set('myUserName', username)
  body.set('myPassword', password)
  body.set('rememberMe', 'false')
  return body
}

/**
 * Why a sign-in did not produce a usable session.
 *
 *   twoFactor  a global (staff) account's e-mail verification; hand off to the platform
 *   refused    password RIGHT, but the platform wants something first: usually a
 *              password staff set, which the student must now change
 *   rejected   the username and password did not match
 */
export type LoginResult =
  | { ok: true }
  | { ok: false; reason: 'twoFactor' }
  | { ok: false; reason: 'refused'; refusal: SessionRefusal }
  | { ok: false; reason: 'rejected'; error: string }

/**
 * The login handler re-serves the login page with HTTP 200 on success AND failure; a
 * successful one carries the signed-in chrome, which declares `isLoggedIn = true`.
 * A hint only: `getSession` is the authority.
 */
function looksSignedIn(html: string): boolean {
  return /isLoggedIn\s*=\s*true/.test(html)
}

/** Is this response the platform bouncing us to its login page? */
function bouncedToLoginPage(res: Response): boolean {
  return res.status === 401 || (res.redirected && /\/shared\/login\/login\.jsp/.test(res.url))
}

/**
 * Username/password sign-in without leaving the page. The response status is NOT the
 * answer (a bad password is also a 200), so this re-probes the session and trusts that.
 */
export async function login(username: string, password: string): Promise<LoginResult> {
  let res: Response
  try {
    res = await fetch(LOGIN_URL, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: loginFormBody(username, password).toString(),
    })
  } catch {
    return { ok: false, reason: 'rejected', error: 'Could not reach the sign-in service. Check your connection.' }
  }

  // A global account (BlueStep staff, supers) is sent to e-mail verification, which a
  // fetch cannot finish. Students are tenant users and never land here.
  if (res.redirected && /\/oauth2\/v1\/login\/verify/.test(res.url)) {
    return { ok: false, reason: 'twoFactor' }
  }

  let html = ''
  try { html = await res.text() } catch { /* only needed for the refusal check */ }

  // Refused first: a refused session also looks signed out, and its fix is the
  // opposite one (set a new password), not "check your typing".
  const refusal = await detectRefusal() || refusalFromLoginResponse(res, html)
  if (refusal) return { ok: false, reason: 'refused', refusal }

  try {
    const session = await getSession()
    if (session.loggedIn) return { ok: true }
  } catch { /* fall through */ }

  return { ok: false, reason: 'rejected', error: 'That username and password did not match.' }
}

function returnPath(): string {
  return window.location.pathname + window.location.search + window.location.hash
}

/**
 * Hand the browser to the platform's login page as a real POST, carrying the typed
 * credentials, so it can run a global account's e-mail 2FA and send us back. A hidden
 * form, because a password does not belong in a URL.
 */
export function nativeLoginSubmit(username: string, password: string): void {
  const form = document.createElement('form')
  form.method = 'POST'
  form.action = `${LOGIN_URL}?desturl=${encodeURIComponent(returnPath())}`
  form.style.display = 'none'
  const add = (name: string, value: string) => {
    const input = document.createElement('input')
    input.type = 'hidden'
    input.name = name
    input.value = value
    form.appendChild(input)
  }
  for (const [k, v] of loginFormBody(username, password)) add(k, v)
  document.body.appendChild(form)
  form.submit()
}

export type SsoProvider = 'microsoft' | 'google'

/*
 * Staff/super sign-in. Students never use these; they are for BlueStep global accounts.
 *
 * The OAuth2 broker is a fixed separate host and the org host is a parameter. `host` must
 * be the hostname the user is actually on (read from the page, never hard-coded), or the
 * session lands on the wrong host. Full-page redirects: an external identity provider has
 * no in-page version.
 */
const OAUTH2_HOST = 'oauth2.bluestep.net'

export function ssoLoginUrl(provider: SsoProvider): string {
  const host = encodeURIComponent(window.location.hostname)
  const dest = encodeURIComponent(returnPath())
  return `https://${OAUTH2_HOST}/v1/login/initiate/${provider}?host=${host}&destUrl=${dest}`
}

/** The platform's own login page in global-account mode: covers every case the gate does not. */
export function globalLoginUrl(): string {
  return `${LOGIN_URL}?step=two&_globalLogin=true&desturl=${encodeURIComponent(returnPath())}`
}

/** Invalidate the session server-side; the caller drops to the gate either way. */
export async function logout(): Promise<void> {
  try {
    await fetch(LOGOUT_URL, { credentials: 'include', cache: 'no-store' })
  } catch { /* drop to the gate regardless */ }
}

/** A full-page sign-out, for when the session is unreadable and there is no app to stay in. */
export function logoutUrl(): string {
  return `${LOGOUT_URL}?desturl=${encodeURIComponent('/')}`
}

// ------------------------------------------------------------------ refused sessions

/*
 * A session the platform's access gate refuses: signed in, but reads as anonymous on
 * every page except the credential pages until something is put right.
 *
 * The case that matters here: whenever someone other than the student sets their
 * password (staff creating the login), the platform sets Password Expire Start, and the
 * student must choose their own password before anything works. That is exactly the
 * "change it on first sign-in" behaviour the portal wants, enforced by the platform.
 *
 *   CREDENTIAL   password must change, or e-mail must be confirmed
 *   PLACE        org locked, or IP filter refuses this address
 *   UNAVAILABLE  the gate could not be evaluated; a retry may succeed
 */
export type SessionRefusalKind = 'CREDENTIAL' | 'PLACE' | 'UNAVAILABLE'

export interface SessionRefusal {
  kind: SessionRefusalKind
  reason: string
  /** As a classic page shows it. May be HTML (an org's lock message). */
  message: string
  /** CREDENTIAL only: the platform page that puts it right, a path on this host. */
  fixUrl: string | null
  /** Read off the profile page rather than `/gql` (a pod without `sessionRefusal`). */
  fromProfilePage?: boolean
}

const PASSWORD_REQUIRED_TEXT = /required to change your password/i
const EMAIL_REQUIRED_TEXT = /required to confirm your e-?mail/i

/**
 * Ask `/gql` `sessionRefusal`. Not every pod has it yet; `supported: false` then means
 * "unknown", not "not refused". Never throws.
 */
async function probeSessionRefusal(): Promise<{ supported: boolean; refusal: SessionRefusal | null }> {
  const none = { supported: false, refusal: null }
  try {
    const tokenRes = await fetch(CSRF_URL, { credentials: 'include', cache: 'no-store' })
    if (!tokenRes.ok) return none
    const token = (await tokenRes.text()).trim()
    const res = await fetch(GQL_URL, {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'b6p-csrf-token': token },
      body: JSON.stringify({ query: '{ sessionRefusal { kind reason message fixUrl } }' }),
    })
    if (!res.ok) return none
    const json = await res.json()
    if (!json || !json.data || !('sessionRefusal' in json.data)) return none
    const r = json.data.sessionRefusal
    if (!r || typeof r.kind !== 'string' || typeof r.reason !== 'string') return { supported: true, refusal: null }
    return {
      supported: true,
      refusal: {
        kind: r.kind,
        reason: r.reason,
        message: typeof r.message === 'string' ? r.message : '',
        fixUrl: typeof r.fixUrl === 'string' && r.fixUrl ? r.fixUrl : null,
      },
    }
  } catch {
    return none
  }
}

/** A forced password change read off the login handler's own response. */
function refusalFromLoginResponse(res: Response, html: string): SessionRefusal | null {
  const onProfile = res.redirected && /\/shared\/user\/(editprofile|myprofile)\.jsp/.test(res.url)
  if (!onProfile && !PASSWORD_REQUIRED_TEXT.test(html)) return null
  let fixUrl = PROFILE_URL
  if (onProfile) {
    const u = new URL(res.url)
    fixUrl = u.pathname + u.search
  } else {
    const m = html.match(/["'](\/shared\/user\/editprofile\.jsp[^"'\s]*)["']/)
    if (m) fixUrl = m[1].replace(/&amp;/g, '&')
  }
  return { kind: 'CREDENTIAL', reason: 'PASSWORD_CHANGE_REQUIRED', message: 'You are required to change your password.', fixUrl }
}

/**
 * A refusal read off the profile page (a credential page, so a refused session is still
 * signed in there; the platform forwards a must-change user to their edit form).
 */
async function refusalFromProfilePage(): Promise<{ refusal: SessionRefusal | null; signedIn: boolean }> {
  try {
    const res = await fetch(PROFILE_URL, { credentials: 'include', cache: 'no-store' })
    if (bouncedToLoginPage(res) || !res.ok) return { refusal: null, signedIn: false }
    const html = await res.text()
    if (PASSWORD_REQUIRED_TEXT.test(html)) {
      const onEdit = res.redirected && /\/shared\/user\/editprofile\.jsp/.test(res.url)
      const fixUrl = onEdit ? new URL(res.url).pathname + new URL(res.url).search : PROFILE_URL
      return {
        signedIn: true,
        refusal: {
          kind: 'CREDENTIAL', reason: 'PASSWORD_CHANGE_REQUIRED',
          message: 'You are required to change your password.', fixUrl, fromProfilePage: true,
        },
      }
    }
    if (EMAIL_REQUIRED_TEXT.test(html)) {
      return {
        signedIn: true,
        refusal: {
          kind: 'CREDENTIAL', reason: 'EMAIL_CONFIRMATION_REQUIRED',
          message: 'You are required to confirm your email address.', fixUrl: '/shared/login/confirmemail.jsp',
        },
      }
    }
    return { refusal: null, signedIn: profilePageSignedIn(html) }
  } catch {
    return { refusal: null, signedIn: false }
  }
}

/** Why this session is refused, by whichever means this pod supports; null if it is not. */
export async function detectRefusal(): Promise<SessionRefusal | null> {
  const probe = await probeSessionRefusal()
  if (probe.supported) return probe.refusal
  return (await refusalFromProfilePage()).refusal
}

/** Whether the new password can be set in the portal rather than on the platform's page. */
export function canChangePasswordInApp(refusal: SessionRefusal): boolean {
  return refusal.reason === 'PASSWORD_CHANGE_REQUIRED'
    && !!refusal.fixUrl
    && (/\/shared\/user\/editprofile\.jsp/.test(refusal.fixUrl) || refusal.fromProfilePage === true)
}

export type PasswordChangeResult =
  | { ok: true }
  | { ok: false; reason: 'invalid'; error: string }
  | { ok: false; reason: 'unsupported'; error: string }
  | { ok: false; reason: 'sessionLost' }

/** The platform's own wording for a password it will not store. */
const PLATFORM_PASSWORD_ERRORS = [
  /[^.<>\n]{0,80}: this value is too weak\. Choose a longer or less predictable one\./,
  /[^.<>\n]{0,80}: this value cannot be used\. Choose a different one\./,
  /Password is too weak[^.<>\n]{0,120}\.?/,
  /Invalid password for[^.<>\n]{0,120}\./,
]

/** The body a browser would post for `form`, hidden inputs included, buttons left out. */
function serializeForm(form: HTMLFormElement): URLSearchParams {
  const body = new URLSearchParams()
  for (const el of Array.from(form.elements)) {
    const name = el.getAttribute('name')
    if (!name || el.hasAttribute('disabled')) continue
    if (el instanceof HTMLInputElement) {
      const type = (el.getAttribute('type') || 'text').toLowerCase()
      if (['submit', 'button', 'image', 'reset', 'file'].includes(type)) continue
      if ((type === 'checkbox' || type === 'radio') && !el.hasAttribute('checked')) continue
      body.append(name, type === 'checkbox' || type === 'radio' ? (el.getAttribute('value') ?? 'on') : (el.getAttribute('value') ?? ''))
    } else if (el instanceof HTMLSelectElement) {
      const chosen = Array.from(el.options).filter(o => o.hasAttribute('selected'))
      const picks = chosen.length ? chosen : (el.multiple ? [] : el.options.length ? [el.options[0]] : [])
      for (const o of picks) body.append(name, o.getAttribute('value') ?? o.textContent ?? '')
    } else if (el instanceof HTMLTextAreaElement) {
      body.append(name, el.textContent ?? '')
    }
  }
  return body
}

/** The event the profile form's Save control fires, when its markup names one. */
function saveEventId(form: HTMLFormElement): string | null {
  const controls = Array.from(form.querySelectorAll('a, button, input[type="submit"], input[type="button"]'))
  for (const c of controls) {
    const text = (c.textContent || c.getAttribute('value') || c.querySelector('img')?.getAttribute('alt') || '').trim()
    if (text !== 'Save') continue
    const markup = `${c.getAttribute('onclick') || ''} ${c.getAttribute('href') || ''} ${c.getAttribute('data-event') || ''}`
    const m = markup.match(/['"](commit[^'"]*)['"]/)
    if (m) return m[1]
  }
  return null
}

/** The platform's error text on a re-rendered form page, or ''. */
function platformFormErrors(doc: Document, html: string): string {
  const found: string[] = []
  const nodes = doc.querySelectorAll('[role="alert"], .alert-danger, .formErrors, .formError, .errorMessage, .error, .errors')
  for (const n of Array.from(nodes)) {
    const t = (n.textContent || '').replace(/\s+/g, ' ').trim()
    if (t && t.length < 400 && !found.includes(t)) found.push(t)
  }
  if (found.length) return found.join(' ')
  for (const re of PLATFORM_PASSWORD_ERRORS) {
    const m = html.match(re)
    if (m) return m[0].trim()
  }
  return ''
}

/**
 * Set the student's own new password for a PASSWORD_CHANGE_REQUIRED refusal, in place.
 *
 * There is no API for this (BsJs cannot write the password field; that is the platform
 * fix we are waiting on). The one write path is the platform's Online Profile form at
 * `fixUrl`, which a refused session can still reach. So: GET it, fill the password and
 * its `_confirm` twin, post it back as a browser would, then trust only whether the
 * platform still refuses the session. Proven on Cobalt (U142140), not yet on CFC.
 */
export async function changeExpiredPassword(fixUrl: string, password: string): Promise<PasswordChangeResult> {
  const unsupported = (error: string): PasswordChangeResult => ({ ok: false, reason: 'unsupported', error })
  try {
    const page = await fetch(fixUrl, { credentials: 'include', cache: 'no-store' })
    if (bouncedToLoginPage(page)) return { ok: false, reason: 'sessionLost' }
    if (!page.ok) return unsupported(`Your profile page did not load (HTTP ${page.status}).`)
    const html = await page.text()
    const doc = new DOMParser().parseFromString(html, 'text/html')

    const forms = Array.from(doc.querySelectorAll('form'))
    const form = forms.find(f => f.getAttribute('name') === 'Relate' && f.querySelector('input[type="password"]'))
      || forms.find(f => f.querySelector('input[type="password"]'))
    if (!form) return unsupported('Your profile page has no password field the portal can fill in.')

    const pwInputs = Array.from(form.querySelectorAll('input[type="password"]'))
      .map(i => i.getAttribute('name') || '')
      .filter(Boolean)
    const primaries = pwInputs.filter(n => !n.startsWith('_confirm'))
    const field = primaries.find(n => pwInputs.includes(`_confirm${n}`)) || (primaries.length === 1 ? primaries[0] : '')
    if (!field) return unsupported('The portal could not tell which field on your profile is the password.')

    const body = serializeForm(form)
    body.set(field, password)
    if (pwInputs.includes(`_confirm${field}`)) body.set(`_confirm${field}`, password)
    const event = saveEventId(form)
    if (event) body.set('_postEvent', event)
    else if (!body.get('_postEvent')) body.set('_postEvent', 'commit')

    const action = new URL(form.getAttribute('action') || page.url, page.url)
    if (action.origin !== window.location.origin) return unsupported('Your profile form posts somewhere the portal will not send a password.')

    const saved = await fetch(action.toString(), {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    })
    if (bouncedToLoginPage(saved)) return { ok: false, reason: 'sessionLost' }
    const savedHtml = await saved.text().catch(() => '')
    const savedDoc = new DOMParser().parseFromString(savedHtml, 'text/html')

    // The authority: is the session still refused for a password change?
    const after = await detectRefusal()
    if (!after) {
      const session = await getSession().catch(() => ({ loggedIn: false }))
      return session.loggedIn ? { ok: true } : { ok: false, reason: 'sessionLost' }
    }
    if (after.reason !== 'PASSWORD_CHANGE_REQUIRED') return { ok: true }

    const error = platformFormErrors(savedDoc, savedHtml)
    if (error) return { ok: false, reason: 'invalid', error }
    return unsupported('The platform did not accept the new password, and did not say why.')
  } catch {
    return unsupported('The portal could not reach your profile page.')
  }
}
