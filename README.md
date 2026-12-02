# cfcStudentPortal

Static SPA deployed as a BlueStep GitSite at https://cfc-portal.bluestep.net/. Routes live at the host root; only the hashed assets load from /spa/ (same setup as Cobalt — see vite.config.ts).

```
npm install
npm run dev      # local dev server
npm run build    # emits index.html + assets/ at the repo root — commit them; a push to main deploys
```
