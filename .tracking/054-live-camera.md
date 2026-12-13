# 054-live-camera — Choose a camera in Live
- Status: done
- Owner: agent

## Acceptance criteria and plan
- [x] List exposed devices after access, switch safely, support wider views where offered, recover on failure and stop old streams. Test simulated camera lifetimes and run npm run check.
- [x] Update documentation and verify startCamera(), stopCamera() in src/app.js, index.html, styles.css, tests/browser.

## Execution log
- 2026-12-13 14:23 UTC — Start-of-turn Context Recap. Choose a camera in Live. The app requests the default environment camera. Add user-selectable inputs and capability-based zoom after permission. Avoid accidental fallback to a different camera, leaks and stale callbacks. No blockers.
- 2026-12-13 14:25 UTC — Live menu lists named video inputs after permission. Switch using exact IDs with a previous-device retry and cancel stale requests. Offer minimum zoom and restore when available. Simulated desktop and mobile switching, fallback, stopping tracks and zoom all passed. Added delayed-lens coverage.
- 2026-12-13 14:26 UTC — Checked phone portrait and landscape menu screenshots. npm run check passed 41 Node tests and 54 browser cases, including late grant after lens change, fallback, zoom, close-up confirmation and loss, plus worker cleanup. Updated README, spec and device checklist. Real iPhone lens availability and performance remain manual checks.
