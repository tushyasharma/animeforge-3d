# AnimeForge 3D — Stages 1–2

Local 3D anime production studio for Android Chrome (installable PWA). Rendering is meant to happen on the phone; there is no cloud rendering.

## What works in this build

| Area | Status |
|---|---|
| PWA shell (manifest, service worker, offline app shell, icons) | Working |
| Navigation + all 14 sections | Working; sections for later stages are labelled **Not built yet** |
| Dashboard (projects, storage, device capability, render-job slot) | Working |
| Projects in IndexedDB: create, rename, duplicate, delete (with confirmation), autosave, backup, restore | Working |
| Device probe: WebGL2, H.264/AAC encode via `isConfigSupported`, storage, wake lock | Working |
| Create Anime: all settings, frame count, plan import/validation, request export for Claude | Working |
| Production-plan JSON Schema + validator (13 passing tests) | Working |
| Claude integration | Manual workflow only (see below) |
| 3D viewport (Babylon.js, WebGL2, orbit camera, lighting presets, shadows, preview resolution, `.glb` inspection) | Written, **not yet run in a browser with Babylon loaded** |
| Characters, environments, timeline, audio, rendering, MP4 export | **Not built** (Stages 3–10) |

**This build produces no video.** The START ANIME PRODUCTION button runs the real steps that exist (settings check, plan validation, asset check) and then stops with a message saying rendering is not implemented.

## Claude integration (honest version)

A static website cannot control Claude, and an API key must never sit in browser code. So:

1. **Manual (works now, no paid API):** Create Anime / Claude Assistant → *Copy request for Claude* → paste into Claude → copy the JSON it returns → *Validate & attach*. The request forbids inventing dialogue or changing the story.
2. **Export:** request as text or JSON, plus `schema/production-plan.schema.json`.
3. **Backend proxy (Stage 9):** your own server holds the key; the app posts to it. Until a proxy URL is configured the app states that API automation is unavailable.

## Run locally

```bash
cd animeforge-3d
python3 -m http.server 8080      # or: npm run serve
node tests/schema.test.mjs       # schema/validator tests
```
Open `http://localhost:8080`. (Service workers and IndexedDB need `localhost` or HTTPS.)

### Babylon.js
The viewport loads Babylon from `./vendor/babylon.js` + `./vendor/babylonjs.loaders.min.js` first, then from `cdn.babylonjs.com`. For offline use and reproducible builds, download those two files from the Babylon.js release you want into `vendor/` and commit them. The CDN URL is unpinned (latest), so vendoring is recommended before relying on this.

## Deploy to GitHub Pages

1. Create a GitHub repo and push the contents of this folder to `main`.
2. Repo → Settings → Pages → Source: *Deploy from a branch* → `main` / `(root)`.
3. Open `https://<user>.github.io/<repo>/` in Chrome on the phone → menu → *Install app*.
All paths are relative, so project-site sub-paths work. After changing any shell file, bump `VERSION` in `sw.js`. GitHub Pages is static: it cannot hold secrets or run the Claude proxy — host that separately.

## Test on the phone

1. Open the installed app → Settings → *Re-check*. Note WebGL2, H.264/AAC and 1080p60 probe results — these are real browser answers.
2. Dashboard: create/rename/duplicate a project, delete one (confirm dialog), take a backup, restore it (nothing is overwritten).
3. Create Anime: type a script, switch to another tab and back, force-close Chrome and reopen — text should persist.
4. Character Studio: confirm the 3D stage appears with two capsules; try lighting/shadow/resolution controls; import a `.glb` and check mesh/skeleton/animation/morph-target info.
5. Report fps shown on the viewport at 50/75/100% preview resolution.

## Structure

```
index.html  manifest.webmanifest  sw.js
css/app.css
js/main.js                 router, nav, autosave indicator
js/core/    db.js store.js schema.js device.js assets.js
js/engine/  viewport.js    Babylon wrapper (only file that touches BABYLON)
js/views/   dashboard create claude studios settings viewport-panel
js/ui/dom.js
schema/production-plan.schema.json
tests/schema.test.mjs
vendor/                    put Babylon files here
```

## Known limits (stated up front)

- No Babylon copy is bundled (the build sandbox had no network), so the 3D part is unverified at runtime.
- `.glb` only (single file); `.gltf` with sibling files needs a multi-file import added in Stage 3.
- Thermal state has no reliable web API; it is shown as "not monitored".
- 1080p/60 for 8–10 minutes (28,800–36,000 frames) is not promised; the Stage 10 benchmark will measure it.
- Backups contain projects only; imported assets are excluded until Stage 3.
