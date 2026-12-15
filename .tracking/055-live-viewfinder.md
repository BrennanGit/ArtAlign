# 055 — Live camera viewfinder
- Status: done
- Owner: agent

## Acceptance criteria and plan
- [x] Give Live its own fitted preview, separate from saved editor navigation. Use inline video and a transparent projection layer in src/renderer.js and src/app.js.
- [x] Surface camera choice, zoom when available, capture, registration, close-up and exit in index.html, styles.css and src/app.js. Preserve layer access, single-device fallback and clean shutdown.
- [x] Exercise portrait and landscape, manual handles, switching and restoration in tests/browser. Inspect screenshots, run npm run check and update docs.

## Execution log
- 2026-12-15 11:02 UTC — Start-of-turn Context Recap. Goal is an accessible camera view. Camera controls currently live in a closed menu and Live inherits the saved stage transform. No blockers. Separate video from overlay and fit the whole frame. Watch for rotation, lost manual controls, capture regressions and stale camera callbacks.
- 2026-12-15 11:03 UTC — Owner also reproduces squeezed video on rotation. Include intrinsic video resize, viewport rotation and accurate handle placement in acceptance checks. Switched the renderer to output premultiplied overlay pixels over inline video. Kept opaque photo composition and removed the redundant video texture loop.
- 2026-12-15 11:10 UTC — Live ignores stored navigation and fits video and projection in a shared stage. The header shows the camera, registration state, optional wide zoom and exit. The toolbar provides manual adjustment, redetection, capture, close-up and layers. A viewport resize refits the stage. A video aspect change restarts detection or waits for explicit recovery in Close-up. Updated README, spec, architecture and device checklist.
- 2026-12-15 11:10 UTC — Reviewed portrait and landscape screenshots with synthetic camera input. Verified both rotation orders, navigation restoration, lens changes, capture and transparent WebGL pixels. An initial focused OpenCV startup timed out. The full npm run check passed all 41 unit and 60 Chromium cases. Physical iPhone rotation and available lenses remain unverified.
