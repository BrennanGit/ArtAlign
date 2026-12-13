# 052-live-speed — Improve live responsiveness
- Status: done
- Owner: agent

## Acceptance criteria and plan
- [x] Reduce tracking latency and repeated work without losing alignment. Check cadence, generated tests and compare private benchmark with task 051.
- [x] Update documentation and verify CanvasTracker.track(), trackingScheduleDelay(), queueTrackingFrame() in src/cv.js, src/app.js, tests/cv.test.mjs.

## Execution log
- 2026-12-13 14:14 UTC — Start-of-turn Context Recap. Improve live responsiveness. Phone feedback positive, but cadence and reacquisition lag. No blockers. Inspect scheduling and frame costs. Preserve accuracy and device safeguards.
- 2026-12-13 14:16 UTC — Reuse the sampling canvas, share one RGBA readback and transfer the grayscale Mat across updates. Cut scheduling wait and adapt to processing time. Live can reuse one idle worker for 15 seconds and releases it on camera exit. Real Chromium warm retries on generated perspective took 207, 164 and 130 ms during concurrent replay. Added a worker lifetime test and updated docs.
- 2026-12-13 14:18 UTC — 41 unit tests, both detector lifetime tests, generated replays and npm run benchmark passed. Scores unchanged at 46/53 detected and 17/25 tracked. This run measured 10.2 ms median vs 7.8 previously, with cold detector startup also slower. Scheduling and warm retries address latency. Real device timing is unverified.
