import { AssetCache, imageFromBlob } from "./assets.js";
import { CanonicalCompositor, layerSourcePoint, referenceBounds, referenceSourcePoint } from "./canonical.js?runtime=6";
import { CanvasTracker, fullyVisible, detectCanvasQuad, releaseLiveDetector, rectifySource, trackingScheduleDelay } from "./cv.js?runtime=7";
import { applyLinkedTransform, applyReferenceHandle, clampPoint, gestureFromPointers, nearestCorner, relativePointerSamples, panAndZoomView, panViewByPointer, relativePointer, zoomFocusFromPointer, zoomViewAt } from "./input.js?runtime=5";
import {
  ASPECT_PRESETS,
  BLEND_MODES,
  MODES,
  createCaptureLayer,
  createGuideLayer,
  createProject,
  createReferenceItem,
  createScribbleLayer,
  defaultQuad,
  layerCollection,
  makeId,
  moveLayer,
  removeLayer,
  resizeProjectCanvas,
  touchProject,
} from "./model.js";
import { ProjectionRenderer } from "./renderer.js?runtime=2";
import { ProjectHistory } from "./history.js?runtime=3";
import { Autosave } from "./autosave.js";
import { MemoryProjectStore, ProjectStore } from "./store.js";

const elements = Object.fromEntries([...document.querySelectorAll("[id]")].map((element) => [element.id, element]));
let store;
let assetCache;
let compositor;
let renderer;
let project = null;
let history = null;
let projects = [];
let view = "canonical";
let background = null;
let cameraStream = null;
let cameraRequest = 0;
let cameraZoom = null;
let liveRatio = 0;
let changingZoom = false;
let autosave;
let renderToken = 0;
let activeCorner = -1;
let activeStroke = null;
let handleStart = null;
let maskSession = null;
let brushCursor = null;
let previewFrame = 0;
let previewRunning = false;
let previewDirty = false;
let rectificationSession = null;
let canvasTracker = null;
let closeUpLost = false;
let trackingFrame = 0;
let trackingFrameKind = null;
let reacquireTimer = 0;
let canvasDetectionAbort = null;
let captureInProgress = false;
let editingLayerId = null;
let renamingLayerId = null;
let layerDrag = null;
let suppressInspectorClick = false;
let pinchStart = null;
let photoPanStart = null;
let suppressEditingUntilPointersClear = false;
let interactionRollback = null;
const linkedLayerIds = new Set();
const pointers = new Map();
const navigationPointers = new Map();
const drawSettings = { tool: "pen", colour: "#e8442e", width: 0.008 };
const maskSettings = { tool: "erase", width: 0.08, hardness: 0.75 };
const OVERLAY_OPACITY = 0.72;
const TRACKING_PROCESSING_LIMIT_MS = 250;
const MIN_DETECTION_CONFIDENCE = 0.2;

initialize().catch(showError);

async function initialize() {
  populatePresets();
  try {
    store = new ProjectStore();
    projects = await store.listProjects();
  } catch {
    elements.storageWarning.hidden = false;
    store = new MemoryProjectStore();
    projects = await store.listProjects();
  }
  try {
    renderer = new ProjectionRenderer(elements.projectionCanvas);
  } catch (error) {
    elements.trackingLabel.textContent = error.message;
  }
  bindEvents();
  renderProjectList();
}

function bindEvents() {
  elements.newProjectButton.addEventListener("click", () => elements.projectDialog.showModal());
  elements.projectForm.addEventListener("submit", (event) => createProjectFromForm(event).catch(showError));
  elements.cancelProjectButton.addEventListener("click", () => elements.projectDialog.close());
  elements.projectForm.elements.preset.addEventListener("change", applyPreset);
  elements.projectForm.elements.ratioWidth.addEventListener("input", markPresetCustom);
  elements.projectForm.elements.ratioHeight.addEventListener("input", markPresetCustom);
  elements.addReferenceButton.addEventListener("click", () => elements.referenceInput.click());
  elements.projectList.addEventListener("click", (event) => handleProjectListClick(event).catch(showError));
  elements.backButton.addEventListener("click", () => closeProject().catch(showError));
  elements.saveState.addEventListener("click", saveNow);
  elements.projectName.addEventListener("click", renameProject);
  elements.undoButton.addEventListener("click", () => restoreHistory("undo").catch(showError));
  elements.redoButton.addEventListener("click", () => restoreHistory("redo").catch(showError));
  elements.viewButton.addEventListener("click", () => setViewMenuOpen(elements.viewMenu.hidden));
  document.addEventListener("pointerdown", (event) => {
    if (!event.target.closest(".header-tools")) setViewMenuOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setViewMenuOpen(false);
  });
  elements.photoButton.addEventListener("click", () => togglePhotoView().catch(showError));
  elements.exitLiveButton.addEventListener("click", () => toggleLiveView().catch(showError));
  elements.liveFind.addEventListener("click", () => redetectCanvas().catch(showError));
  elements.liveCorners.addEventListener("click", () => editProjectionCorners().catch(showError));
  elements.liveCapture.addEventListener("click", () => capturePainting().catch(showError));
  elements.cameraVideo.addEventListener("resize", updateCameraFrame);
  new ResizeObserver(() => {
    if (view !== "live" || !cameraStream) return;
    updateCameraFrame();
    renderer?.render();
    drawInteraction();
  }).observe(elements.viewportPanel);
  elements.closeUpButton.addEventListener("click", () => toggleCloseUp().catch(showError));
  elements.cameraSelect.addEventListener("change", () => startCamera(elements.cameraSelect.value).catch(showError));
  elements.wideButton.addEventListener("click", () => toggleWideCamera().catch(showError));
  elements.liveButton.addEventListener("click", () => toggleLiveView().catch(showError));
  elements.exportButton.addEventListener("click", () => exportCanvas().catch(showError));
  elements.canvasSizeButton.addEventListener("click", openCanvasSizeDialog);
  elements.canvasSizeForm.addEventListener("submit", applyCanvasSize);
  elements.cancelCanvasSizeButton.addEventListener("click", () => elements.canvasSizeDialog.close());
  elements.finishModeButton.addEventListener("click", () => finishCurrentMode().catch(showError));
  elements.layersButton.addEventListener("click", toggleLayerPanel);
  elements.layerDialog.addEventListener("click", (event) => handleLayerTypeClick(event).catch(showError));
  elements.cancelLayerButton.addEventListener("click", () => elements.layerDialog.close());
  elements.referenceInput.addEventListener("change", (event) => importReferences(event).catch(showError));
  elements.photoInput.addEventListener("change", (event) => importPhoto(event).catch(showError));
  elements.inspector.addEventListener("click", (event) => handleInspectorClick(event).catch(showError));
  elements.inspector.addEventListener("input", handleInspectorInput);
  elements.inspector.addEventListener("change", handleInspectorChange);
  elements.inspector.addEventListener("keydown", handleInspectorKeyDown);
  elements.inspector.addEventListener("pointerdown", beginLayerDrag);
  elements.inspector.addEventListener("pointermove", updateLayerDrag);
  elements.inspector.addEventListener("pointerup", finishLayerDrag);
  elements.inspector.addEventListener("pointercancel", finishLayerDrag);
  elements.viewportPanel.addEventListener("pointerdown", pointerDown);
  elements.viewportPanel.addEventListener("pointermove", pointerMove);
  elements.viewportPanel.addEventListener("pointerup", pointerUp);
  elements.viewportPanel.addEventListener("pointercancel", pointerUp);
  elements.viewportPanel.addEventListener("pointerleave", pointerLeave);
  elements.viewportPanel.addEventListener("wheel", wheelZoom, { passive: false });
  window.addEventListener("resize", drawInteraction);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && project && !elements.workspaceView.inert) saveNow();
  });
}

function populatePresets() {
  elements.projectForm.elements.preset.innerHTML = ASPECT_PRESETS.map(
    (preset) => `<option value="${preset.id}">${preset.label}</option>`,
  ).join("");
}

function applyPreset(event) {
  const preset = ASPECT_PRESETS.find((candidate) => candidate.id === event.target.value);
  if (!preset || preset.id === "custom") return;
  elements.projectForm.elements.ratioWidth.value = roundedRatio(preset.width);
  elements.projectForm.elements.ratioHeight.value = roundedRatio(preset.height);
}

function markPresetCustom() {
  elements.projectForm.elements.preset.value = "custom";
}

async function createProjectFromForm(event) {
  event.preventDefault();
  const form = new FormData(elements.projectForm);
  const created = createProject({
    name: form.get("name"),
    ratioWidth: Number(form.get("ratioWidth")),
    ratioHeight: Number(form.get("ratioHeight")),
  });
  await store.saveProject(created);
  elements.projectDialog.close();
  await openProject(created.id);
}

function openCanvasSizeDialog() {
  setViewMenuOpen(false);
  elements.canvasSizeForm.elements.ratioWidth.value = project.canvas.ratioWidth;
  elements.canvasSizeForm.elements.ratioHeight.value = project.canvas.ratioHeight;
  elements.canvasSizeDialog.showModal();
}

async function applyCanvasSize(event) {
  event.preventDefault();
  const values = new FormData(elements.canvasSizeForm);
  try {
    if (resizeProjectCanvas(project, Number(values.get("ratioWidth")), Number(values.get("ratioHeight")))) {
      await setView(view);
      scheduleSave();
    }
    elements.canvasSizeDialog.close();
  } catch (error) {
    showError(error);
  }
}

function renderProjectList() {
  elements.projectList.innerHTML = projects.length ? projects.map((item) => `
    <article class="project-entry" data-project-id="${item.id}">
      <button class="delete-project" data-delete="${item.id}" aria-label="Delete ${escapeHtml(item.name)}">Delete</button>
      <strong>${escapeHtml(item.name)}</strong>
      <span>${item.canvas.ratioWidth.toFixed(2)} : ${item.canvas.ratioHeight.toFixed(2)} &middot; ${formatDate(item.updatedAt)}</span>
    </article>
  `).join("") : `<p class="empty-projects">No local projects yet. Start with the ratio of your physical canvas.</p>`;
}

async function handleProjectListClick(event) {
  const deleteId = event.target.closest("[data-delete]")?.dataset.delete;
  if (deleteId) {
    event.stopPropagation();
    if (confirm("Delete this project and its local images?")) {
      await store.deleteProject(deleteId);
      projects = await store.listProjects();
      renderProjectList();
    }
    return;
  }
  const id = event.target.closest("[data-project-id]")?.dataset.projectId;
  if (id) await openProject(id);
}

async function openProject(id) {
  const opened = await store.getProject(id);
  if (project) return;
  project = opened;
  if (!project) return;
  editingLayerId = null;
  closeLayerPanel();
  assetCache = new AssetCache(store);
  compositor = new CanonicalCompositor(assetCache);
  autosave = new Autosave(() => assetCache.save(project), reportSave);
  reportSave("saving");
  project.lastOpenedAt = new Date().toISOString();
  elements.projectsView.hidden = true;
  elements.workspaceView.hidden = false;
  elements.projectName.textContent = project.name;
  const savedView = project.workspaceView ?? (project.source.kind === "still" ? "photo" : "canonical");
  history = new ProjectHistory(project);
  await setView(savedView === "live" ? "canonical" : savedView);
  if (!isCurrent(opened)) return;
  if (project.mode === MODES.MASK) await beginMaskSession(selectedLayer());
  if (!isCurrent(opened)) return;
  updateHistoryButtons();
  await saveNow();
}

async function closeProject() {
  if (!project || elements.workspaceView.inert) return;
  elements.workspaceView.inert = true;
  cameraRequest++;
  canvasDetectionAbort?.abort();
  rectificationSession?.detectionAbort?.abort();
  try {
    if (!await saveNow()) return;
    projects = await store.listProjects();
  } finally {
    elements.workspaceView.inert = false;
  }
  stopCamera();
  closeLayerPanel();
  renderToken++;
  clearTimeout(layerDrag?.holdTimer);
  cancelAnimationFrame(layerDrag?.edgeFrame);
  layerDrag = null;
  autosave.cancelTimer();
  cancelAnimationFrame(previewFrame);
  previewFrame = 0;
  previewDirty = false;
  rectificationSession = null;
  maskSession = null;
  interactionRollback = null;
  cancelProvisionalInteraction();
  pointers.clear();
  navigationPointers.clear();
  linkedLayerIds.clear();
  pinchStart = photoPanStart = null;
  suppressEditingUntilPointersClear = false;
  renamingLayerId = null;
  background = null;
  renderer?.setBackground(null);
  renderer?.setOverlay(null);
  assetCache.close();
  compositor = null;
  project = null;
  history = null;
  elements.workspaceView.hidden = true;
  elements.projectsView.hidden = false;
  renderProjectList();
}

async function renameProject() {
  const name = prompt("Project name", project.name)?.trim();
  if (!name) return;
  project.name = name;
  elements.projectName.textContent = name;
  scheduleSave();
}

function isCurrent(owner) {
  return project === owner && !elements.workspaceView.inert;
}

async function importReferences(event) {
  const owner = project;
  const files = [...event.target.files];
  event.target.value = "";
  const items = [];
  for (const file of files) {
    const assetId = makeId("asset");
    const image = await imageFromBlob(file);
    const dimensions = imageDimensions(image);
    image.close?.();
    if (!isCurrent(owner)) return;
    await store.putAsset({ id: assetId, projectId: owner.id, blob: file, kind: "reference" });
    if (!isCurrent(owner)) return;
    items.push(createReferenceItem(assetId, dimensions, file.name.replace(/\.[^.]+$/, "")));
  }
  if (!items.length) return;
  project.referenceGroup.children.push(...items);
  project.activeLayerId = editingLayerId = items.at(-1).id;
  project.mode = MODES.COMPOSE_REFERENCE;
  const rendering = setView("canonical");
  scheduleSave();
  await rendering;
  if (isCurrent(owner)) openLayerPanel();
}

async function importPhoto(event) {
  const owner = project;
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  const assetId = makeId("asset");
  await store.putAsset({ id: assetId, projectId: owner.id, blob: file, kind: "photo" });
  if (!isCurrent(owner)) return;
  const image = await assetCache.get(assetId);
  if (!isCurrent(owner)) return;
  if (!image) throw new Error("Could not load photo");
  stopCamera();
  project.source = { kind: "still", assetId };
  background = image;
  project.mode = MODES.EDIT_CORNERS;
  const rendering = setView("photo");
  scheduleSave();
  await rendering;
  if (isCurrent(owner) && background === image && view === "photo") await redetectCanvas();
}

async function setView(nextView) {
  setViewMenuOpen(false);
  if (nextView !== view) {
    canvasDetectionAbort?.abort();
    canvasDetectionAbort = null;
  }
  if (nextView === "canonical") clearOpenCvIssue();
  if (nextView !== "live") {
    cameraRequest++;
    if (cameraStream) stopCamera();
  }
  view = nextView;
  elements.workspaceView.classList.toggle("live", view === "live");
  updateLiveControls();
  project.workspaceView = nextView;
  const canonical = view === "canonical";
  elements.editorCanvas.style.display = canonical ? "block" : "none";
  elements.projectionCanvas.style.display = canonical ? "none" : "block";
  if (canonical) {
    const dimensions = rectificationSession ? imageDimensions(rectificationSession.image) : project.canvas.resolution;
    elements.stage.style.setProperty("--stage-ratio", dimensions.width / dimensions.height);
    elements.trackingLabel.textContent = rectificationSession ? "Adjust the source image corners" : "Canonical canvas";
  } else {
    if (view === "photo" && !background && project.source.assetId) {
      const owner = project;
      const image = await assetCache.get(project.source.assetId);
      if (!isCurrent(owner) || view !== "photo") return;
      background = image;
    }
    const dimensions = imageDimensions(view === "live" ? elements.cameraVideo : background);
    const ratio = dimensions.width / dimensions.height || 1;
    liveRatio = view === "live" ? ratio : 0;
    elements.stage.style.setProperty("--stage-ratio", ratio);
    renderer?.setBackground(view === "live" ? null : background);
    const searching = view === "live" && project.projection.tracking === "searching";
    renderer?.setProjection(canvasTracker?.displayQuad ?? project.projection.quad, searching ? 0 : OVERLAY_OPACITY);
    elements.trackingLabel.textContent = project.projection.tracking === "tracking" ? "Tracking canvas" : "Manual corners";
  }
  elements.photoButton.classList.toggle("active", view === "photo");
  elements.liveButton.classList.toggle("active", view === "live");
  elements.photoButton.textContent = "Project onto photo";
  elements.liveButton.textContent = view === "live" ? "Return to canvas" : "Project onto video";
  applyCanvasView();
  await refresh();
}

function setViewMenuOpen(open) {
  elements.viewMenu.hidden = !open;
  elements.viewButton.setAttribute("aria-expanded", String(open));
}

async function exportCanvas() {
  setViewMenuOpen(false);
  const owner = project;
  const overlay = await new CanonicalCompositor(assetCache).rebuild(project);
  if (!isCurrent(owner)) return;
  const canvas = document.createElement("canvas");
  canvas.width = overlay.width;
  canvas.height = overlay.height;
  const context = canvas.getContext("2d");
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(overlay, 0, 0);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!isCurrent(owner)) return;
  if (!blob) throw new Error("Canvas image could not be created");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${project.name.trim().replace(/[^a-z0-9-]+/gi, "-").replace(/^-|-$/g, "") || "canvas"}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function refresh(rebuild = true, updateControls = true) {
  if (!project) return;
  const token = ++renderToken;
  const soloLayerId = project.mode === MODES.EYEDROPPER ? project.activeLayerId : null;
  const renderOptions = { soloLayerId, forceOpaqueId: soloLayerId };
  if (project.mode === MODES.MASK && maskSession) {
    renderOptions.maskOverrideId = maskSession.layerId;
    renderOptions.maskOverride = maskSession.canvas;
  }
  const overlay = rectificationSession
    ? compositor.canvas
    : rebuild ? await compositor.rebuild(project, renderOptions) : compositor.canvas;
  if (token !== renderToken) return;
  renderer?.setOverlay(overlay);
  renderer?.setProjection(canvasTracker?.displayQuad ?? project.projection.quad);
  if (view === "canonical") {
    const canvas = elements.editorCanvas;
    const dimensions = rectificationSession ? imageDimensions(rectificationSession.image) : project.canvas.resolution;
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(rectificationSession?.image ?? overlay, 0, 0, canvas.width, canvas.height);
  }
  elements.emptyHint.hidden = view === "live" || Boolean(rectificationSession) || project.referenceGroup.children.length > 0 || project.layers.some((layer) => layer.kind === "capture" || layer.kind === "guide" || layer.strokes?.length);
  updateModeChip();
  if (updateControls) renderInspector();
  drawInteraction();
}

function updateModeChip() {
  if (project.mode !== MODES.TRANSFORM && project.mode !== MODES.COMPOSE_REFERENCE) linkedLayerIds.clear();
  const canonicalView = view === "canonical" && project.mode === MODES.VIEW && !rectificationSession;
  const labels = {
    [MODES.VIEW]: "Canonical canvas",
    [MODES.COMPOSE_REFERENCE]: "Reference",
    [MODES.TRANSFORM]: selectedLayer()?.kind === "scribble" ? "Transform drawing" : "Transform layer",
    [MODES.EDIT_CORNERS]: "Edit corners",
    [MODES.DRAW]: "Drawing",
    [MODES.MASK]: "Mask",
    [MODES.EYEDROPPER]: "Eyedropper",
  };
  let label = labels[project.mode] ?? "Canvas";
  if (rectificationSession) label = "Rectify reference";
  else if (view === "photo") label = project.mode === MODES.EDIT_CORNERS ? "Photo corners" : "Photo";
  else if (view === "live") label = project.mode === MODES.EDIT_CORNERS ? "Live corners" : "Live";
  elements.modeLabel.textContent = label;
  elements.finishModeButton.hidden = canonicalView;
  elements.modeChip.classList.toggle("active", !canonicalView);
}

async function finishCurrentMode() {
  if (rectificationSession) return applyReferenceRectification();
  if (project.mode === MODES.COMPOSE_REFERENCE) project.activeLayerId = project.referenceGroup.id;
  if (project.mode === MODES.MASK) {
    maskSession = null;
    brushCursor = null;
  }
  editingLayerId = null;
  linkedLayerIds.clear();
  project.mode = MODES.VIEW;
  await setView("canonical");
  scheduleSave();
}

function renderInspector() {
  if (rectificationSession) {
    const layer = findLayer(rectificationSession.layerId);
    elements.inspector.innerHTML = `
      ${panelHeader(`Rectify ${layer?.name ?? "reference"}`)}
      <div class="layer-editor">
        ${editorHeading(layer?.name ?? "Reference", "rectification")}
        <p>Align the four handles with the physical print or page.</p>
        <button data-action="apply-reference-rectification" class="primary">Apply rectification</button>
        <div class="control-row"><button data-action="redetect-reference">Redetect</button><button data-action="cancel-reference-rectification">Cancel</button></div>
      </div>
    `;
    return;
  }
  const selected = selectedLayer();
  const common = selected ? `
    <label class="control inline-control"><span>Blend mode</span><select data-field="blendMode">${BLEND_MODES.map((mode) => `<option value="${mode}" ${mode === selected.blendMode ? "selected" : ""}>${titleCase(mode)}</option>`).join("")}</select></label>
  ` : "";
  const referenceControls = selected?.kind === "reference-item" ? `
    <div class="control-row four"><button data-action="fit">Fit</button><button data-action="centre">Centre</button><button data-action="reset">Reset</button><button data-action="flip" title="Flip horizontally">${selected.transform.flipX ? "Unflip" : "Flip"}</button></div>
    <button data-action="rectify-reference">Rectify</button>
  ` : "";
  const colourKeyControls = isRasterLayer(selected) ? `
    <h3>Colour key</h3>
    <label class="control"><span><input data-field="keyEnabled" type="checkbox" ${selected.colourKey.enabled ? "checked" : ""}> Enabled</span></label>
    <label class="control">Key colour<span class="colour-picker-row"><input data-field="keyColour" type="color" value="${rgbToHex(selected.colourKey.colour)}"><button data-action="eyedropper" class="mini-icon-button ${project.mode === MODES.EYEDROPPER ? "active" : ""}" title="Pick key colour" aria-label="Pick key colour"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m19 3 2 2-9.5 9.5-3-3zM14 6l4 4M8.5 11.5 4 16v4h4l4.5-4.5"/></svg></button></span></label>
    <label class="control">Tolerance<input data-field="keyTolerance" type="range" min="0" max="150" value="${selected.colourKey.tolerance}"></label>
    <label class="control">Softness<input data-field="keySoftness" type="range" min="1" max="150" value="${selected.colourKey.softness}"></label>
  ` : "";
  const referenceGroupControls = selected?.kind === "reference-group" ? `
    <button data-action="edit-reference">Edit reference items</button>
  ` : "";
  const maskControls = isRasterLayer(selected) ? `
    <h3>Mask</h3>
    <div class="control-row three"><button data-action="mask" class="${project.mode === MODES.MASK ? "primary" : ""}">Edit</button><button data-action="mask-erase" class="${maskSettings.tool === "erase" ? "primary" : ""}">Erase</button><button data-action="mask-restore" class="${maskSettings.tool === "restore" ? "primary" : ""}">Restore</button></div>
    <label class="control">Brush size<input data-field="maskWidth" type="range" min="0.01" max="0.3" step="0.01" value="${maskSettings.width}"></label>
    <label class="control">Hardness<input data-field="maskHardness" type="range" min="0.05" max="1" step="0.05" value="${maskSettings.hardness}"></label>
    <button data-action="mask-reset">Reset mask</button>
  ` : "";
  const scribbleControls = selected?.kind === "scribble" ? `
    <div class="control-row three drawing-tools">
      <button data-action="pen" class="${drawSettings.tool === "pen" ? "primary" : ""}" title="Pen" aria-label="Pen"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m4 20 4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10zM13.5 8l3 3"/></svg></button>
      <button data-action="line" class="${drawSettings.tool === "line" ? "primary" : ""}" title="Straight line" aria-label="Straight line"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 19 19 5"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/></svg></button>
      <button data-action="eraser" class="${drawSettings.tool === "eraser" ? "primary" : ""}" title="Eraser" aria-label="Eraser"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m7 20-4-4 11-11a2 2 0 0 1 3 0l4 4a2 2 0 0 1 4 0l-8 8zM7 20h14M10 9l7 7"/></svg></button>
    </div>
    <label class="control">Colour<input data-field="drawColour" type="color" value="${drawSettings.colour}"></label>
    <label class="control">Width<input data-field="drawWidth" type="range" min="0.002" max="0.05" step="0.002" value="${drawSettings.width}"></label>
    <button data-action="clear">Clear drawing</button>
  ` : "";
  const guideControls = selected?.kind === "guide" ? `
    <label class="control">Horizontal divisions<input data-field="horizontal" type="number" min="0" max="100" step="1" value="${selected.horizontal}"></label>
    <label class="control">Vertical divisions<input data-field="vertical" type="number" min="0" max="100" step="1" value="${selected.vertical}"></label>
    <label class="control">Colour<input data-field="guideColour" type="color" value="${selected.colour}"></label>
    <label class="control">Thickness<input data-field="thickness" type="range" min="0.0005" max="0.02" step="0.0005" value="${selected.thickness}"></label>
  ` : "";
  const projectionControls = view !== "canonical" ? `
    <h3>Canvas registration</h3>
    <div class="control-row"><button data-action="redetect">Redetect</button><button data-action="edit-corners">Edit corners</button></div>
    <button data-action="capture">${view === "photo" ? "Add photo as layer" : "Capture painting"}</button>
  ` : "";
  elements.inspector.innerHTML = `
    ${panelHeader("Layers", true)}
    <div class="layer-list">${layerRows()}</div>
    ${editingLayerId === selected?.id ? `<div class="layer-editor">${editorHeading(selected.name, selected.kind)}${common}${referenceControls}${referenceGroupControls}${colourKeyControls}${maskControls}${scribbleControls}${guideControls}${projectionControls}</div>` : projectionControls ? `<div class="layer-editor">${projectionControls}</div>` : ""}
  `;
}

function editorHeading(name, kind) {
  return `<div class="editor-heading"><strong>${escapeHtml(name)}</strong><div class="editor-heading-actions"><span>${titleCase(kind)}</span><button data-action="finish-mode" class="mini-icon-button panel-finish primary" title="Done" aria-label="Finish current mode"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12l4 4L19 6"/></svg></button></div></div>`;
}

function panelHeader(title, allowAdd = false) {
  return `<div class="layer-panel-header"><h2>${escapeHtml(title)}</h2><div>${allowAdd ? `<button data-action="add-layer" class="mini-icon-button" title="Add layer" aria-label="Add layer"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>` : ""}<button data-action="close-panel" class="mini-icon-button" title="Close layers" aria-label="Close layers"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div></div>`;
}

function layerRows() {
  const topLayers = [...project.layers].reverse().map((layer) => layerRow(layer)).join("");
  const references = [...project.referenceGroup.children].reverse().map((layer) => layerRow(layer, true)).join("");
  return `${topLayers}${layerRow(project.referenceGroup, false, true)}${references}`;
}

function layerRow(layer, nested = false, fixed = false) {
  const active = project.activeLayerId === layer.id;
  const editing = editingLayerId === layer.id;
  const renaming = renamingLayerId === layer.id;
  const percent = Math.round(layer.opacity * 100);
  const linking = project.mode === MODES.COMPOSE_REFERENCE || project.mode === MODES.TRANSFORM;
  const checked = layer.kind === "reference-group"
    ? layer.children.length > 0 && layer.children.every((child) => child.id === project.activeLayerId || linkedLayerIds.has(child.id))
    : layer.id === project.activeLayerId || linkedLayerIds.has(layer.id);
  const transformLabel = linking ? `${checked ? "Remove" : "Add"} ${escapeHtml(layer.name)} ${checked ? "from" : "to"} transform` : `Transform ${escapeHtml(layer.name)}`;
  return `
    <div class="layer-row ${active ? "active" : ""} ${editing ? "editing" : ""} ${nested ? "nested" : ""}" data-layer-id="${layer.id}" data-fixed="${fixed}" style="--layer-opacity:${percent}%">
      <button class="visibility mini-icon-button" data-visible="${layer.id}" title="${layer.visible ? "Hide" : "Show"} ${escapeHtml(layer.name)}" aria-label="${layer.visible ? "Hide" : "Show"} ${escapeHtml(layer.name)}"><svg aria-hidden="true" viewBox="0 0 24 24">${layer.visible ? `<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>` : `<path d="m3 3 18 18M10.6 6.2A11 11 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-2.1 2.8M6.7 6.7C3.6 8.6 2 12 2 12s3.5 6 10 6a10 10 0 0 0 4.2-.9"/>`}</svg></button>
      ${renaming ? `<input class="layer-rename-input" data-rename-input="${layer.id}" value="${escapeHtml(layer.name)}" aria-label="Layer name">` : `<button class="layer-name" data-select="${layer.id}"><strong>${escapeHtml(layer.name)}</strong><span>${percent}%</span></button>`}
      <button class="mini-icon-button transform-toggle ${linking && checked ? "selected" : ""}" data-action="transform-layer" data-layer-action-id="${layer.id}" title="${transformLabel}" aria-label="${transformLabel}" ${linking ? `aria-pressed="${checked}"` : ""} ${layer.kind === "reference-group" && !layer.children.length ? "disabled" : ""}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 9 2 12l3 3M9 5l3-3 3 3m4 4 3 3-3 3m-4 4-3 3-3-3M2 12h20M12 2v20"/></svg></button>
      <button class="mini-icon-button" data-action="rename-layer" data-layer-action-id="${layer.id}" title="${renaming ? "Save" : "Rename"} ${escapeHtml(layer.name)}" aria-label="${renaming ? "Save" : "Rename"} ${escapeHtml(layer.name)}"><svg aria-hidden="true" viewBox="0 0 24 24">${renaming ? `<path d="M5 12l4 4L19 6"/>` : `<path d="M4 20h16M14 4l6 6M5 17l2-6L16 2l6 6-9 9z"/>`}</svg></button>
      ${fixed ? `<span class="fixed-layer" title="Reference group"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3v18M5 8h14M5 16h14"/></svg></span>` : `<button class="mini-icon-button danger" data-action="delete-layer" data-layer-action-id="${layer.id}" title="Delete ${escapeHtml(layer.name)}" aria-label="Delete ${escapeHtml(layer.name)}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M7 7l1 14h8l1-14M10 11v6M14 11v6"/></svg></button>`}
    </div>
  `;
}

async function handleInspectorClick(event) {
  if (suppressInspectorClick) return;
  const selectId = event.target.closest("[data-select]")?.dataset.select;
  const visibleId = event.target.closest("[data-visible]")?.dataset.visible;
  if (selectId) return editLayer(selectId);
  if (visibleId) {
    const layer = findLayer(visibleId);
    layer.visible = !layer.visible;
    scheduleSave();
    await refresh();
    return;
  }
  const action = event.target.closest("[data-action]")?.dataset.action;
  if (!action) return;
  const actionLayerId = event.target.closest("[data-layer-action-id]")?.dataset.layerActionId;
  if (action === "close-panel") return closeLayerPanel();
  if (action === "add-layer") return elements.layerDialog.showModal();
  if (action === "finish-mode") return finishCurrentMode();
  if (action === "transform-layer") return project.mode === MODES.TRANSFORM || project.mode === MODES.COMPOSE_REFERENCE ? toggleTransformLink(actionLayerId) : transformLayer(actionLayerId);
  if (action === "rename-layer") return renameLayer(actionLayerId);
  if (action === "delete-layer") return deleteLayer(actionLayerId);
  if (action === "apply-reference-rectification") return applyReferenceRectification();
  if (action === "redetect-reference") return redetectReference();
  if (action === "cancel-reference-rectification") return finishReferenceRectification(false);
  if (action === "redetect") return redetectCanvas();
  if (action === "edit-corners") return editProjectionCorners();
  if (action === "capture") return capturePainting();
  const layer = selectedLayer();
  if (action === "rectify-reference") return beginReferenceRectification(layer);
  if (action === "edit-reference") {
    project.activeLayerId = project.referenceGroup.children[0]?.id ?? project.referenceGroup.id;
    project.mode = MODES.COMPOSE_REFERENCE;
    scheduleSave();
    return refresh();
  }
  if (action === "mask") return beginMaskSession(layer);
  if (action === "eyedropper") {
    project.mode = MODES.EYEDROPPER;
    scheduleSave();
    return refresh();
  }
  if (action === "mask-erase" || action === "mask-restore") {
    maskSettings.tool = action === "mask-erase" ? "erase" : "restore";
    if (project.mode !== MODES.MASK) await beginMaskSession(layer);
    renderInspector();
    return;
  }
  if (action === "mask-reset") return resetMask();
  if (action === "fit") layer.transform.scale = 1;
  if (action === "centre") Object.assign(layer.transform, { x: 0.5, y: 0.5 });
  if (action === "reset") Object.assign(layer.transform, { x: 0.5, y: 0.5, scale: 1, rotation: 0, flipX: false });
  if (action === "flip") layer.transform.flipX = !layer.transform.flipX;
  if (action === "pen" || action === "line" || action === "eraser") {
    drawSettings.tool = action;
    if (project.mode === MODES.TRANSFORM) {
      project.mode = MODES.DRAW;
      linkedLayerIds.clear();
    }
  }
  if (action === "clear") layer.strokes = [];
  scheduleSave();
  await refresh();
}

function handleInspectorInput(event) {
  const field = event.target.dataset.field;
  if (!field) return;
  const layer = selectedLayer();
  if (field === "opacity") layer.opacity = Number(event.target.value);
  if (field === "blendMode") layer.blendMode = event.target.value;
  if (field === "keyEnabled") layer.colourKey.enabled = event.target.checked;
  if (field === "keyColour") layer.colourKey.colour = hexToRgb(event.target.value);
  if (field === "keyTolerance") layer.colourKey.tolerance = Number(event.target.value);
  if (field === "keySoftness") layer.colourKey.softness = Number(event.target.value);
  if (field === "drawColour") drawSettings.colour = event.target.value;
  if (field === "drawWidth") drawSettings.width = Number(event.target.value);
  if (field === "maskWidth") maskSettings.width = Number(event.target.value);
  if (field === "maskHardness") maskSettings.hardness = Number(event.target.value);
  if (field === "horizontal" || field === "vertical") layer[field] = Math.max(0, Math.min(100, Math.trunc(Number(event.target.value) || 0)));
  if (field === "guideColour") layer.colour = event.target.value;
  if (field === "thickness") layer.thickness = Number(event.target.value);
  scheduleSave(`field:${field}`);
  requestEditorPreview();
}

function handleInspectorChange() {
  history?.endGroup();
}

function toggleTransformLink(layerId) {
  const layer = findLayer(layerId);
  const targets = layer?.kind === "reference-group" ? layer.children : layer ? [layer] : [];
  const selectedIds = new Set([project.activeLayerId, ...linkedLayerIds]);
  const checked = targets.length > 0 && targets.every((target) => selectedIds.has(target.id));
  for (const target of targets) {
    if (checked) selectedIds.delete(target.id);
    else selectedIds.add(target.id);
  }
  if (!selectedIds.size) {
    history?.endGroup();
    finishCurrentMode().catch(showError);
    return;
  }
  if (!selectedIds.has(project.activeLayerId)) {
    project.activeLayerId = selectedIds.values().next().value;
    editingLayerId = project.activeLayerId;
    project.mode = selectedLayer().kind === "reference-item" ? MODES.COMPOSE_REFERENCE : MODES.TRANSFORM;
    scheduleSave();
  }
  linkedLayerIds.clear();
  for (const id of selectedIds) {
    if (id !== project.activeLayerId) linkedLayerIds.add(id);
  }
  updateModeChip();
  renderInspector();
  drawInteraction();
  history?.endGroup();
}

function toggleLayerPanel() {
  if (elements.inspector.classList.contains("open")) closeLayerPanel();
  else openLayerPanel();
}

function openLayerPanel() {
  elements.inspector.classList.add("open");
  elements.inspector.removeAttribute("inert");
  elements.inspector.setAttribute("aria-hidden", "false");
  elements.layersButton.setAttribute("aria-expanded", "true");
  elements.layersButton.setAttribute("aria-label", "Close layers");
  renderInspector();
}

function closeLayerPanel() {
  elements.inspector.classList.remove("open");
  elements.inspector.setAttribute("inert", "");
  elements.inspector.setAttribute("aria-hidden", "true");
  elements.layersButton.setAttribute("aria-expanded", "false");
  elements.layersButton.setAttribute("aria-label", "Open layers");
}

async function handleLayerTypeClick(event) {
  const type = event.target.closest("[data-layer-type]")?.dataset.layerType;
  if (!type) return;
  elements.layerDialog.close();
  if (type === "reference") {
    elements.referenceInput.click();
    return;
  }
  if (type === "guide") {
    const number = project.layers.filter((layer) => layer.kind === "guide").length + 1;
    const guide = createGuideLayer(`Guides ${number}`);
    project.layers.push(guide);
    project.activeLayerId = guide.id;
    editingLayerId = guide.id;
    project.mode = MODES.VIEW;
    await setView("canonical");
    openLayerPanel();
    scheduleSave();
    return;
  }
  const number = project.layers.filter((layer) => layer.kind === "scribble").length + 1;
  const drawing = createScribbleLayer(`Drawing ${number}`);
  project.layers.push(drawing);
  project.activeLayerId = drawing.id;
  editingLayerId = drawing.id;
  project.mode = MODES.DRAW;
  await setView("canonical");
  openLayerPanel();
  scheduleSave();
}

async function editLayer(layerId) {
  const layer = findLayer(layerId);
  if (!layer) return;
  linkedLayerIds.clear();
  if (layer.kind === "reference-group") {
    const child = layer.children.at(-1);
    if (!child) {
      elements.layerDialog.showModal();
      return;
    }
    project.activeLayerId = child.id;
    editingLayerId = child.id;
    project.mode = MODES.COMPOSE_REFERENCE;
  } else {
    project.activeLayerId = layer.id;
    editingLayerId = layer.id;
    project.mode = layer.kind === "scribble" ? MODES.DRAW : layer.kind === "reference-item" ? MODES.COMPOSE_REFERENCE : MODES.VIEW;
  }
  await setView("canonical");
  scheduleSave();
}

async function transformLayer(layerId) {
  const layer = findLayer(layerId);
  if (!layer) return;
  const target = layer.kind === "reference-group" ? layer.children.at(-1) : layer;
  if (!target) return;
  linkedLayerIds.clear();
  if (layer.kind === "reference-group") {
    for (const child of layer.children) {
      if (child.id !== target.id) linkedLayerIds.add(child.id);
    }
  }
  project.activeLayerId = target.id;
  editingLayerId = target.id;
  project.mode = target.kind === "reference-item" ? MODES.COMPOSE_REFERENCE : MODES.TRANSFORM;
  await setView("canonical");
  scheduleSave();
}

function renameLayer(layerId) {
  const layer = findLayer(layerId);
  if (!layer) return;
  if (renamingLayerId === layerId) return commitLayerRename(layerId);
  renamingLayerId = layerId;
  renderInspector();
  const input = elements.inspector.querySelector(`[data-rename-input="${layerId}"]`);
  input?.focus();
  input?.select();
}

function commitLayerRename(layerId) {
  const layer = findLayer(layerId);
  const input = elements.inspector.querySelector(`[data-rename-input="${layerId}"]`);
  const name = input?.value.trim();
  renamingLayerId = null;
  if (!layer || !name) {
    renderInspector();
    return;
  }
  layer.name = name;
  scheduleSave();
  renderInspector();
}

function handleInspectorKeyDown(event) {
  const layerId = event.target.dataset.renameInput;
  if (!layerId) return;
  if (event.key === "Enter") {
    event.preventDefault();
    commitLayerRename(layerId);
  }
  if (event.key === "Escape") {
    renamingLayerId = null;
    renderInspector();
  }
}

async function deleteLayer(layerId) {
  const layer = findLayer(layerId);
  if (!layer || layer.kind === "reference-group" || !confirm(`Delete “${layer.name}”?`)) return;
  if (maskSession?.layerId === layer.id) maskSession = null;
  const removed = removeLayer(project, layerId);
  if (!removed) return;
  linkedLayerIds.delete(layerId);
  if (editingLayerId === layerId) editingLayerId = null;
  if (renamingLayerId === layerId) renamingLayerId = null;
  project.mode = MODES.VIEW;
  scheduleSave();
  await refresh();
}

function beginLayerDrag(event) {
  if (event.button !== 0 || event.target.closest(".mini-icon-button, input, select, label")) return;
  const row = event.target.closest("[data-layer-id]");
  const layer = findLayer(row?.dataset.layerId);
  if (!row || !layer) return;
  const collection = layerCollection(project, layer.id);
  layerDrag = {
    pointerId: event.pointerId,
    layerId: layer.id,
    selectId: event.target.closest("[data-select]")?.dataset.select,
    row,
    startX: event.clientX,
    startY: event.clientY,
    lastY: event.clientY,
    startScrollTop: elements.inspector.scrollTop,
    startIndex: collection?.indexOf(layer) ?? -1,
    originalOpacity: layer.opacity,
    rowHeight: Math.max(44, row.getBoundingClientRect().height + 4),
    direction: null,
    moved: false,
    changed: false,
  };
  if (collection) {
    layerDrag.holdTimer = setTimeout(() => {
      if (layerDrag?.pointerId !== event.pointerId || layerDrag.direction) return;
      layerDrag.direction = "reorder";
      layerDrag.row.classList.add("dragging");
    }, 300);
  }
  elements.inspector.setPointerCapture(event.pointerId);
}

function updateLayerDrag(event) {
  if (!layerDrag || event.pointerId !== layerDrag.pointerId) return;
  const deltaX = event.clientX - layerDrag.startX;
  const deltaY = event.clientY - layerDrag.startY;
  if (!layerDrag.direction && Math.max(Math.abs(deltaX), Math.abs(deltaY)) >= 8) {
    clearTimeout(layerDrag.holdTimer);
    layerDrag.direction = Math.abs(deltaX) >= Math.abs(deltaY) ? "opacity" : event.pointerType === "touch" ? "scroll" : "idle";
    layerDrag.moved = true;
  }
  if (layerDrag.direction === "scroll") elements.inspector.scrollTop -= event.clientY - layerDrag.lastY;
  layerDrag.lastY = event.clientY;
  if (layerDrag.direction === "opacity") {
    const layer = findLayer(layerDrag.layerId);
    layer.opacity = Math.max(0, Math.min(1, layerDrag.originalOpacity + deltaX / Math.max(160, layerDrag.row.clientWidth)));
    layerDrag.changed = layer.opacity !== layerDrag.originalOpacity;
    const percent = Math.round(layer.opacity * 100);
    layerDrag.row.style.setProperty("--layer-opacity", `${percent}%`);
    const value = layerDrag.row.querySelector(".layer-name span");
    if (value) value.textContent = `${percent}%`;
    requestEditorPreview();
  }
  if (layerDrag.direction === "reorder") {
    updateLayerReorder();
    if (Math.abs(deltaY) >= 8) updateLayerEdgeScroll();
  }
}

function updateLayerReorder() {
  const steps = Math.round((layerDrag.lastY - layerDrag.startY + elements.inspector.scrollTop - layerDrag.startScrollTop) / layerDrag.rowHeight);
  if (!moveLayer(project, layerDrag.layerId, layerDrag.startIndex - steps)) return;
  layerDrag.moved = true;
  layerDrag.changed = true;
  renderInspector();
  layerDrag.row = elements.inspector.querySelector(`[data-layer-id="${layerDrag.layerId}"]`);
  layerDrag.row.classList.add("dragging");
  requestEditorPreview();
}

function updateLayerEdgeScroll() {
  if (!layerDrag || layerDrag.direction !== "reorder") return;
  const inspector = elements.inspector;
  const bounds = inspector.getBoundingClientRect();
  const top = bounds.top + inspector.querySelector(".layer-panel-header").offsetHeight + 8;
  const bottom = bounds.bottom - 28;
  const edge = 36;
  const speed = layerDrag.lastY < top + edge ? -Math.min(12, (top + edge - layerDrag.lastY) / 3)
    : layerDrag.lastY > bottom - edge ? Math.min(12, (layerDrag.lastY - bottom + edge) / 3) : 0;
  if (!speed || layerDrag.edgeFrame) return;
  layerDrag.edgeFrame = requestAnimationFrame(() => {
    if (!layerDrag || layerDrag.direction !== "reorder") return;
    layerDrag.edgeFrame = 0;
    const list = inspector.querySelector(".layer-list");
    const maxScroll = Math.min(inspector.scrollHeight - inspector.clientHeight, list.offsetTop + list.offsetHeight - inspector.clientHeight + 24);
    const previous = inspector.scrollTop;
    inspector.scrollTop = Math.max(0, Math.min(maxScroll, previous + speed));
    if (inspector.scrollTop !== previous) {
      updateLayerReorder();
      updateLayerEdgeScroll();
    }
  });
}

function finishLayerDrag(event) {
  if (!layerDrag || event.pointerId !== layerDrag.pointerId) return;
  if (elements.inspector.hasPointerCapture(event.pointerId)) elements.inspector.releasePointerCapture(event.pointerId);
  clearTimeout(layerDrag.holdTimer);
  cancelAnimationFrame(layerDrag.edgeFrame);
  layerDrag.row.classList.remove("dragging");
  const moved = layerDrag.moved || layerDrag.direction === "reorder";
  const changed = layerDrag.changed;
  const selectId = layerDrag.selectId;
  layerDrag = null;
  if (!moved && !selectId) return;
  suppressInspectorClick = true;
  setTimeout(() => { suppressInspectorClick = false; }, 0);
  if (!moved) return editLayer(selectId).catch(showError);
  if (changed) {
    scheduleSave();
    refresh().catch(showError);
  }
}

async function togglePhotoView() {
  closeLayerPanel();
  if (view === "photo") return returnToCanvas();
  elements.photoInput.click();
}

async function editProjectionCorners() {
  if (view === "live" && (!cameraStream || changingZoom)) return;
  canvasDetectionAbort?.abort();
  if (view === "live") {
    stopLiveTracking();
    project.projection.tracking = "manual";
    closeUpLost = false;
    clearOpenCvIssue();
    updateLiveControls();
  }
  project.mode = MODES.EDIT_CORNERS;
  elements.trackingLabel.textContent = "Manual corners";
  renderer?.setProjection(project.projection.quad, OVERLAY_OPACITY);
  scheduleSave();
  return refresh(false);
}

// A device rotation can resize the viewport and the camera feed separately.
// Only a change of camera aspect invalidates the measured plane.
function updateCameraFrame() {
  const { videoWidth, videoHeight } = elements.cameraVideo;
  if (view !== "live" || !cameraStream || !liveRatio || !videoWidth || !videoHeight) return;
  const ratio = videoWidth / videoHeight;
  if (liveRatio === ratio) return;
  liveRatio = ratio;
  elements.stage.style.setProperty("--stage-ratio", ratio);
  if (canvasTracker?.closeUp) {
    trackingLost(new Error("Camera orientation changed"));
  } else if (!closeUpLost && !captureInProgress) {
    redetectCanvas().catch(showError);
  }
  renderer?.render();
  drawInteraction();
}

async function toggleLiveView() {
  closeLayerPanel();
  if (view === "live") return returnToCanvas();
  await startCamera();
}

async function returnToCanvas() {
  project.mode = MODES.VIEW;
  await setView("canonical");
  scheduleSave();
}

async function populateCameraMenu(stream, selectedId) {
  const track = stream.getVideoTracks()[0];
  if (!track) return;
  const settings = track.getSettings?.() ?? {};
  const currentId = settings.deviceId || selectedId;
  const select = elements.cameraSelect;
  select.replaceChildren(new Option(track.label || "Current camera", currentId || ""));
  select.disabled = true;
  // Some browsers expose a logical rear camera with a range of zoom
  // settings. Only offer a wider view if the track actually advertises one.
  let min;
  try {
    min = track.getCapabilities?.()?.zoom?.min;
  } catch {
    // Lens enumeration remains useful even without zoom capabilities.
  }
  if (track.applyConstraints && Number.isFinite(min) && Number.isFinite(settings.zoom) && min < settings.zoom) {
    cameraZoom = { track, min, initial: settings.zoom, wide: false };
    elements.wideButton.textContent = "Widest view";
    elements.wideButton.hidden = false;
  }

  // Request names only after permission. Device IDs stay in this live session.
  const devices = await navigator.mediaDevices.enumerateDevices?.();
  if (stream !== cameraStream || !devices) return;
  const cameras = devices.filter(d => d.kind === "videoinput" && d.deviceId);
  if (!cameras.length) return;
  if (cameras.some(d => d.deviceId === currentId)) select.replaceChildren();
  for (const [i, camera] of cameras.entries()) {
    select.add(new Option(camera.label || `Camera ${i + 1}`, camera.deviceId));
  }
  select.value = currentId || "";
  select.disabled = select.options.length < 2;
  updateLiveControls();
}

async function toggleWideCamera() {
  if (!cameraZoom || changingZoom || captureInProgress) return;
  const zoom = cameraZoom;
  const target = zoom.wide ? zoom.initial : zoom.min;
  setViewMenuOpen(false);
  changingZoom = true;
  canvasDetectionAbort?.abort();
  stopLiveTracking();
  closeUpLost = false;
  project.projection.tracking = "searching";
  renderer?.setProjection(project.projection.quad, 0);
  updateLiveControls();
  try {
    await zoom.track.applyConstraints({ advanced: [{ zoom: target }] });
    if (cameraZoom !== zoom) return;
    const actual = zoom.track.getSettings().zoom;
    if (!Number.isFinite(actual) || Math.abs(actual - target) > 0.01) throw new Error("The camera did not apply this zoom level.");
    zoom.wide = !zoom.wide;
    elements.wideButton.textContent = zoom.wide ? "Restore zoom" : "Widest view";
  } catch (error) {
    if (cameraZoom === zoom) showError(error);
  } finally {
    if (cameraZoom === zoom) {
      changingZoom = false;
      await redetectCanvas();
    }
  }
}

async function startCamera(deviceId, recovering = false) {
  if (!navigator.mediaDevices?.getUserMedia) return showError(new Error("Camera access is unavailable. Use Photo instead."));
  if (captureInProgress) return;
  setViewMenuOpen(false);
  const previous = cameraStream?.getVideoTracks()[0]?.getSettings?.().deviceId;
  stopCamera();
  const request = cameraRequest;
  const owner = project;
  if (view === "live") {
    project.projection.tracking = "searching";
    project.mode = MODES.VIEW;
    elements.trackingLabel.textContent = "Switching camera…";
    updateLiveControls();
    drawInteraction();
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: "environment" } }),
        width: { ideal: 1280, max: 1920 },
        height: { ideal: 720, max: 1080 },
      },
      audio: false,
    });
    if (cameraRequest !== request || !isCurrent(owner)) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    cameraStream = stream;
    elements.cameraVideo.srcObject = stream;
    await elements.cameraVideo.play();
    if (cameraRequest !== request || !isCurrent(owner)) {
      if (stream === cameraStream) stopCamera();
      return;
    }
    background = elements.cameraVideo;
    project.source = { kind: "live", assetId: null };
    project.projection.tracking = "searching";
    project.mode = MODES.EDIT_CORNERS;
    await setView("live");
    if (request !== cameraRequest || !isCurrent(owner)) return;
    populateCameraMenu(stream, deviceId).catch(error => console.warn("Camera choices unavailable", error));
    await redetectCanvas();
  } catch (error) {
    if (cameraRequest !== request) return;
    stopCamera();
    if (deviceId && previous && !recovering && isCurrent(owner)) {
      showError(new Error("Camera unavailable. Returning to the previous camera."));
      return startCamera(previous, true);
    }
    if (view === "live" && isCurrent(owner)) await returnToCanvas();
    showError(new Error(`Camera could not start: ${error.message}`));
  }
}

function updateLiveControls() {
  const button = elements.closeUpButton;
  elements.cameraControls.hidden = view !== "live";
  if (view !== "live") return;
  const busy = !cameraStream || changingZoom;
  const manual = project.projection.tracking === "manual";
  const searching = project.projection.tracking === "searching";
  elements.liveFind.disabled = busy;
  elements.liveCorners.disabled = busy;
  elements.liveCorners.setAttribute("aria-pressed", String(manual));
  elements.liveCapture.disabled = busy || searching || captureInProgress;
  const state = busy ? "Switching" : closeUpLost ? "Lost" : manual ? "Manual" : searching ? "Searching" : "Tracking";
  elements.cameraStatus.textContent = " · " + state;
  const active = Boolean(canvasTracker?.closeUp);
  button.setAttribute("aria-pressed", String(active));
  elements.closeUpLabel.textContent = closeUpLost ? "Find canvas" : active ? "End close-up" : "Close-up";
  button.disabled = !cameraStream || (!closeUpLost && !canvasTracker && project.projection.tracking !== "manual");
  button.title = active || closeUpLost ? "Show the full painting to redetect" : "Confirm the four corners before moving closer";
  updateModeChip();
}

async function toggleCloseUp() {
  if (!cameraStream || view !== "live") return;
  closeLayerPanel();
  if (canvasTracker?.closeUp || closeUpLost) return redetectCanvas();

  // Confirm the latest measured plane, or the user's hand-adjusted corners.
  // Both modes must use the same instant when changing sample resolution.
  const frame = freezeVideoFrame(elements.cameraVideo);
  if (canvasTracker) {
    try {
      if (canvasTracker.track(frame).confidence < 0.35) return trackingLost(new Error("Lost the canvas during confirmation"));
    } catch (error) {
      return trackingLost(error);
    }
  }
  const quad = canvasTracker?.rawQuad ?? project.projection.quad;
  if (!fullyVisible(quad)) {
    setOpenCvIssue("Show all four corners first");
    return;
  }
  const controller = new AbortController();
  canvasDetectionAbort?.abort();
  canvasDetectionAbort = controller;
  stopLiveTracking();
  project.mode = MODES.VIEW;
  project.projection.tracking = "searching";
  updateLiveControls();
  try {
    await startLiveTracking(frame, quad, controller.signal, true);
    if (controller.signal.aborted) return;
    project.projection.tracking = "tracking";
    renderer?.setProjection(quad, OVERLAY_OPACITY);
    clearOpenCvIssue();
    updateLiveControls();
    drawInteraction();
  } catch (error) {
    if (controller.signal.aborted) return;
    project.mode = MODES.EDIT_CORNERS;
    project.projection.tracking = "manual";
    reportOpenCvIssue("Close-up unavailable · check corners and detail", error);
    updateLiveControls();
    drawInteraction();
  } finally {
    if (canvasDetectionAbort === controller) canvasDetectionAbort = null;
  }
}

async function redetectCanvas() {
  if (view === "live" && (!cameraStream || changingZoom)) return;
  const source = view === "live" ? elements.cameraVideo : background;
  if (!source) return;
  canvasDetectionAbort?.abort();
  const detectionView = view;
  const detectionAbort = new AbortController();
  canvasDetectionAbort = detectionAbort;
  if (view === "live") stopLiveTracking();
  closeUpLost = false;
  project.mode = MODES.EDIT_CORNERS;
  project.projection.tracking = "searching";
  project.projection.confidence = 0;
  updateLiveControls();
  elements.trackingLabel.textContent = "Searching for canvas...";
  renderer?.setProjection(project.projection.quad, view === "live" ? 0 : OVERLAY_OPACITY);
  let detectionAccepted = false;
  try {
    const result = await detectCanvasQuad(source, project.canvas.ratioWidth / project.canvas.ratioHeight, 480, {
      signal: detectionAbort.signal,
      forTracking: detectionView === "live",
    });
    if (view !== detectionView || detectionAbort.signal.aborted) return;
    if (!result) throw new Error("No plausible canvas found");
    const confidence = Number(result.confidence);
    const confidencePercent = Number.isFinite(confidence)
      ? Math.round(Math.min(1, Math.max(0, confidence)) * 100)
      : 0;
    if (!Number.isFinite(confidence) || confidence < MIN_DETECTION_CONFIDENCE) {
      throw new Error(`Canvas candidate was too weak (${confidencePercent}% confidence)`);
    }
    detectionAccepted = true;
    project.projection.quad = result.quad;
    project.projection.confidence = confidence;
    project.projection.tracking = view === "live" ? "tracking" : "detected";
    project.mode = view === "live" ? MODES.VIEW : MODES.EDIT_CORNERS;
    elements.trackingLabel.textContent = view === "live" ? "Tracking canvas" : `Canvas detected · ${confidencePercent}%`;
    clearOpenCvIssue();
    renderer?.setProjection(result.quad, OVERLAY_OPACITY);
    drawInteraction();
    scheduleSave();
    if (view === "live") await startLiveTracking(result.frame, result.quad, detectionAbort.signal);
  } catch (error) {
    if (error.name === "AbortError" || detectionAbort.signal.aborted || view !== detectionView) return;
    project.projection.tracking = view === "live" ? "searching" : "manual";
    project.projection.confidence = 0;
    const noUsableCanvas = error.message.includes("No plausible canvas") || error.message.includes("Canvas candidate was too weak");
    const trackingSetupFailure = view === "live" && detectionAccepted;
    reportOpenCvIssue(
      trackingSetupFailure
        ? "Tracking setup failed · hold camera steady"
        : noUsableCanvas
          ? view === "live" ? "No usable canvas · hold camera steady" : "No usable canvas · adjust corners"
          : view === "live" ? "Detection failed · searching again" : "Detection failed · adjust corners",
      error,
    );
    const recoveryHint = trackingSetupFailure
      ? "Adjust corners or Redetect."
      : view === "live" ? "Searching again." : "Adjust corners manually.";
    elements.trackingLabel.textContent = error.message.includes("manually") ? error.message : `${error.message}. ${recoveryHint}`;
    renderer?.setProjection(project.projection.quad, view === "live" ? 0 : OVERLAY_OPACITY);
    drawInteraction();
    if (view === "live") scheduleReacquisition();
  } finally {
    if (canvasDetectionAbort === detectionAbort) {
      canvasDetectionAbort = null;
      updateLiveControls();
    }
  }
}

async function startLiveTracking(source, quad, signal, closeUp = false) {
  const tracker = new CanvasTracker({ closeUp });
  try {
    const featureCount = await tracker.initialize(source, quad);
    if (signal.aborted) return;
    if (featureCount < (closeUp ? 12 : 8)) throw new Error("Not enough image detail to track the canvas");
    canvasTracker = tracker;
    queueTrackingFrame();
  } finally {
    if (canvasTracker !== tracker) tracker.dispose();
  }
}

function queueTrackingFrame(delay = 0) {
  if (!canvasTracker || view !== "live" || !cameraStream) return;
  if (delay > 0) {
    trackingFrameKind = "timeout";
    trackingFrame = setTimeout(() => {
      trackingFrame = 0;
      queueTrackingFrame();
    }, delay);
    return;
  }
  if (typeof elements.cameraVideo.requestVideoFrameCallback === "function") {
    trackingFrameKind = "video";
    trackingFrame = elements.cameraVideo.requestVideoFrameCallback(trackLiveFrame);
  } else {
    trackingFrameKind = "animation";
    trackingFrame = requestAnimationFrame(trackLiveFrame);
  }
}

function trackLiveFrame() {
  trackingFrame = 0;
  if (!canvasTracker || view !== "live" || !cameraStream) return;
  const startedAt = performance.now();
  try {
    const result = canvasTracker.track(elements.cameraVideo);
    const processingMs = performance.now() - startedAt;
    if (processingMs > TRACKING_PROCESSING_LIMIT_MS) {
      project.projection.tracking = "manual";
      project.projection.confidence = 0;
      project.mode = MODES.EDIT_CORNERS;
      stopLiveTracking();
      updateLiveControls();
      renderer?.setProjection(project.projection.quad, OVERLAY_OPACITY);
      elements.trackingLabel.textContent = "Tracking paused to keep this device responsive. Adjust corners or Redetect.";
      reportOpenCvIssue("Tracking paused · device is busy", new Error(`OpenCV tracking took ${Math.round(processingMs)}ms`));
      drawInteraction();
      return;
    }
    project.projection.confidence = result.confidence;
    if (result.confidence >= 0.35) {
      if (fullyVisible(result.quad)) project.projection.quad = result.quad;
      project.projection.tracking = "tracking";
      const opacity = OVERLAY_OPACITY * Math.min(1, result.confidence / 0.65);
      renderer?.setProjection(result.quad, opacity);
      elements.trackingLabel.textContent = `${canvasTracker.closeUp ? "Tracking close-up" : "Tracking canvas"} ${Math.round(result.confidence * 100)}%`;
      clearOpenCvIssue();
      drawInteraction();
      queueTrackingFrame(trackingScheduleDelay(processingMs));
      return;
    }
    trackingLost(new Error(`Only ${result.trackedFeatures} features remained`));
  } catch (error) {
    trackingLost(error);
  }
}

function trackingLost(error) {
  closeUpLost = canvasTracker?.closeUp ?? false;
  project.projection.tracking = "searching";
  project.projection.confidence = 0;
  renderer?.setProjection(project.projection.quad, 0);
  stopLiveTracking();
  const message = closeUpLost ? "Pull back and tap Find canvas" : "Tracking lost · hold camera steady";
  elements.trackingLabel.textContent = message;
  reportOpenCvIssue(message, error);
  updateLiveControls();
  drawInteraction();
  // A rectangle inside the painting is not a valid replacement for it.
  if (!closeUpLost) scheduleReacquisition();
}

function scheduleReacquisition() {
  clearTimeout(reacquireTimer);
  if (view !== "live" || !cameraStream) return;
  reacquireTimer = setTimeout(() => {
    reacquireTimer = 0;
    redetectCanvas();
  }, 400);
}

function stopLiveTracking() {
  clearTimeout(reacquireTimer);
  reacquireTimer = 0;
  if (trackingFrame) {
    if (trackingFrameKind === "video" && typeof elements.cameraVideo.cancelVideoFrameCallback === "function") {
      elements.cameraVideo.cancelVideoFrameCallback(trackingFrame);
    } else if (trackingFrameKind === "timeout") {
      clearTimeout(trackingFrame);
    } else {
      cancelAnimationFrame(trackingFrame);
    }
  }
  trackingFrame = 0;
  trackingFrameKind = null;
  canvasTracker?.dispose();
  canvasTracker = null;
}

async function capturePainting() {
  if (captureInProgress) return;
  if (view === "live" && (project.projection.tracking === "searching" ||
      (canvasTracker && !fullyVisible(canvasTracker.rawQuad)))) {
    alert("Show the whole painting and confirm its corners before capturing.");
    return;
  }
  const owner = project;
  const sourceView = view;
  const source = sourceView === "live" ? freezeVideoFrame(elements.cameraVideo) : background;
  if (!source) return;
  captureInProgress = true;
  canvasDetectionAbort?.abort();
  elements.trackingLabel.textContent = "Rectifying capture...";
  try {
    const { width, height } = project.canvas.resolution;
    const quad = sourceView === "live" && canvasTracker ? canvasTracker.rawQuad : project.projection.quad;
    const blob = await rectifySource(source, quad, width, height);
    if (!isCurrent(owner) || view !== sourceView) return;
    const assetId = makeId("asset");
    await store.putAsset({ id: assetId, projectId: owner.id, blob, kind: "capture" });
    if (!isCurrent(owner) || view !== sourceView) return;
    const layerPrefix = sourceView === "photo" ? "Photo" : "Capture";
    const captureNumber = project.layers.filter((layer) => layer.kind === "capture" && layer.name.startsWith(layerPrefix)).length + 1;
    const capture = createCaptureLayer(assetId, `${layerPrefix} ${String(captureNumber).padStart(2, "0")}`, { width, height });
    project.layers.push(capture);
    project.activeLayerId = capture.id;
    stopCamera();
    project.mode = MODES.VIEW;
    await setView("canonical");
    if (isCurrent(owner)) await saveNow();
  } catch (error) {
    showError(new Error(`Capture could not be rectified: ${error.message}`));
  } finally {
    captureInProgress = false;
  }
}

async function beginReferenceRectification(layer) {
  if (layer?.kind !== "reference-item") return;
  const sourceAssetId = layer.sourceAssetId ?? layer.assetId;
  layer.sourceAssetId = sourceAssetId;
  const image = await assetCache.get(sourceAssetId);
  if (!project || layer !== selectedLayer()) return;
  if (!image) return showError(new Error("The original reference image is unavailable"));
  rectificationSession = { layerId: layer.id, image, quad: defaultQuad() };
  project.mode = MODES.EDIT_CORNERS;
  await setView("canonical");
  await redetectReference();
}

async function redetectReference() {
  if (!rectificationSession) return;
  rectificationSession.detectionAbort?.abort();
  const session = rectificationSession;
  session.detectionAbort = new AbortController();
  elements.trackingLabel.textContent = "Finding source image corners...";
  try {
    const aspect = project.canvas.ratioWidth / project.canvas.ratioHeight;
    const result = await detectCanvasQuad(session.image, aspect, 480, { signal: session.detectionAbort.signal });
    if (rectificationSession !== session) return;
    if (!result) throw new Error("No plausible rectangle found");
    session.quad = result.quad;
    elements.trackingLabel.textContent = "Source image detected. Adjust if needed.";
    clearOpenCvIssue();
  } catch (error) {
    if (error.name === "AbortError" || rectificationSession !== session) return;
    reportOpenCvIssue("Reference detection failed · adjust corners", error);
    elements.trackingLabel.textContent = error.message.includes("manually") ? error.message : `${error.message}. Adjust corners manually.`;
  }
  await refresh(false);
}

async function applyReferenceRectification() {
  if (!rectificationSession) return;
  const owner = project;
  const session = rectificationSession;
  const layer = findLayer(session.layerId);
  if (!layer) return finishReferenceRectification(false);
  elements.trackingLabel.textContent = "Rectifying reference...";
  try {
    const { width, height } = project.canvas.resolution;
    const blob = await rectifySource(rectificationSession.image, rectificationSession.quad, width, height);
    if (!isCurrent(owner) || session !== rectificationSession) return;
    const assetId = makeId("asset");
    await store.putAsset({ id: assetId, projectId: owner.id, blob, kind: "rectified-reference" });
    if (!isCurrent(owner) || session !== rectificationSession) return;
    layer.maskAssetId = null;
    layer.assetId = assetId;
    layer.dimensions = { width, height };
    rectificationSession = null;
    project.mode = MODES.COMPOSE_REFERENCE;
    await setView("canonical");
    if (isCurrent(owner)) await saveNow();
  } catch (error) {
    showError(new Error(`Reference could not be rectified: ${error.message}`));
  }
}

async function finishReferenceRectification(save) {
  rectificationSession?.detectionAbort?.abort();
  rectificationSession = null;
  project.mode = MODES.COMPOSE_REFERENCE;
  await setView("canonical");
  if (save) scheduleSave();
}

function freezeVideoFrame(video) {
  const { width, height } = imageDimensions(video);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d").drawImage(video, 0, 0, width, height);
  return canvas;
}

function stopCamera() {
  closeUpLost = false;
  cameraZoom = null;
  changingZoom = false;
  liveRatio = 0;
  elements.cameraControls.hidden = true;
  elements.wideButton.hidden = true;
  elements.cameraSelect.replaceChildren();
  canvasDetectionAbort?.abort();
  releaseLiveDetector();
  cameraRequest++;
  stopLiveTracking();
  cameraStream?.getTracks().forEach((track) => track.stop());
  cameraStream = null;
  elements.cameraVideo.srcObject = null;
}

function pointerDown(event) {
  if (!project || event.target.closest("button, input, select, textarea")) return;
  elements.viewportPanel.setPointerCapture(event.pointerId);
  const rawPoint = relativePointer(event, elements.stage);
  const point = clampPoint(rawPoint);
  pointers.set(event.pointerId, rawPoint);
  navigationPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (navigationPointers.size === 2) {
    if (view === "live") {
      cancelProvisionalInteraction();
      suppressEditingUntilPointersClear = true;
      return;
    }
    beginPinchNavigation();
    return;
  }
  if (view === "photo" && project.mode !== MODES.EDIT_CORNERS) {
    photoPanStart = { view: { ...project.view }, pointer: { x: event.clientX, y: event.clientY } };
    return;
  }
  if (suppressEditingUntilPointersClear) return;
  if (project.mode === MODES.EDIT_CORNERS && view === "canonical" && rectificationSession) {
    activeCorner = nearestCorner(rawPoint, rectificationSession.quad, 0.12);
    if (activeCorner >= 0) {
      interactionRollback = { type: "corner", quad: rectificationSession.quad, index: activeCorner, point: { ...rectificationSession.quad[activeCorner] } };
      rectificationSession.quad[activeCorner] = point;
    }
  }
  if (project.mode === MODES.EDIT_CORNERS && view !== "canonical") {
    activeCorner = nearestCorner(rawPoint, project.projection.quad, 0.12);
    if (activeCorner >= 0) {
      interactionRollback = { type: "corner", quad: project.projection.quad, index: activeCorner, point: { ...project.projection.quad[activeCorner] } };
      canvasDetectionAbort?.abort();
      canvasDetectionAbort = null;
      clearTimeout(reacquireTimer);
      reacquireTimer = 0;
      project.projection.tracking = "manual";
      updateLiveControls();
      updateCorner(point);
      renderer?.setProjection(project.projection.quad, OVERLAY_OPACITY);
      elements.trackingLabel.textContent = "Manual corners";
    }
  }
  if (project.mode === MODES.DRAW && view === "canonical") {
    const layer = selectedLayer();
    if (layer?.kind !== "scribble") return;
    interactionRollback = { type: "stroke", layer };
    const sourcePoint = layerSourcePoint(layer, rawPoint, elements.stage.clientWidth, elements.stage.clientHeight);
    activeStroke = { tool: drawSettings.tool, colour: drawSettings.colour, width: drawSettings.width, opacity: 1, points: drawSettings.tool === "line" ? [sourcePoint, { ...sourcePoint }] : [sourcePoint] };
    layer.strokes.push(activeStroke);
  }
  if (project.mode === MODES.MASK && view === "canonical" && maskSession) {
    brushCursor = point;
    const imageData = maskSession.context.getImageData(0, 0, maskSession.canvas.width, maskSession.canvas.height);
    interactionRollback = { type: "mask", imageData };
    maskSession.lastPoint = maskPoint(point, selectedLayer());
    paintMaskPoint(maskSession.lastPoint);
    requestEditorPreview();
  }
  if (project.mode === MODES.EYEDROPPER && view === "canonical" && isRasterLayer(selectedLayer())) {
    pickLayerColour(point).catch(showError);
  }
  if ((project.mode === MODES.COMPOSE_REFERENCE && selectedLayer()?.kind === "reference-item")
    || (project.mode === MODES.TRANSFORM && ["scribble", "capture", "guide"].includes(selectedLayer()?.kind))) {
    const layer = selectedLayer();
    const stageBounds = elements.stage.getBoundingClientRect();
    const selection = selectionItem(layer, stageBounds.width, stageBounds.height);
    const handle = referenceHandleAt(rawPoint, selection, stageBounds.width, stageBounds.height);
    const sourcePoint = layer.kind === "reference-item"
      ? referenceSourcePoint(layer, rawPoint, stageBounds.width, stageBounds.height)
      : layerSourcePoint(layer, rawPoint, stageBounds.width, stageBounds.height);
    if (handle || insideUnit(sourcePoint)) {
      const originals = [layer, ...[...linkedLayerIds].map(findLayer).filter((target) => target && target.id !== layer.id)]
        .map((target) => ({ layer: target, transform: target.transform ? { ...target.transform } : null }));
      interactionRollback = { type: "layers", originals };
      handleStart = { transform: selection.transform, point: rawPoint, handle: handle ?? "translate", originals };
      return;
    }
  }
}

function pointerMove(event) {
  if (navigationPointers.has(event.pointerId)) navigationPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  if (view !== "live" && pinchStart && navigationPointers.size >= 2) {
    const gesture = gestureFromPointers(navigationPointers);
    project.view = panAndZoomView(pinchStart.view, pinchStart.gesture, gesture, pinchStart.focus, {
      width: elements.stage.clientWidth, height: elements.stage.clientHeight,
    });
    applyCanvasView();
    drawInteraction();
    return;
  }
  if (view === "photo" && photoPanStart && navigationPointers.size === 1) {
    project.view = panViewByPointer(
      photoPanStart.view,
      photoPanStart.pointer,
      { x: event.clientX, y: event.clientY },
      { width: elements.stage.clientWidth, height: elements.stage.clientHeight },
    );
    applyCanvasView();
    drawInteraction();
    return;
  }
  if (suppressEditingUntilPointersClear) return;
  const rawPoint = relativePointer(event, elements.stage);
  const rawSamples = relativePointerSamples(event, elements.stage);
  const samples = rawSamples.map(clampPoint);
  const point = samples.at(-1);
  if (project?.mode === MODES.MASK && view === "canonical") {
    brushCursor = point;
    drawInteraction();
  }
  if (!pointers.has(event.pointerId)) return;
  pointers.set(event.pointerId, rawPoint);
  if (activeCorner >= 0) {
    if (rectificationSession) rectificationSession.quad[activeCorner] = point;
    else updateCorner(point);
    drawLoupe(point);
    if (!rectificationSession) renderer?.setProjection(project.projection.quad, OVERLAY_OPACITY);
    drawInteraction();
  }
  if (activeStroke) {
    const layer = selectedLayer();
    const toSource = (sample) => layerSourcePoint(layer, sample, elements.stage.clientWidth, elements.stage.clientHeight);
    if (activeStroke.tool === "line") activeStroke.points[1] = toSource(rawSamples.at(-1));
    else for (const sample of rawSamples) appendDistinctPoint(activeStroke.points, toSource(sample));
    requestEditorPreview();
  }
  if (project.mode === MODES.MASK && maskSession?.lastPoint) {
    const layer = selectedLayer();
    for (const sample of samples) {
      const nextPoint = maskPoint(sample, layer);
      paintMaskLine(maskSession.lastPoint, nextPoint);
      maskSession.lastPoint = nextPoint;
    }
    requestEditorPreview();
  }
  if (handleStart) {
    const bounds = elements.stage.getBoundingClientRect();
    const next = applyReferenceHandle(handleStart.transform, handleStart.point, rawPoint, handleStart.handle, bounds);
    for (const { layer, transform } of handleStart.originals) {
      layer.transform = layer.id === project.activeLayerId ? next : applyLinkedTransform(transform ?? { x: 0.5, y: 0.5, scale: 1, rotation: 0 }, handleStart.transform, next, bounds);
    }
    requestEditorPreview();
    drawInteraction();
  }
}

function pointerUp(event) {
  if (!pointers.has(event.pointerId)) return;
  pointers.delete(event.pointerId);
  navigationPointers.delete(event.pointerId);
  photoPanStart = null;
  elements.loupe.hidden = true;
  if (suppressEditingUntilPointersClear) {
    pinchStart = null;
    if (!pointers.size) {
      suppressEditingUntilPointersClear = false;
      scheduleSave();
    }
    drawInteraction();
    return;
  }
  handleStart = null;
  if (activeStroke?.tool === "line") {
    if (event.type === "pointercancel") cancelProvisionalInteraction();
    else {
      activeStroke.points[1] = layerSourcePoint(selectedLayer(), relativePointer(event, elements.stage), elements.stage.clientWidth, elements.stage.clientHeight);
      if (activeStroke.points[0].x === activeStroke.points[1].x && activeStroke.points[0].y === activeStroke.points[1].y) {
        selectedLayer().strokes.pop();
        activeStroke = null;
      }
    }
    requestEditorPreview();
  }
  if (activeCorner >= 0 && !rectificationSession || activeStroke) scheduleSave();
  if (maskSession?.lastPoint) {
    maskSession.lastPoint = null;
    persistMask().catch(showError);
  }
  activeCorner = -1;
  activeStroke = null;
  interactionRollback = null;
  if (event.pointerType === "touch") brushCursor = null;
  drawInteraction();
  if (!pointers.size) scheduleSave();
}

function pointerLeave() {
  if (pointers.size) return;
  brushCursor = null;
  drawInteraction();
}

function wheelZoom(event) {
  if (!project) return;
  event.preventDefault();
  if (view === "live") return;
  const deltaScale = event.deltaMode === WheelEvent.DOM_DELTA_LINE
    ? 16
    : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? elements.stage.clientHeight : 1;
  const focus = zoomFocusFromPointer(event, elements.stage);
  const zoom = project.view.zoom * Math.exp(-event.deltaY * deltaScale * 0.0015);
  project.view = zoomViewAt(project.view, zoom, focus);
  applyCanvasView();
  drawInteraction();
  scheduleSave("wheel");
}

function beginPinchNavigation() {
  cancelProvisionalInteraction();
  photoPanStart = null;
  const gesture = gestureFromPointers(navigationPointers);
  pinchStart = {
    view: { ...project.view },
    gesture,
    focus: zoomFocusFromPointer({ clientX: gesture.centre.x, clientY: gesture.centre.y }, elements.stage),
  };
  suppressEditingUntilPointersClear = true;
}

function cancelProvisionalInteraction() {
  if (interactionRollback?.type === "corner") {
    interactionRollback.quad[interactionRollback.index] = interactionRollback.point;
  }
  if (interactionRollback?.type === "stroke") {
    if (interactionRollback.layer.strokes.at(-1) === activeStroke) interactionRollback.layer.strokes.pop();
    requestEditorPreview();
  }
  if (interactionRollback?.type === "mask") {
    maskSession.context.putImageData(interactionRollback.imageData, 0, 0);
    maskSession.lastPoint = null;
    requestEditorPreview();
  }
  if (interactionRollback?.type === "layers") {
    for (const { layer, transform } of interactionRollback.originals) {
      if (transform) layer.transform = transform;
      else delete layer.transform;
    }
    requestEditorPreview();
  }
  interactionRollback = null;
  activeCorner = -1;
  activeStroke = null;
  handleStart = null;
  brushCursor = null;
  elements.loupe.hidden = true;
}

function applyCanvasView() {
  if (!project) return;
  if (view === "live") {
    elements.stage.style.transform = "none";
    return;
  }
  project.view ??= { panX: 0, panY: 0, zoom: 1, rotation: 0 };
  const { panX = 0, panY = 0, zoom = 1 } = project.view;
  elements.stage.style.transform = `translate(${panX * 100}%, ${panY * 100}%) scale(${zoom})`;
}

async function beginMaskSession(layer) {
  if (!isRasterLayer(layer)) return;
  const dimensions = layer.dimensions;
  const canvas = document.createElement("canvas");
  canvas.width = dimensions.width;
  canvas.height = dimensions.height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  if (layer.maskAssetId) {
    const existing = await assetCache.get(layer.maskAssetId);
    if (!project || layer !== selectedLayer()) return;
    if (existing) context.drawImage(existing, 0, 0, canvas.width, canvas.height);
  }
  maskSession = { layerId: layer.id, canvas, context, lastPoint: null };
  brushCursor = null;
  project.mode = MODES.MASK;
  await setView("canonical");
  scheduleSave();
}

function maskPoint(point, layer) {
  const canonical = project.canvas.resolution;
  if (layer.kind === "reference-item") return referenceSourcePoint(layer, point, canonical.width, canonical.height);
  const sourcePoint = layerSourcePoint(layer, point, canonical.width, canonical.height);
  const placement = layer.placement ?? { x: 0.5, y: 0.5, width: 1, height: 1 };
  return {
    x: (sourcePoint.x - placement.x) / placement.width + 0.5,
    y: (sourcePoint.y - placement.y) / placement.height + 0.5,
  };
}

function paintMaskPoint(point) {
  paintMaskLine(point, point);
}

function paintMaskLine(from, to) {
  if (!maskSession || !insideUnit(from) && !insideUnit(to)) return;
  const context = maskSession.context;
  const size = maskSettings.width * Math.min(maskSession.canvas.width, maskSession.canvas.height);
  const fromX = from.x * maskSession.canvas.width;
  const fromY = from.y * maskSession.canvas.height;
  const toX = to.x * maskSession.canvas.width;
  const toY = to.y * maskSession.canvas.height;
  const distance = Math.hypot(toX - fromX, toY - fromY);
  const stampCount = Math.max(1, Math.ceil(distance / Math.max(1, size * 0.2)));
  context.save();
  context.globalCompositeOperation = maskSettings.tool === "erase" ? "destination-out" : "source-over";
  for (let index = 0; index <= stampCount; index += 1) {
    const progress = index / stampCount;
    const x = fromX + (toX - fromX) * progress;
    const y = fromY + (toY - fromY) * progress;
    const radius = size / 2;
    if (maskSettings.hardness >= 0.99) {
      context.fillStyle = "rgba(255,255,255,1)";
    } else {
      const gradient = context.createRadialGradient(x, y, radius * maskSettings.hardness, x, y, radius);
      gradient.addColorStop(0, "rgba(255,255,255,1)");
      gradient.addColorStop(1, "rgba(255,255,255,0)");
      context.fillStyle = gradient;
    }
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

async function persistMask() {
  if (!maskSession) return;
  const layer = findLayer(maskSession.layerId);
  const assetId = makeId("mask");
  assetCache.stageMask(assetId, maskSession.canvas);
  layer.maskAssetId = assetId;
  scheduleSave();
  await refresh();
}

async function resetMask() {
  if (!maskSession) return;
  maskSession.context.globalCompositeOperation = "source-over";
  maskSession.context.fillStyle = "white";
  maskSession.context.fillRect(0, 0, maskSession.canvas.width, maskSession.canvas.height);
  await persistMask();
}

async function pickLayerColour(point) {
  const layer = selectedLayer();
  const image = await assetCache.get(layer.assetId);
  if (!project || layer !== selectedLayer() || !image) return;
  const sample = maskPoint(point, layer);
  if (!insideUnit(sample)) return;
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  canvas.getContext("2d", { willReadFrequently: true }).drawImage(image, sample.x * image.width, sample.y * image.height, 1, 1, 0, 0, 1, 1);
  layer.colourKey.colour = [...canvas.getContext("2d").getImageData(0, 0, 1, 1).data.slice(0, 3)];
  layer.colourKey.enabled = true;
  project.mode = layer.kind === "reference-item" ? MODES.COMPOSE_REFERENCE : MODES.VIEW;
  scheduleSave();
  await refresh();
}

function updateCorner(point) {
  project.projection.quad[activeCorner] = point;
  project.projection.confidence = 1;
  project.projection.tracking = "manual";
}

function drawInteraction() {
  const canvas = elements.interactionCanvas;
  const viewportBounds = elements.viewportPanel.getBoundingClientRect();
  const stageBounds = elements.stage.getBoundingClientRect();
  const scale = Math.min(devicePixelRatio || 1, 2);
  const pixelWidth = Math.max(1, Math.round(viewportBounds.width * scale));
  const pixelHeight = Math.max(1, Math.round(viewportBounds.height * scale));
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const context = canvas.getContext("2d");
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.clearRect(0, 0, viewportBounds.width, viewportBounds.height);
  if (!project) return;
  if (view === "canonical" && !rectificationSession) {
    compositor.drawSurroundings(project, context, viewportBounds.width, viewportBounds.height, {
      x: stageBounds.left - viewportBounds.left,
      y: stageBounds.top - viewportBounds.top,
      width: stageBounds.width,
      height: stageBounds.height,
    });
  }
  context.save();
  context.translate(stageBounds.left - viewportBounds.left, stageBounds.top - viewportBounds.top);
  if (view === "canonical" && rectificationSession) drawQuad(context, stageBounds.width, stageBounds.height, rectificationSession.quad);
  if (view !== "canonical" && project.mode === MODES.EDIT_CORNERS) drawQuad(context, stageBounds.width, stageBounds.height);
  if (view === "live" && project.mode !== MODES.EDIT_CORNERS && project.projection.tracking === "tracking") {
    context.beginPath();
    context.rect(0, 0, stageBounds.width, stageBounds.height);
    context.clip();
    drawDetectedQuad(context, stageBounds.width, stageBounds.height, canvasTracker?.displayQuad);
  }
  if (view === "canonical" && (project.mode === MODES.COMPOSE_REFERENCE || project.mode === MODES.TRANSFORM)) drawReferenceSelection(context, stageBounds.width, stageBounds.height);
  if (view === "canonical" && project.mode === MODES.MASK && brushCursor) drawMaskCursor(context, stageBounds.width, stageBounds.height);
  context.restore();
}

function drawMaskCursor(context, width, height) {
  const layer = findLayer(maskSession?.layerId);
  if (!layer) return;
  let radius = maskSettings.width * Math.min(width, height) / 2;
  if (layer.kind === "reference-item") {
    const bounds = referenceBounds(layer, width, height);
    const sourceScale = bounds.width / layer.dimensions.width;
    radius = maskSettings.width * Math.min(layer.dimensions.width, layer.dimensions.height) * sourceScale / 2;
  }
  const x = brushCursor.x * width;
  const y = brushCursor.y * height;
  context.save();
  context.fillStyle = maskSettings.tool === "erase" ? "rgb(216 79 53 / 18%)" : "rgb(73 214 208 / 18%)";
  context.strokeStyle = "white";
  context.lineWidth = 3;
  context.beginPath();
  context.arc(x, y, Math.max(2, radius), 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.strokeStyle = maskSettings.tool === "erase" ? "#d84f35" : "#49d6d0";
  context.lineWidth = 1;
  context.stroke();
  context.restore();
}

function requestEditorPreview() {
  previewDirty = true;
  if (previewFrame || previewRunning) return;
  previewFrame = requestAnimationFrame(async () => {
    previewFrame = 0;
    previewDirty = false;
    previewRunning = true;
    try {
      await refresh(true, false);
    } catch (error) {
      showError(error);
    } finally {
      previewRunning = false;
      if (previewDirty) requestEditorPreview();
    }
  });
}

function appendDistinctPoint(points, point) {
  const previous = points.at(-1);
  if (!previous || Math.hypot(point.x - previous.x, point.y - previous.y) > 0.0001) points.push(point);
}

function drawQuad(context, width, height, quad = project.projection.quad) {
  const points = quad.map((point) => ({ x: point.x * width, y: point.y * height }));
  context.strokeStyle = "#49d6d0";
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);
  for (const point of [...points.slice(1), points[0]]) context.lineTo(point.x, point.y);
  context.stroke();
  for (const [index, point] of points.entries()) {
    context.fillStyle = index === activeCorner ? "#d84f35" : "#fbfaf6";
    context.strokeStyle = "#202622";
    context.lineWidth = 2;
    context.beginPath();
    context.arc(point.x, point.y, 11, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.beginPath();
    context.moveTo(point.x - 5, point.y);
    context.lineTo(point.x + 5, point.y);
    context.moveTo(point.x, point.y - 5);
    context.lineTo(point.x, point.y + 5);
    context.stroke();
  }
}

function drawDetectedQuad(context, width, height, quad = project.projection.quad) {
  const points = quad.map((point) => ({ x: point.x * width, y: point.y * height }));
  context.save();
  context.fillStyle = canvasTracker?.closeUp ? "transparent" : "rgb(73 214 208 / 11%)";
  context.strokeStyle = "#49d6d0";
  context.lineWidth = 3;
  context.setLineDash([12, 7]);
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);
  for (const point of [...points.slice(1), points[0]]) context.lineTo(point.x, point.y);
  context.closePath();
  context.fill();
  context.stroke();
  context.restore();
}

function drawReferenceSelection(context, width, height) {
  const layer = selectedLayer();
  if (project.mode === MODES.COMPOSE_REFERENCE && layer?.kind !== "reference-item"
    || project.mode === MODES.TRANSFORM && !["scribble", "capture", "guide"].includes(layer?.kind)) return;
  const item = selectionItem(layer, width, height);
  const bounds = referenceBounds(item, width, height);
  const handles = referenceSelectionHandles(item, width, height);
  context.save();
  context.translate(bounds.x, bounds.y);
  context.rotate(item.transform.rotation);
  context.strokeStyle = "#49d6d0";
  context.lineWidth = 2;
  context.setLineDash([7, 5]);
  context.strokeRect(-bounds.width / 2, -bounds.height / 2, bounds.width, bounds.height);
  context.restore();
  context.save();
  context.strokeStyle = "#49d6d0";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(bounds.x, bounds.y);
  context.lineTo(handles.rotate.x, handles.rotate.y);
  context.stroke();
  drawReferenceHandle(context, handles.resize, "square");
  drawReferenceHandle(context, handles.rotate, "circle");
  context.restore();
}

function selectionItem(layer, width, height) {
  return layer.kind === "reference-item" ? layer : { ...layer, dimensions: { width, height }, transform: layer.transform ?? { x: 0.5, y: 0.5, scale: 1, rotation: 0 } };
}

function referenceSelectionHandles(item, width, height) {
  const bounds = referenceBounds(item, width, height);
  const cosine = Math.cos(item.transform.rotation);
  const sine = Math.sin(item.transform.rotation);
  const rotatePoint = (x, y) => ({
    x: bounds.x + x * cosine - y * sine,
    y: bounds.y + x * sine + y * cosine,
  });
  const outside = rotatePoint(0, -bounds.height / 2 - 36);
  const stageTop = elements.stage.getBoundingClientRect().top;
  const viewportTop = elements.viewportPanel.getBoundingClientRect().top;
  return {
    resize: rotatePoint(bounds.width / 2, bounds.height / 2),
    rotate: stageTop + outside.y < viewportTop + 18 ? rotatePoint(0, -bounds.height / 2 + 36) : outside,
  };
}

function referenceHandleAt(point, item, width, height) {
  const handles = referenceSelectionHandles(item, width, height);
  const pointer = { x: point.x * width, y: point.y * height };
  for (const [handle, position] of Object.entries(handles)) {
    if (Math.hypot(pointer.x - position.x, pointer.y - position.y) <= 18) return handle;
  }
  return null;
}

function drawReferenceHandle(context, point, shape) {
  context.fillStyle = "#fbfaf6";
  context.strokeStyle = "#202622";
  context.lineWidth = 2;
  if (shape === "square") {
    context.fillRect(point.x - 7, point.y - 7, 14, 14);
    context.strokeRect(point.x - 7, point.y - 7, 14, 14);
    return;
  }
  context.beginPath();
  context.arc(point.x, point.y, 8, 0, Math.PI * 2);
  context.fill();
  context.stroke();
}

function drawLoupe(point) {
  const source = rectificationSession?.image ?? (view === "live" ? elements.cameraVideo : background);
  if (!source) return;
  const loupe = elements.loupe;
  const size = 64;
  const dimensions = imageDimensions(source);
  const sourceX = point.x * dimensions.width;
  const sourceY = point.y * dimensions.height;
  const context = loupe.getContext("2d");
  context.clearRect(0, 0, loupe.width, loupe.height);
  context.drawImage(source, sourceX - size / 2, sourceY - size / 2, size, size, 0, 0, loupe.width, loupe.height);
  context.strokeStyle = "#d84f35";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(58, 80); context.lineTo(102, 80);
  context.moveTo(80, 58); context.lineTo(80, 102);
  context.stroke();
  loupe.style.left = `${point.x < 0.5 ? 70 : 8}%`;
  loupe.style.top = `${point.y < 0.45 ? 58 : 8}%`;
  loupe.hidden = false;
}

function selectedLayer() {
  return findLayer(project?.activeLayerId);
}

function findLayer(id) {
  if (!project || !id) return null;
  if (project.referenceGroup.id === id) return project.referenceGroup;
  return project.referenceGroup.children.find((item) => item.id === id) ?? project.layers.find((layer) => layer.id === id) ?? null;
}

function scheduleSave(group = null) {
  if (!project || elements.workspaceView.inert) return;
  history?.record(project, group);
  updateHistoryButtons();
  touchProject(project);
  autosave.schedule();
}

function saveNow() {
  if (!project) return false;
  history?.record(project);
  updateHistoryButtons();
  return autosave.flush();
}

function reportSave(state, error) {
  const button = elements.saveState;
  const failed = state === "failed";
  const temporary = store instanceof MemoryProjectStore;
  button.disabled = !failed;
  button.classList.toggle("warning", failed || temporary);
  button.title = failed ? "Retry saving changes" : "";
  button.textContent = failed
    ? error?.name === "QuotaExceededError" ? "Storage full" : "Save failed"
    : temporary ? "Session only" : state === "saved" ? "Saved locally" : "Saving...";
}

function updateHistoryButtons() {
  elements.undoButton.disabled = !history?.canUndo;
  elements.redoButton.disabled = !history?.canRedo;
}

async function restoreHistory(direction) {
  if (!project || !history) return;
  const restored = history[direction]();
  if (!restored) return;
  autosave.cancelTimer();
  canvasDetectionAbort?.abort();
  rectificationSession?.detectionAbort?.abort();
  rectificationSession = null;
  cancelProvisionalInteraction();
  maskSession = null;
  linkedLayerIds.clear();
  pointers.clear();
  navigationPointers.clear();
  pinchStart = null;
  photoPanStart = null;
  project = { ...restored, view: project.view, updatedAt: project.updatedAt, lastOpenedAt: project.lastOpenedAt };
  editingLayerId = findLayer(project.activeLayerId)?.id ?? null;
  elements.projectName.textContent = project.name;
  background = null;
  const owner = project;
  const restoredView = project.workspaceView === "live" && !cameraStream ? "canonical" : project.workspaceView ?? "canonical";
  await setView(restoredView);
  if (!isCurrent(owner)) return;
  if (project.mode === MODES.MASK && isRasterLayer(selectedLayer())) await beginMaskSession(selectedLayer());
  if (!isCurrent(owner)) return;
  applyCanvasView();
  updateHistoryButtons();
  touchProject(project);
  await saveNow();
}

function showError(error) {
  console.error(error);
  alert(error?.message || "The operation could not be completed.");
}

function setOpenCvIssue(message, detail = message) {
  const issue = elements.opencvIssue;
  if (!issue) return;
  const text = String(message ?? "").trim();
  issue.hidden = !text;
  elements.opencvIssueMessage.textContent = text;
  issue.title = text ? String(detail ?? text) : "";
}

function clearOpenCvIssue() {
  setOpenCvIssue("");
}

function reportOpenCvIssue(message, error) {
  setOpenCvIssue(message, error?.message || String(error || message));
}

function imageDimensions(source) {
  return {
    width: source?.videoWidth || source?.naturalWidth || source?.width || 1,
    height: source?.videoHeight || source?.naturalHeight || source?.height || 1,
  };
}

function roundedRatio(value) { return Number(value.toFixed(4)); }
function isRasterLayer(layer) { return layer?.kind === "reference-item" || layer?.kind === "capture"; }
function insideUnit(point) { return point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1; }
function titleCase(value) { return value.replaceAll("-", " ").replace(/^./, (letter) => letter.toUpperCase()); }
function formatDate(value) { return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value)); }
function rgbToHex(rgb) { return `#${rgb.map((value) => value.toString(16).padStart(2, "0")).join("")}`; }
function hexToRgb(value) { return [1, 3, 5].map((index) => Number.parseInt(value.slice(index, index + 2), 16)); }
function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[character]);
}
