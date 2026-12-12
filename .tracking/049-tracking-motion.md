# Task #049 — Preserve full live motion

- Status: done
- Owner: agent
- Type: bugfix
- Related: #048

## Acceptance criteria and plan

- [x] Reproduce the ten 2 px steps followed by a hold through CanvasTracker.track() with synthetic frames and pinned OpenCV in tests/browser/tracking.spec.js.
- [x] Keep accepted frame geometry separate from display smoothing in src/cv.js, reset both on reacquisition, and use unsmoothed live geometry in src/app.js capturePainting(). Check the trajectory, stopping error and reset.
- [x] Update the guide and workflow notes. Run npm run check, inspect browser measurements and review the diff. No detector redesign or schema change.

## Execution Log
- 2026-12-12 19:15 UTC — Start-of-turn Context Recap. Goal is to fix motion loss from #048. Current tracker uses the smoothed quad as input for the next frame. No blockers. Next run a real OpenCV replay using the pinned 4.13.0 script downloaded to ignored .cache. Watch for display lag and capture alignment.
- 2026-12-12 19:17 UTC — Real OpenCV under Chromium reproduced a 13.6005 px worst-corner error after the hold. Separated raw and displayed quads and kept the 0.32 display filter. Both layouts ended with 0.0028 px raw error, 0.0894 px display error and zero reset error. Live capture uses the latest tracked geometry. Added a synthetic camera replay with controlled tracker outputs to check the saved layer.
- 2026-12-12 19:18 UTC — Both synthetic camera checks saved the blue tracked area while controlled display corners covered the red area. Updated README, replay setup and opencv_tracking.md. Reviewed tracker, live capture and versioned imports. npm run check passed the unit suite and all 34 browser cases in both layouts with OpenCV available. CRLF-aware diff check passed. Real phone motion, capture timing between samples and detector reliability remain device checks.
