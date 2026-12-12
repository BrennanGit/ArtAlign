# Task 043: Local browser development loop

- Created: 2026-12-12 UTC
- Status: done
- Type: tooling

## Intent and acceptance

Provide a working local browser automation loop for Codex on Ubuntu 20.04 WSL2,
without CI. Keep manual device testing. Preserve application behavior.

## Plan

- [x] Research current browser tooling and verify host compatibility.
- [x] Install pinned local browser tooling; verify an actual browser launch.
- [x] Add server/runner configuration and behavioral smoke checks, with artifacts.
- [x] Provide interactive agent browser access and document commands/limitations.
- [x] Run unit and browser checks; update handoff and tracking.

## Execution log

- 2026-12-12 UTC: Start-of-turn Context Recap: Goal: local agent browser loop.
  Current state: passing Node tests, no installed browser harness. Blocking issues:
  current Playwright no longer lists Ubuntu 20.04 as supported. Next subtask:
  verify Chromium compatibility before selecting fallback. Known risks: native
  libraries, WSL GUI availability, camera/device tests cannot be automated fully.
- 2026-12-12 UTC: Installed exact @playwright/test 1.66.0 and @playwright/cli
  0.1.26 with lockfile. Current installer refuses Ubuntu 20.04; explicitly
  selected its Ubuntu 22.04 download and verified Chromium 1259 runs with existing
  libraries. No system packages changed. Wrapper shares the runner's browser
  executable with CLI (CLI internally depends on an alpha Playwright version).
- 2026-12-12 UTC: Added loopback server, desktop/phone smoke projects and
  PNG fixture. Initial failures exposed incorrect test selectors (delete button
  matched project name, group matched reference item) and SVG bitmap decoding.
  Corrected selectors and used raster fixture; left application code unchanged.
  SVG handling remains a possible later investigation.
- 2026-12-12 UTC: All four browser checks and eight Node test files pass.
  Failure screenshots/traces were produced during setup. Verified interactive
  CLI navigation, accessibility snapshot and screenshot against local ArtAlign;
  inspected phone workspace image. Only interactive console error was missing
  favicon.ico (404). Closed temporary browser and stopped local server.
  Added AGENTS.md and docs/development.md; handoff now reflects personal-project
  scope and existing loop. git diff --check passes. No CI or deployment added.
