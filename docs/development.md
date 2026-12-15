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

## Registration benchmarks

`npm run browser:setup` downloads the app’s pinned OpenCV 4.13.0 build,
verifies its SHA-256 digest and caches it under `.cache/`. Rerun setup
once on older checkouts. Playwright serves this file locally to the detector
worker and main thread. Tests run without a network connection after setup.

`npm run check` includes two generated cases on desktop and phone-sized
Chromium. A perspective still tests detection. A 21-frame pan and hold
tests detection, optical flow and settling. Both use the production
`detectCanvasQuad` and `CanvasTracker` through `tests/browser/replay.js`.
The ordered corners must be within 6 px for detection, 1 px for raw tracking,
8 px for the moving overlay and 1 px after the hold. To run these alone,
use `npm run test:browser -- benchmark.spec.js`. The committed images and
exact labels are reproducible with `node tests/fixtures/tracking/generate.mjs`
on Node 22.2 or later. The live tests also check reacquisition and the camera handoff. One scene
moves a painting across a stationary, high-contrast background. Its border
differs from the wall in colour at nearly identical brightness. The test
checks that the tracker stays with the painting and releases a blank frame.

The separate close-up test projects a generated textured canvas through
104 frames of zoom, pan and pullback. It checks the overlay at visible
interior points even while all corners are outside the frame, then checks
loss on a blank image. The private benchmark continues to use normal mode
because its annotations mark cropped paintings as unusable.

### Private samples

Place local JPEGs, PNGs, MOVs and MP4s anywhere under `tracking_samples/`.
For clips install FFmpeg on PATH. Stop the development server, then run
`npm run benchmark`. This runs the generated checks once and measures
the private cases in desktop Chromium. Local scores are observations, so
a hard scene does not fail the test. The report files are replaced on each
run. Keep a copy of `results.json` before changing the tracker or labels.

- Open `.cache/benchmark/index.html` for labelled overlays and scores.
  Yellow dashes mark the intended surface, red shows detection and cyan
  shows the smoothed tracker output. Review the target notes for ambiguous
  scenes before relying on a score.
- `.cache/benchmark/results.json` contains the summary and per-frame values,
  including corner positions, confidence, errors, elapsed time and features.
- Media, annotations and reports stay in ignored directories. The HTML
  embeds thumbnails. Treat it as private along with the original samples.

Add `photos.json` and/or `videos.json` at the sample root to score accuracy.
Keys are case-sensitive relative paths with forward slashes. Each entry
uses the physical width divided by height and a map of zero-based frame
indices to observed corner coordinates. Use the displayed orientation after
rotation, with (0,0) at top left and (1,1) at bottom right. Follow physical
top left, top right, bottom right and bottom left through camera rotation.
A photo uses frame 0. Omit unlabelled frames and explicitly use null for
frames where the whole plane cannot be registered.

```json
{
  "study/pan.MOV": {
    "aspect": 1.25,
    "note": "Front canvas, inside the wooden frame",
    "labels": {
      "0": [[0.1,0.2],[0.8,0.2],[0.8,0.7],[0.1,0.7]],
      "16": null
    }
  }
}
```

Clips are autorotated and decoded at 8 fps with a 480 px long edge.
The benchmark calls detection on frame zero and labelled frames at least
eight frames after the previous detection. Tracking starts independently
from the first usable manual quad. Each subsequent frame runs through the
tracker until confidence drops below 0.35. A lost track can restart at the
next usable label. A clip without labels uses the first accepted detection
when available. Files missing an entry default to square aspect and cannot
contribute accuracy measurements.

### Interpreting the numbers

Each error is the largest distance between corresponding corners, scaled
to a 480 px long edge. Alignment allows 12 px (2.5% of that edge) as an
initial tolerance for approximate labels. Keep corner order fixed because
a correctly outlined canvas rotated by a quarter turn projects the painting
incorrectly. A miss is a rejected estimate on a usable target. Off target
means an accepted estimate outside tolerance. A false lock is an accepted
quad on an explicitly unusable frame.

The alignment denominator includes misses and unavailable predictions
after initialisation. Error percentiles include accepted, labelled predictions
only. Tracking alignment uses the displayed quad. Raw errors are separate
in JSON. Timing includes worker startup for detection and the synchronous
tracking step for flow. Decoding files, rendering the UI and camera scheduling
are outside these timings. This replay measures the algorithms independently
of live acquisition, camera latency and device speed.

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
- [ ] Zoom and pan well off centre in the editor, enter Live and rotate both
  ways during projection. Check that the whole camera image fits, handles
  stay aligned, and leaving Live restores the original editor position.
- [ ] In Live, check the header camera list against the available lenses.
  Switch cameras and try Widest view and Restore zoom if offered. Check
  registration after switching, including near the edges of a wide lens.
- [ ] Compare manual corners with automatic registration under tilt, glare,
  partial brush occlusion and a competing frame. Check recovery and overlay lag.
- [ ] Confirm a painting with Close-up. Push in slowly, pan over marks,
  briefly cover part of the painting and pull back. Check drift, capture
  restrictions, End close-up and recovery with Find canvas.
- [ ] Verify portrait photo orientation, loupe placement, repeated capture,
  rectification, PNG output and restoration after backgrounding or locking.
- [ ] Reopen after rapid edits and mask strokes. Check warning visibility and
  retry when storage is limited. Avoid clearing storage that holds real projects.
- [ ] Run a long session with large references and drawings. Watch for heat,
  dropped frames, WebGL loss, tab reloads and memory pressure.
