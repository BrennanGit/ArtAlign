# Task #050 — Canvas detection and tracking benchmarks

- Status: done
- Type: tooling
- Owner: agent
- Related: #049

## Acceptance criteria and plan

- [x] Inspect ignored tracking_samples and label visible targets in local sidecars. Verify dimensions and review annotated overlays.
- [x] Generate two small redistributable cases with exact corner labels under tests/fixtures. Use the same browser replay and scoring functions as private samples.
- [x] Make pinned OpenCV available on fresh setup, exercise detectCanvasQuad and CanvasTracker in Playwright, and verify fresh-clone behavior.
- [x] Run the complete private benchmark, inspect errors and outputs, document commands, run npm run check and review Git exclusions.

## Execution Log
- 2026-12-12 20:31 UTC — Start-of-turn Context Recap. Goal is comparable private and synthetic replays. Samples are ignored, with JPEG and MOV media. No blockers. Next inspect targets and build fixtures. Risks include subjective target choice, orientation, missing runtime and private data leakage.
- 2026-12-12 20:37 UTC — Generated perspective and motion sequences regenerate identically. Real worker and tracker passed in Chromium with 1.41 px worst detection error. Browser setup in a clean copy installed the verified OpenCV build and Chromium. Separate local agents inspected and labelled 22 JPEGs and 35 video checkpoints including 4 unusable frames. Private replay under way.
- 2026-12-12 20:41 UTC — Clean copy with no samples or existing browser cache passed npm ci --offline, npm run browser:setup and npm run check (40 Node, 38 Chromium). Two local benchmark runs matched frame predictions across 29 cases. Inspected labelled overlays and confirmed 57 thumbnails, valid video links and Git exclusions. The first run is saved as ignored baseline.json. The provisional 12 px tolerance and approximate target choices are documented. Private measurements remain local. No app changes.
