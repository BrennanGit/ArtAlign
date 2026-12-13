# 053-close-up — Track a confirmed painting beyond the camera frame
- Status: done
- Owner: agent

## Acceptance criteria and plan
- [x] Keep normal tracking available. Opt into close-up after registration, follow visible interior details, reject unsupported motion and protect capture, manual editing and saved projects. Verify close push, pan, return and loss with real OpenCV.
- [x] Update documentation and verify CanvasTracker.track(), startLiveTracking(), capturePainting() in src/cv.js, src/app.js, index.html, tests/browser.

## Execution log
- 2026-12-13 14:18 UTC — Start-of-turn Context Recap. Track a confirmed painting beyond the camera frame. Default tracker rejects offscreen corners. Add an opt-in policy supporting interior detail. Avoid stale anchors, extrapolation into saved manual quads and partial captures. No blockers.
- 2026-12-13 14:23 UTC — Added a lazy close-up policy using the visible grid and spatial support checks. Confirm automatic or manual corners, keep out-of-frame geometry transient, block partial capture and require explicit reacquisition on loss. Tested both Chromium layouts and manual retry. The 104-frame zoom/pan/pullback gave 3.44 px worst visible error and released on blank. Six simulated 3x zooms from private photos kept tracking (3.3–14 px worst error each at 480 px). Selected 400 px for this mode after comparison with 320. Real parallax and blur still need phone checks.
