# cfcStudentPortal

The Center for Change **student portal**: a student signs in and sees their own details.
Static SPA (Vite + React + TS) deployed as a BlueStep GitSite at
**https://cfc-portal.bluestep.net/**. All data and every rule live in one endpoint on the
Center for Change org; this repo is only the front end.

```
npm install
npm run dev      # local dev server (no endpoint locally: data calls fail, layout works)
npm run build    # emits index.html + assets/ at the repo root: commit them
git push         # a push to main redeploys the site (GitHub webhook)
```

## How it fits together

```
browser ── /b/studentPortalMaestro?action=… ──► CFC Student Portal Maestro (U141665, 363769___263)
   │            same origin, session cookie           runs as the signed-in person;
   │                                                  reads "All Active Clients"
   └── /shared/login/login.jsp  (sign-in form POST, same origin)
```

- **Endpoint**: source and full contract in the bspecs workspace,
  `U141665/CFC Student Portal Maestro/draft/README.md`. Actions: `session`, `me`, `photo`,
  `students`. Envelope `{ ok, data }` / `{ ok:false, error, detail }`.
- **The browser holds no rules.** `session` says `isStudent` / `isSuper`; the UI shows or
  hides from that, and the endpoint re-checks every call. A student's record comes from
  their session, never from the URL.
- Spec (requirements, design, tasks): `bspecs/.claude/specs/cfc-student-portal/`.
- Site: GitSite `120062___1` on org U141665; Git Ref `main`, Index Path `index.html`.

## Who sees what

| Signed in as | Sees |
|---|---|
| nobody | the sign-in card only |
| a **current student** (Client, not Discharged Client) | their photo, name, date of birth |
| a **super** | "Pick a student to preview" → **View as student** picker (every current client) → that student's page under a "Viewing as … · Change · Exit" banner. The id rides in the URL (`/?as=<id>`), never a name. |
| anyone else (staff, discharged) | "This portal is for current Center for Change students" + Sign out |

## Code map

| File | Does |
|---|---|
| `app/src/api.ts` | The only path to the platform: Maestro calls, sign-in/out, refused-session detection, in-portal password change. |
| `app/src/session.tsx` | Fetches `session` once, owns signed-out / refused states, `/keep-alive` every 15 min. |
| `app/src/App.tsx` | Whole-screen gates in order (loading → refused → signed out → not a student), then the shell and the super preview state. |
| `app/src/routes/Home.tsx` | The student card (`me` + `photo`). Takes `asClientId` for a super's preview. |
| `app/src/routes/LoginGate.tsx`, `RefusalGate.tsx`, `NotAStudent.tsx` | The full-screen cards. |
| `app/src/components/StudentPicker.tsx`, `ViewingAsBanner.tsx` | Super preview. |
| `app/src/styles.css` | All styling; CFC brand tokens at the top. |

**Add a screen:** add an action to the Maestro (import any new field on the platform first,
then pull), add a typed call in `api.ts`, add a route in `App.tsx`'s shell.

## Sign-in (ported from Cobalt)

- Students: username + password (they have no email). Staff/supers: a "Staff sign-in"
  block with Microsoft, Google, or the platform's global-account login.
- The form posts same-origin to `/shared/login/login.jsp`; the response is not trusted
  (a bad password is also HTTP 200), so `session` is re-asked.
- Signed out, this org answers the endpoint with a bare **403 "Not Authorized"** (not a
  redirect); `api.ts` treats a non-JSON 403 as "sign in".
- First sign-in after staff set a password: the platform forces a change, and
  `RefusalGate` lets the student pick their own in the portal by posting the platform's
  own profile form (proven on Cobalt; first CFC test comes with v2 logins).

## Look

Center for Change's public site (centerforchange.com): teal `#16666d`, orange `#f7941d`,
cream `#fcf4ea`, sky `#e9f8fe`, Merriweather Sans (bundled through `@fontsource`, so no
request goes to Google), their logo in `app/src/assets/cfc-logo.svg`.

## Routing constraints

Routes live at the host root; hashed assets load from `/spa/` (`vite.config.ts`). So: no
dot in a route's last segment, and no route under a platform path (`/b`, `/shared`,
`/gql`, `/spa`, `/files`, …). See Cobalt's README for the full list.

## v2 (not built)

Staff login-setup **wizard** on the client record; Relate Self read grants for students;
turning a login off on discharge; first real student test.
