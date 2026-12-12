# Task #048 — Tracking options and evaluation

- Status: done
- Owner: agent
- Type: research
- Follows #047

## Acceptance criteria and plan

- [x] Inspect src/cv*.js detection, CanvasTracker.track() and src/app.js live handling. Check past experiments.
- [x] Research conventional and model approaches with primary sources. Verify links and separate evidence from hypotheses.
- [x] Write opencv_tracking.md with actionable fixture, evaluation, deployment and implementation guidance for iPhone. Review against current architecture.

## Execution Log

- 2026-12-12 19:08 UTC — Start-of-turn Context Recap. Goal is tracking options and evaluation. Current state follows #047. No blocking issues. Next step is the first check above. Known risks include mobile behavior and preserving existing projects.
- 2026-12-12 19:11 UTC — Read worker scoring, tracking, geometry, UI scheduler, tests and tasks 023/024. Verified the smoothing recurrence with smoothQuad and trackingConfidence in Node. Ten ideal 2 px steps gave 6.4 px after ten more stationary samples. This is arithmetic evidence only. Checked primary documentation, sample code and papers for inliers, optical flow, markers, learned corners, learned homographies, replay data and iOS runtime constraints. Wrote opencv_tracking.md.
- 2026-12-12 19:13 UTC — Verified research links and local targets, added a README link, and checked guidance against actual version 1 boundaries. No tracking algorithm change or model deployment. Final npm run check passed 40 Node cases and all 30 desktop and phone Chromium checks (56.3s browser). Desktop medians on repeat were 36.5 ms composition and 11.7 ms history, with one temporary canvas. Device performance and real OpenCV accuracy remain unverified. Tasks 044–048 complete, no CI or publication.
