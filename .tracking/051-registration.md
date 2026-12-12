# 051 — Improve automatic registration and live tracking
- Status: done
- Owner: agent

## Acceptance criteria and plan
- [x] Improve acquisition in src/cv-worker.js (detectCanvasQuad) on the existing labelled benchmark while guarding against false locks.
- [x] Improve CanvasTracker in src/cv.js and check the acquisition-to-tracking handoff in src/app.js. Preserve manual registration, static deployment and existing projects.
- [x] Add regression coverage in tests/browser, run npm run check and npm run benchmark, review the private results against the saved baseline and document tradeoffs.

## Execution log
- 2026-12-12 21:00 UTC — Start-of-turn Context Recap. User confirmed benchmark reflects observed failures. Baseline 11/53 detections and 2/25 tracked labels aligned. No blockers. Improve both against these labels and verify false locks, responsiveness and manual fallback.
- 2026-12-12 21:05 UTC — Reproduced baseline with an ignored iteration harness. Worker startup previously separated live detection and tracker sampling by roughly one second. Added a live readiness handshake and seed frame, versioned imports, and a colour-boundary test. The prior full-frame tracker held the wall at almost 100% confidence, missing 48 px of motion. Trying boundary correction alongside plane-restricted optical flow.
- 2026-12-12 21:09 UTC — Added colour and line proposals with perspective checks in the worker. The tracker masks feature selection to the painting, checks round trips, fits inliers across the plane and corrects drift using signed edge profiles. Dropped a trial similarity transform that did not improve the book clips. A one-pixel dead band preserves precise flow. Desktop pan settled at 0.032 px, and motion against a textured wall stayed within 1.08 px then released. Updated README and development notes.
- 2026-12-12 21:12 UTC — npm run check passed 41 unit and 40 browser tests. npm run benchmark passed, with identical frame lists, labels, detection schedule and tolerance to the saved baseline. Inspected all 57 thumbnails. Photos aligned 2/21 → 19/21, video detections 9/32 → 27/32 and tracked checkpoints 2/25 → 17/25. No detections on the four unusable frames. All 17 accepted labelled tracks aligned. Eight usable checkpoints had no track after loss, including six in the two book clips. Tracking median rose from 4.2 to 7.8 ms. These samples informed tuning. Test generalisation with unseen footage and check real iPhone latency and recovery. Updated spec and architecture, removed scratch files and verified exclusions and CRLF-aware whitespace.
