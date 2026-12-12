# Task #044 — Durable saves and visible failures

- ID: #044-reliable-saves
- Created: 2026-12-12 18:54 UTC
- Status: done
- Type: bugfix
- Owner: agent
- Follows #043

## Acceptance criteria and plan

Files include src/store.js, src/autosave.js, src/app.js, index.html, styles.css, README.md, tests/browser/storage.spec.js. Functions include saveProject(), putAsset(), deleteAsset(), deleteProject(), scheduleSave(), saveNow(), closeProject().

- [x] ProjectStore writes resolve on commit and reject abort. Inject late aborts into real IndexedDB and read back metadata and assets.
- [x] Surface session-only fallback and failed writes on phones and desktop. Exercise unavailable storage, quota failure, retry and reopen through app.js.
- [x] Order autosaves and flush on hide and close without stale success. Verify delayed saves and failed close in Chromium and review diff.

## Execution Log

- 2026-12-12 18:54 UTC — Start-of-turn Context Recap. Goal is durable saves and visible failures. Current state follows #043. No blocking issues. Next step is the first check above. Known risks include mobile behavior and preserving existing projects.
- 2026-12-12 18:54 UTC — Existing checkout on Node 25.8.0. Eight unit files passed and four Chromium checks passed in 44.8s after granting localhost access. No runtime changes yet.
- 2026-12-12 18:56 UTC — Real Chromium late aborts left original data intact but saveProject, putAsset and deleteAsset all resolved. Denied IndexedDB getter broke initialization. Injected quota error escaped timed save. Initial delayed flush check passed with mutable input, so strengthen it with a snapshot.
- 2026-12-12 18:56 UTC — Added ordered Autosave and commit-aware IndexedDB writes, caught UI errors, made fallback and retry visible, and documented recovery. All eight storage cases passed. Strengthened the delay test to wait for the actual first write. Added owner research request as planned #048.
- 2026-12-12 18:58 UTC — Reviewed UI, store and queue diff. Unit suite and all 12 smoke and storage cases passed (32.1s Chromium) including synchronized delayed write, reload and abort readback. Schema remains version 1.
