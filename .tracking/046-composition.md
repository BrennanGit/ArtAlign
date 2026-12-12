# Task #046 — Measure and improve editing responsiveness

- ID: #046-composition
- Created: 2026-12-12 18:54 UTC
- Status: done
- Type: refactor
- Owner: agent
- Follows #045

## Acceptance criteria and plan

Files include src/canonical.js, tests/browser/composition.spec.js, docs/development.md. Functions include CanonicalCompositor.rebuild(), drawSurroundings().

- [x] Measure representative repeated composition and heavy history before selecting changes. Record a reproducible baseline.
- [x] Check pixels, invalidation and off-canvas behavior in browser. Address measured work, repeat benchmark and review diff.

## Execution Log

- 2026-12-12 19:03 UTC — Start-of-turn Context Recap. Goal is measure and improve editing responsiveness. Current state follows #045. No blocking issues. Next step is the first check above. Known risks include mobile behavior and preserving existing projects.
- 2026-12-12 19:04 UTC — Desktop Chromium baseline with three warmups and 15 samples. One reference at 1800 × 1350 took median 41.8 ms including readback, 18 scratch canvas allocations. Grouped opacity history with 30,000 drawing points took 34.1 ms median. A delayed decode overwrote a newer hidden group (alpha 255 instead of 0).
- 2026-12-12 19:06 UTC — Resolve visible raster inputs first and synchronously paint only the latest revision. Clear and reuse the reference scratch canvas and skip empty groups. Remove the redundant deep copy before history serialization. Updated mock draw traces to omit empty groups. Eight unit files passed. A run overlapping edits used old desktop code, so reran all six composition cases on finished files. All passed with desktop medians 23.7 ms and 8.4 ms and one allocation. Recorded method and timings in docs/development.md.
- 2026-12-12 19:06 UTC — Reviewed diff including history snapshots, mock traces and composer. Both browser layouts also passed an end-to-end off-canvas stroke, linked drawing and guide translation, IndexedDB inspection and grouped undo.
