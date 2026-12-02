# cfcStudentPortal

Static SPA deployed as a BlueStep GitSite at https://cfc-portal.bluestep.net/. Routes live at the host root; only the hashed assets load from /spa/ (same setup as Cobalt — see vite.config.ts).

```
npm install
npm run dev      # local dev server
npm run build    # emits index.html + assets/ at the repo root — commit them; a push to main deploys
```

## Sign-in (ported from Cobalt)

Nothing renders until the visitor is signed in (`app/src/App.tsx` → `LoginGate`).

- Students: username + password (they have no email). Staff and supers get a "Staff
  sign-in" block: Microsoft, Google, or the platform's global-account login.
- The username/password form posts same-origin to the
  platform's `/shared/login/login.jsp`, so the session cookie is the one `/b/maestro` reads.
- First sign-in: when staff set the password, the platform forces a change. `RefusalGate`
  lets the student choose their own in the portal by posting the platform's own profile form.
- Session check is temporary: `getSession()` in `app/src/api.ts` reads the profile page until
  the Maestro's `session` action exists — that function is the one swap point.
- `/keep-alive` is pinged every 15 min while signed in (60-min idle timeout).
