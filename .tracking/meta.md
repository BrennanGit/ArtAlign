# Tracking Meta Index

- Index created: {YYYY-MM-DD}
- Last updated: 2026-12-15 11:10 UTC

---

## Active Task Stack
- Top (current):
  - (empty)
- Stack:
  - (empty)

> Rules:
> - First entry is current active task.
> - Most recent tasks at top.
> - Only top task may be edited.
> - PUSH for prerequisite tasks.
> - POP when completed or blocked.
> - Do not pause at push/pop boundaries.

---
## Tasks

- [done] 055-live-viewfinder — Live camera viewfinder (2026-12-15) — Owner: agent
  Type: feature
  Files: src/app.js, src/renderer.js, index.html, styles.css, tests/browser/{camera,tracking}.spec.js, README.md, spec.md, docs/development.md, .tracking/architecture.md
  Functions: setView(), applyCanvasView(), updateCameraFrame(), populateCameraMenu(), updateLiveControls(), editProjectionCorners(), startCamera(), stopCamera(), ProjectionRenderer.render()

- [done] 054-live-camera — Choose a camera in Live (2026-12-13) — Owner: agent
  Type: feature
  Files: src/app.js, index.html, styles.css, tests/browser/camera.spec.js, README.md, spec.md, docs/development.md
  Functions: startCamera(), stopCamera(), populateCameraMenu(), toggleWideCamera()

- [done] 053-close-up — Track a confirmed painting beyond the camera frame (2026-12-13) — Owner: agent
  Type: feature
  Files: src/cv.js, src/cv-close-up.js, src/app.js, index.html, styles.css, tests/browser/{close-up,tracking}.spec.js, README.md, spec.md, docs/development.md, .tracking/architecture.md
  Functions: CanvasTracker.track(), supportedMotion(), toggleCloseUp(), startLiveTracking(), capturePainting()

- [done] 052-live-speed — Improve live responsiveness (2026-12-13) — Owner: agent
  Type: feature
  Files: src/cv.js, src/cv-edges.js, src/app.js, index.html, tests/cv.test.mjs, tests/browser/{detector-lifetime,tracking}.spec.js, spec.md, README.md, .tracking/architecture.md
  Functions: CanvasTracker.track(), trackingScheduleDelay(), queueTrackingFrame(), detectCanvasQuad(), releaseLiveDetector()

- [done] 051-registration — Improve automatic registration and live tracking (2026-12-12) — Owner: agent
  Type: fix
  Files: src/cv-worker.js, src/cv.js, src/cv-edges.js, src/app.js, index.html, tests/browser/tracking.spec.js, tests/cv.test.mjs, README.md, spec.md, docs/development.md, .tracking/architecture.md
  Functions: detectCanvasQuad(), selectQuad(), CanvasTracker, trackingConfidence(), captureEdges(), refineEdges(), redetectCanvas(), startLiveTracking()

- [done] 050-tracking-benchmarks — Canvas detection and tracking benchmarks (2026-12-12) — Owner: agent
  Type: tooling
  Files: .gitignore, scripts/browser.mjs, package.json, tests/browser/{benchmark.spec,tracking.spec,replay,report}.js, tests/fixtures/tracking, README.md, docs/development.md
  Functions: runCase(), replay(), errorPx(), summarize(), writeReport()

- [done] 049-tracking-motion — Preserve full live motion (2026-12-12) — Owner: agent
  Type: bugfix
  Files: src/cv.js, src/app.js, index.html, tests/browser/tracking.spec.js, opencv_tracking.md, docs/development.md, README.md
  Functions: CanvasTracker.initialize(), CanvasTracker.track(), CanvasTracker.dispose(), capturePainting()

- [done] 048-tracking-research — Tracking options and evaluation (2026-12-12) — Owner: agent
  Type: research
  Files: opencv_tracking.md, README.md
  Functions: detectCanvasQuad(), CanvasTracker.track(), trackLiveFrame()

- [done] 047-current-spec — Reconcile specification and verification guidance (2026-12-12) — Owner: agent
  Type: docs
  Files: spec.md, docs/development.md, .tracking/architecture.md, README.md
  Functions: n/a

- [done] 046-composition — Measure and improve editing responsiveness (2026-12-12) — Owner: agent
  Type: refactor
  Files: src/canonical.js, src/history.js, src/app.js, tests/history.test.mjs, tests/canvas-resize.test.mjs, tests/browser/composition.spec.js, docs/development.md
  Functions: CanonicalCompositor.rebuild(), drawSurroundings(), snapshot()

- [done] 045-project-lifetime — Isolate project work and release resources (2026-12-12) — Owner: agent
  Type: bugfix
  Files: src/app.js, src/canonical.js, src/assets.js, src/cv.js, tests/browser/lifetime.spec.js
  Functions: importReferences(), importPhoto(), startCamera(), closeProject(), persistMask(), AssetCache.get(), rectifySource()

- [done] 044-reliable-saves — Durable saves and visible failures (2026-12-12) — Owner: agent
  Type: bugfix
  Files: src/store.js, src/autosave.js, src/app.js, index.html, styles.css, README.md, tests/browser/storage.spec.js
  Functions: saveProject(), putAsset(), deleteAsset(), deleteProject(), scheduleSave(), saveNow(), closeProject()

- [done] 043-local-browser-loop — Local browser development loop (2026-12-12) — Owner: agent
  Type: tooling
  Files: package.json, package-lock.json, scripts/browser.mjs, playwright.config.js, tests/browser/smoke.spec.js, tests/fixtures/reference.png, .gitignore, AGENTS.md, docs/development.md, README.md, MODEL_HANDOFF.md
  Functions: local server, browser CLI, browser smoke verification

- [done] 042-transform-selection-slot — Transform Selection Slot (2026-09-24) — Owner: agent
  Type: feature
  Files: src/app.js, styles.css, README.md
  Functions: layerRow(), handleInspectorChange(), finishCurrentMode()
  Related: #037, #039

- [done] 041-off-canvas-drawing — Off-Canvas Drawing (2026-09-23) — Owner: agent
  Type: bugfix
  Files: src/app.js, src/input.js, src/canonical.js, tests/input.test.mjs, tests/canvas-resize.test.mjs, index.html, README.md, .tracking/architecture.md
  Functions: pointerDown(), pointerMove(), pointerUp(), drawInteraction(), relativePointerSamples(), CanonicalCompositor.#drawScribble(), CanonicalCompositor.drawSurroundings(), drawTransformedCanvas()
  Related: #036

- [done] 040-document-layer-workflow — Document Layer Editing Workflow (2026-09-23) — Owner: agent
  Type: docs
  Files: spec.md
  Functions: n/a
  Related: #038, #039

- [done] 038-panel-finish — Panel Finish Control (2026-09-23) — Owner: agent
  Type: feature
  Files: src/app.js, styles.css, README.md
  Functions: panelHeader(), handleInspectorClick(), renderInspector()
  Related: #037

- [done] 039-layer-transform-shortcut — Layer Transform Shortcut (2026-09-23) — Owner: agent
  Type: feature
  Files: src/app.js, styles.css, README.md
  Functions: layerRow(), handleInspectorClick(), editLayer(), transformLayer(), finishLayerDrag(), panelHeader(), editorHeading(), renderInspector()
  Related: #038

- [done] 036-drawing-transform — Drawing Transform (2026-09-23) — Owner: agent
  Type: feature
  Files: src/model.js, src/canonical.js, src/app.js, tests/input.test.mjs, tests/canvas-resize.test.mjs, README.md
  Functions: createScribbleLayer(), layerSourcePoint(), pointerDown(), pointerMove()
  Related: #016

- [done] 037-linked-layer-transform — Linked Layer Transform (2026-09-23) — Owner: agent
  Type: feature
  Files: src/model.js, src/canonical.js, src/input.js, src/app.js, styles.css, tests/input.test.mjs, README.md
  Functions: applyLinkedTransform(), layerRow(), pointerDown(), pointerMove()
  Related: #036

- [done] 033-header-menu — Header Menu (2026-09-23) — Owner: agent
  Type: feature
  Files: index.html, styles.css
  Functions: n/a
  Related: none

- [done] 034-navigation-history — Exclude Navigation from History (2026-09-23) — Owner: agent
  Type: bugfix
  Files: src/history.js, src/app.js, tests/history.test.mjs
  Functions: snapshot(), restoreHistory()
  Related: #026

- [done] 035-layer-list-scroll — Layer List Touch Scrolling (2026-09-23) — Owner: agent
  Type: bugfix
  Files: styles.css, src/app.js
  Functions: beginLayerDrag(), updateLayerDrag(), finishLayerDrag(), renderInspector()
  Related: #025

- [done] 029-source-link — Source Link (2026-09-23) — Owner: agent
  Type: feature
  Files: index.html, styles.css
  Functions: n/a
  Related: none

- [done] 030-resize-canvas — Resize Canvas Plane (2026-09-23) — Owner: agent
  Type: feature
  Files: src/model.js, src/canonical.js, src/app.js, index.html, tests/model.test.mjs, tests/canvas-resize.test.mjs, README.md
  Functions: resizeProjectCanvas(), applyCanvasSize(), CanonicalCompositor.rebuild(), maskPoint()
  Related: none

- [done] 031-straight-line — Straight Line Tool (2026-09-23) — Owner: agent
  Type: feature
  Files: src/app.js, src/canonical.js, styles.css, tests/canvas-resize.test.mjs, README.md
  Functions: pointerDown(), pointerMove(), pointerUp(), CanonicalCompositor.rebuild()
  Related: none

- [done] 032-view-names — View Names (2026-09-23) — Owner: agent
  Type: feature
  Files: index.html, src/app.js
  Functions: setView()
  Related: none

- [done] 026-view-menu-history-export — View Menu, Export, and Global History (2026-09-23) — Owner: agent
  Type: feature
  Stability: experimental
  Files: index.html, styles.css, src/app.js, src/model.js, src/history.js, tests/history.test.mjs, spec.md, README.md
  Functions: bindEvents(), setView(), exportCanvas(), scheduleSave(), restoreHistory(), persistMask()
  Related: #027, #028

- [done] 027-two-finger-pan — Two-Finger Pan (2026-09-23) — Owner: agent
  Type: feature
  Stability: experimental
  Files: src/input.js, src/app.js, tests/input.test.mjs, spec.md, README.md
  Functions: pointerMove(), beginPinchNavigation(), panAndZoomView()
  Related: #026

- [done] 028-guide-layers — Guide Layers (2026-09-23) — Owner: agent
  Type: feature
  Stability: experimental
  Files: src/model.js, src/canonical.js, src/app.js, index.html, tests/guides.test.mjs, spec.md, README.md
  Functions: createGuideLayer(), guidePositions(), CanonicalCompositor.rebuild(), renderInspector(), handleLayerTypeClick()
  Related: #026

<!--
Format:

- [status] NNN-short-slug — Title (YYYY-MM-DD) — Owner
  Type: feature | refactor | bugfix | research | docs | infra
  Stability: experimental | beta | stable
  Files: path1, path2
  Functions: f1(), f2()
  Related: #MMM
-->

- [done] 000-demo — Demo task (2026-02-12) — Owner: agent
  Type: docs
  Stability: stable
  Files: .tracking/000-demo.md
  Functions: n/a
  Related: none

- [done] 001-implement-overlay-app — Implement Painting Proportion Overlay App (2026-08-10) — Owner: agent
  Type: feature
  Stability: experimental
  Files: index.html, styles.css, README.md, src/*.js, src/cv-worker.js, tests/*.test.mjs, tests/fixtures/reference.svg
  Functions: createProject(), CanonicalCompositor.rebuild(), ProjectionRenderer.render(), detectCanvasQuad(), CanvasTracker.track(), rectifySource()
  Related: none

- [done] 002-layer-first-ui — Layer-First Workspace UI (2026-08-10) — Owner: agent
  Type: feature
  Stability: experimental
  Files: .tracking/002-layer-first-ui.md, .tracking/meta.md, index.html, styles.css, README.md, src/model.js, src/app.js, tests/model.test.mjs
  Functions: layerCollection(), moveLayer(), removeLayer(), renderInspector(), layerRows(), editLayer(), beginLayerDrag(), updateLayerDrag(), updateModeChip(), finishCurrentMode(), redetectCanvas()
  Related: #001

- [done] 003-zoom-canvas-navigation — Zoom-Only Canvas Navigation (2026-08-10) — Owner: agent
  Type: feature
  Stability: experimental
  Files: .tracking/003-zoom-canvas-navigation.md, .tracking/meta.md, README.md, src/input.js, src/app.js, styles.css, tests/input.test.mjs
  Functions: zoomFocusFromPointer(), zoomViewAt(), wheelZoom(), beginPinchNavigation(), cancelProvisionalInteraction(), applyCanvasView()
  Related: #001, #002

- [done] 004-reference-rectification-orientation — Reference Rectification Orientation (2026-08-10) — Owner: agent
  Type: bugfix
  Stability: experimental
  Files: .tracking/004-reference-rectification-orientation.md, .tracking/meta.md, src/cv.js
  Functions: rectifySource(), createRectificationProgram()
  Related: #001

- [done] 005-projection-corner-mapping — Projection Corner Mapping (2026-08-10) — Owner: agent
  Type: bugfix
  Stability: experimental
  Files: .tracking/005-projection-corner-mapping.md, .tracking/meta.md, src/renderer.js
  Functions: ProjectionRenderer.render(), projection fragment shader
  Related: #001, #004

  Type: refactor
  Stability: experimental
  Files: .tracking/006-compact-layer-panel.md, .tracking/meta.md, src/app.js, styles.css
  Functions: renderInspector()
  Related: #002

- [done] 007-rename-artalign — Rename App to ArtAlign (2026-08-11) — Owner: agent
  Type: docs
  Stability: experimental
  Files: .tracking/007-rename-artalign.md, index.html, README.md, package.json, src/store.js
  Functions: openDatabase()
  Related: none

- [done] 008-mobile-inputs-empty-state — Mobile Input and Empty State Fixes (2026-08-11) — Owner: agent
  Type: bugfix
  Stability: experimental
  Files: index.html, styles.css, src/app.js, src/model.js, tests/model.test.mjs
  Functions: createProject(), refresh(), handleLayerTypeClick()
  Related: #003, #002

- [done] 009-loupe-magnification — Reduce Loupe Magnification (2026-08-11) — Owner: agent
  Type: bugfix
  Stability: experimental
  Files: src/app.js
  Functions: drawLoupe()
  Related: #004

- [done] 010-empty-canvas-surface — White Empty Canvas Surface (2026-08-11) — Owner: agent
  Type: bugfix
  Stability: experimental
  Files: styles.css
  Functions: n/a
  Related: #008

- [done] 011-compact-project-modal — Compact Project Modal (2026-08-11) — Owner: agent
  Type: refactor
  Stability: experimental
  Files: styles.css
  Functions: n/a
  Related: #006

- [done] 012-empty-reference-button — Empty Reference Button Hit Target (2026-08-11) — Owner: agent
  Type: bugfix
  Stability: experimental
  Files: styles.css
  Functions: n/a
  Related: #008

- [done] 013-panel-scrollbar — Panel Scrollbar Gesture Target (2026-08-11) — Owner: agent
  Type: bugfix
  Stability: experimental
  Files: styles.css
  Functions: n/a
  Related: #006

- [done] 014-photo-swipe-panning — Photo Swipe Panning (2026-08-11) — Owner: agent
  Type: feature
  Stability: experimental
  Files: .tracking/014-photo-swipe-panning.md, src/input.js, src/app.js, tests/input.test.mjs
  Functions: panViewByPointer(), pointerDown(), pointerMove(), pointerUp()
  Related: #003

- [done] 015-cancel-create-project — Cancel Create Project Form (2026-08-11) — Owner: agent
  Type: bugfix
  Stability: experimental
  Files: .tracking/015-cancel-create-project.md, index.html, src/app.js
  Functions: bindEvents(), createProjectFromForm()
  Related: #011

- [done] 016-reference-transform-controls — Reference Transform Controls (2026-08-11) — Owner: agent
  Type: feature
  Stability: experimental
  Files: .tracking/016-reference-transform-controls.md, .tracking/meta.md, src/input.js, src/app.js, tests/input.test.mjs
  Functions: applyReferenceHandle(), pointerDown(), pointerMove(), pointerUp(), drawReferenceSelection()
  Related: #002, #014

- [done] 017-field-interaction-layer — Field Interaction Layer (2026-08-11) — Owner: agent
  Type: feature
  Stability: experimental
  Files: .tracking/017-field-interaction-layer.md, .tracking/meta.md, README.md, index.html, styles.css, src/input.js, src/app.js, tests/input.test.mjs
  Functions: relativePointer(), applyReferenceHandle(), pointerDown(), pointerMove(), drawInteraction()
  Related: #003, #014, #016

- [done] 018-loupe-viewport-position — Viewport-Anchored Loupe (2026-08-11) — Owner: agent
  Type: bugfix
  Stability: experimental
  Files: .tracking/018-loupe-viewport-position.md, .tracking/meta.md, index.html, styles.css
  Functions: drawLoupe()
  Related: #003, #017

- [done] 019-mode-chip-left — Move Mode Chip Left (2026-08-11) — Owner: agent
  Type: bugfix
  Stability: experimental
  Files: .tracking/019-mode-chip-left.md, .tracking/meta.md, styles.css
  Functions: n/a
  Related: #008

- [done] 020-off-canvas-pinch-handles — Off-Canvas Pinch Focus and Local Corner Handles (2026-08-11) — Owner: agent
  Type: bugfix
  Stability: experimental
  Files: .tracking/020-off-canvas-pinch-handles.md, src/input.js, src/app.js, tests/input.test.mjs
  Functions: zoomFocusFromPointer(), nearestCorner(), beginPinchNavigation(), pointerDown()
  Related: #003, #017

- [done] 021-opencv-runtime — OpenCV Runtime Integration (2026-08-11) — Owner: agent
  Type: bugfix
  Stability: experimental
  Files: .tracking/021-opencv-runtime.md, index.html, src/app.js, src/cv.js, src/cv-worker.js, tests/cv.test.mjs, README.md
  Functions: loadOpenCv(), detectCanvasQuad(), runCvWorker(), normalizeOpenCv(), CanvasTracker.initialize()
  Related: #001

- [done] 022-opencv-status-chip — OpenCV Status Chip (2026-08-11) — Owner: agent
  Type: feature
  Stability: experimental
  Files: .tracking/022-opencv-status-chip.md, index.html, styles.css, src/app.js, README.md
  Functions: setOpenCvIssue(), clearOpenCvIssue(), redetectCanvas(), trackLiveFrame(), redetectReference()
  Related: #021

- [done] 023-fixture-canvas-detection — Fixture Canvas Detection (2026-08-11) — Owner: agent
  Type: bugfix
  Stability: experimental
  Files: .tracking/023-fixture-canvas-detection.md, src/cv-worker.js, src/cv.js, tests/cv.test.mjs
  Functions: detectCanvasQuad(), detectInWorker(), scoreQuadCandidate()
  Related: #021, #022

- [done] 024-live-canvas-overlay — Live Canvas Overlay (2026-08-11) — Owner: agent
  Type: feature
  Stability: experimental
  Files: .tracking/024-live-canvas-overlay.md, src/app.js
  Functions: drawInteraction(), drawDetectedQuad(), trackLiveFrame()
  Related: #023

- [done] 025-slider-drag — Reliable Slider Dragging (2026-08-11) — Owner: agent
  Type: bugfix
  Stability: experimental
  Files: .tracking/025-slider-drag.md, src/app.js
  Functions: handleInspectorInput(), requestEditorPreview()
  Related: #024

---

## Status Legend

- planned — task defined but not started
- in-progress — currently executing (may be on stack)
- blocked — awaiting clarification/input
- done — fully implemented and verified

---

## Maintenance Checklist (Agent Reminder)

Before working:
- Read this file.
- Identify top of stack.
- Confirm status matches reality.

After working:
- Update Last updated timestamp.
- Update Files/Functions map.
- POP if complete.
- Ensure stack reflects reality.
