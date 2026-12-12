# Local browser development

This is a personal project. Automated feedback supports user testing; there is
no CI requirement. Runtime code remains dependency-free. Playwright packages
are development dependencies pinned in package.json and package-lock.json.

## First-time setup

Use Node 22 or newer (verified here with Node 25.8.0), npm and Python 3:

```sh
npm ci
npm run browser:setup
npm run check
```

Browser binaries live in ignored `.cache/ms-playwright/` inside the repository.
No global npm package or MCP registration is needed. Use the npm commands below
rather than bare `npx playwright`: the wrapper sets the local browser location
and makes the CLI and test runner share the same Chromium executable.

Current Playwright does not support Ubuntu 20.04. On that host only, the wrapper
selects the Ubuntu 22.04 browser download. Chromium was verified to launch on
this WSL2 installation with existing libraries; this is a compatibility
workaround, not official OS support. No apt packages were changed. Upgrading to
a supported Ubuntu release is the long-term route if a future browser needs
newer libraries. The wrapper does not override supported hosts.

Sources: [Playwright requirements](https://playwright.dev/docs/intro#system-requirements),
[official browser CLI](https://github.com/microsoft/playwright-cli).

## Explore with an agent or manually

In one terminal:

```sh
npm run dev
```

In another, or through Codex shell tools:

```sh
npm run browser -- open http://127.0.0.1:8080
npm run browser -- snapshot
npm run browser -- click e5
npm run browser -- screenshot
npm run browser -- console
npm run browser -- close
```

`e5` is an example: use current snapshot references. Commands share a running
browser session. `--headed` on `open` requests a visible WSLg browser. Default
headless operation works without a GUI. Use `--help` for all commands, or
`--help run-code` for arbitrary Playwright actions. Snapshots/screenshots go to
ignored `.playwright-cli/`. Inspect images using Codex's local image tool.
The automation browser has a separate profile from your everyday browser;
default session data is discarded when it closes. Use CLI `--persistent` only
when you deliberately want exploration data retained.

The server binds to loopback only. Windows browsers can normally reach the WSL
server through localhost forwarding. This is not an iPhone LAN/HTTPS setup.
In Codex's restricted sandbox, server sockets and browser processes may need
approval to run outside the sandbox; approve the relevant npm command when asked.

## Repeatable checks and artifacts

```sh
npm test
npm run test:browser
npm run test:browser -- --project=phone
npm run test:browser -- --headed
npm run test:report
```

The browser suite owns port 8080 and intentionally fails if another server is
already there. Stop `npm run dev` before running it. Each test gets isolated
browser storage, but reloads within a test retain the same real IndexedDB.
Checks cover creation, reopening, WebGL, raster import, PNG export, late
IndexedDB aborts, injected quota errors, delayed writes and project switches.
They also cover mask recovery, off-canvas painting, linked transforms, history,
composition races, bitmap release and repeated WebGL rectification. A synthetic
canvas stream exercises a late camera grant without hardware or OpenCV.
The generated `tests/fixtures/reference.png` is an original geometric fixture.

Successful export checks save `export.png` and `workspace.png` under
`test-results/`. Failures save screenshots and Playwright traces there.
The HTML report is in `playwright-report/`; `npm run test:report` serves it for
inspection. Artifacts are replaced on subsequent runs; copy useful evidence
elsewhere before rerunning. Never commit personal painting/reference assets.

Phone-sized Chromium is layout/touch emulation, not Safari. Real camera access,
OpenCV detection and tracking in a studio, handheld motion, backgrounding and sustained iPhone
performance remain manual checks. The smoke tests make no OpenCV download.
An SVG import attempted during setup failed in the app's createImageBitmap path;
the smoke suite uses PNG, a representative raster input. Application behavior
was not changed as part of tooling setup.

## OpenCV motion replay

The regular browser suite checks Live capture with a synthetic camera and
controlled corner positions. For real optical flow, cache the same pinned
script used by the app. The following command downloads it once.

```sh
mkdir -p .cache
curl -fLsS https://docs.opencv.org/4.13.0/opencv.js -o .cache/opencv-4.13.0.js
npm run test:browser -- tracking
```

When the file exists, Playwright serves it locally for a synthetic pan and
hold at both viewport sizes. Without it, only that replay skips. The test
starts from known corners and measures motion, display lag and reset error.
It bypasses automatic contour detection.

## Editing workload

Run `npm run test:browser -- composition --project=desktop`. The workload in
`tests/browser/composition.spec.js` reports medians over 15 iterations after
three warm-ups. The composition case changes a single reference group's
opacity on an 1800 × 1350 surface and reads a pixel to include rendering work.
The history case records grouped opacity changes with 100 strokes of 300
points each. Timings vary with machine load and graphics drivers. Assertions
cover allocation counts, output pixels and undo behavior, without a timing gate.

Local desktop Chromium, 2026-12-12, before and after task 046

| Measurement | Before | After |
| --- | ---: | ---: |
| Temporary canvases created across 18 rebuilds | 18 | 1 |
| Median composition including readback | 41.8 ms | 23.7 ms |
| Median history record | 34.1 ms | 8.4 ms |

These are individual local runs. They do not measure iPhone frame rate,
full-project export time or live tracking speed. Full history snapshots,
mask versions, colour-key pixel loops and drawing rasters can still be expensive.

## Physical iPhone checklist

Use a disposable study in Safari over HTTPS. Record the phone model, iOS
version, project size, lighting and any failures separately from Chromium.

- [ ] Test portrait and landscape safe areas, finger-sized handles, layer
  scrolling, off-canvas pen and eraser strokes, pinch cancellation and mask feel.
- [ ] Grant, deny and retry rear camera access. Switch projects during a prompt
  and check the camera indicator after leaving Live.
- [ ] Compare manual corners with automatic registration under tilt, glare,
  partial brush occlusion and a competing frame. Check recovery and overlay lag.
- [ ] Verify portrait photo orientation, loupe placement, repeated capture,
  rectification, PNG output and restoration after backgrounding or locking.
- [ ] Reopen after rapid edits and mask strokes. Check warning visibility and
  retry when storage is limited. Avoid clearing storage that holds real projects.
- [ ] Run a long session with large references and drawings. Watch for heat,
  dropped frames, WebGL loss, tab reloads and memory pressure.
