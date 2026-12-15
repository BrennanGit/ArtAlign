# Architecture

## Coordinate Spaces

1. Source raster coordinates belong to each imported asset.
2. Reference transforms place source rasters in normalized canonical canvas space.
3. Captures, scribbles, and guides use normalized canonical coordinates for their source content. Optional layer transforms place that content on the canonical canvas; drawing input is mapped back through its inverse.
4. A project homography maps canonical space to the observed still/video quadrilateral.

Reference transforms and the project homography must never be merged in persistent state.

### Interaction Coordinates

- **Source pixels** are the intrinsic pixel coordinates of an imported image or camera frame.
- **Canonical coordinates** are normalized canvas coordinates. Scribble stroke points may lie outside `[0, 1]`; masks, guides, and canvas corner quads remain bounded to the canvas plane.
- **Observed coordinates** are pixels in the photo or live camera frame. The project homography maps between these and canonical coordinates.
- **Viewport coordinates** are client-pixel positions in the complete painting field, including space outside the visible canvas.
- **Raw stage-relative coordinates** convert viewport input into the stage's normalized coordinate system without clamping. Navigation uses these coordinates so wheel and pinch zoom preserve the actual focus point even when it is outside the canvas.
- **Editing coordinates** stay raw for drawing strokes, including coalesced samples, so source points outside the plane can be transformed onto it later. Mask and corner edits clamp to `[0, 1]`. Corner hit testing uses the raw point first, so a handle's generous local circular target cannot extend across unrelated field space.

The stage view transform (`panX`, `panY`, and `zoom`) is saved with the project and excluded from undo history. It applies to the editor and Photo. Live fits the entire camera frame independently and preserves editor navigation. It does not alter canonical content, homography data, or source raster coordinates.

## Runtime Boundaries

- `src/model.js`: serializable project and layer contracts.
- `src/store.js`: IndexedDB metadata/assets with blobs stored independently.
- `src/autosave.js` orders writes and reports only the latest revision.
- `src/assets.js` owns the open project's decoded images and pending mask versions.
- `src/history.js` records bounded JSON snapshots without navigation or timestamps.
- `src/geometry.js`: pure homography, corner ordering, and quad validation.
- `src/canonical.js`: rebuild-on-change flat layer compositor and editing hit geometry.
- `src/renderer.js`: WebGL perspective overlay with either an opaque still or transparency over inline video.
- `src/cv.js` loads OpenCV, coordinates detection, tracks the painting and rectifies captures. The detected frame seeds live optical flow. Capture uses unsmoothed corners.
- `src/cv-worker.js` estimates the initial quad in a worker. Only Live retries reuse an idle worker, for up to 15 seconds. `src/cv-edges.js` checks nearby colour boundaries during live tracking.
- `src/cv-close-up.js` loads on confirmation. Projected corners outside the camera remain transient in CanvasTracker. Saved corner positions and manual handles stay bounded.
- `src/app.js`: interaction modes, project lifetime, save triggers and UI state.

## Rendering Contract

The canonical compositor resolves visible rasters before painting, skips superseded builds and clears its reusable reference canvas on every use. It produces one flat transparent texture. `ProjectionRenderer` inverse-maps display pixels through the current homography and blends that texture over a static image or above the native video element. In Live, viewport and intrinsic video resizes can arrive independently. Both layers share one fitted stage. Changing camera geometry does not rebuild canonical content. Off-canvas drawing strokes remain in their layer source raster for future transforms; the canonical viewport previews them in the surrounding field, outside the exported/projection texture.

## Persistence Contract

Project JSON contains asset IDs only. Source images and generated masks/captures live in the IndexedDB `assets` store. Metadata autosave never rewrites blobs.

Writes resolve on IndexedDB transaction completion. Each mask stroke stages an
immutable canvas version for history. The save queue writes pending masks before
metadata and retains failed versions for retry. A failed close leaves the editor
open. If initial storage access fails the UI explicitly identifies session-only
memory storage. The version 1 schema is unchanged. Deleting a project removes its
metadata and assets together, including unreferenced versions.
