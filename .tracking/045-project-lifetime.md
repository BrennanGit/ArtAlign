# Task #045 — Isolate project work and release resources

- ID: #045-project-lifetime
- Created: 2026-12-12 18:54 UTC
- Status: done
- Type: bugfix
- Owner: agent
- Follows #044

## Acceptance criteria and plan

Files include src/app.js, src/canonical.js, src/renderer.js, tests/browser/lifetime.spec.js. Functions include importReferences(), importPhoto(), startCamera(), closeProject(), persistMask(), AssetCache.get().

- [x] Reproduce delayed imports and media changes. Keep asynchronous work owned by the initiating project and verify across switches with deterministic browser inputs.
- [x] Protect mask edits during saves and close. Check stored asset and undo behavior in browser.
- [x] Verify image retry and release on switch. Inspect browser results and diff.

## Execution Log

- 2026-12-12 18:58 UTC — Start-of-turn Context Recap. Goal is isolate project work and release resources. Current state follows #044. No blocking issues. Next step is the first check above. Known risks include mobile behavior and preserving existing projects.
- 2026-12-12 19:00 UTC — All four new desktop lifecycle checks failed. Late grant left a live track, a delayed import kept a 96px bitmap, project close retained images, and failed mask persistence showed Saved locally.
- 2026-12-12 19:01 UTC — Desktop lifetime and storage cases passed after project-scoping media, cancellation and cache ownership. Stage mask versions for retry before committing metadata. Additional stress check held temporary canvases across 20 rectifications. Chromium lost the workspace and retained 16 live contexts. Added teardown after encoding and reviewed close, undo and preview guards.
- 2026-12-12 19:03 UTC — All eight unit files and ten lifetime cases verified across desktop and phone. Stress test now returns zero live temporary contexts, intact workspace and correct red/black orientation. Phone mask test initially clicked the hidden launcher, inspected the screenshot and switched to the sticky close button, then verified retry and history. Reviewed diff and whitespace.
