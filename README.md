# ArtAlign

ArtAlign is a client-side painting proportion overlay for composing references in a flat canonical canvas, then projecting those layers onto a photographed or live physical canvas.

Deployed to GitHub Pages at <https://brennangit.github.io/ArtAlign/>.

## Run locally

No build step is required.

```sh
python3 -m http.server 8080
```

Open `http://localhost:8080`. Projects and image assets are stored locally in IndexedDB and are not uploaded.

If storage is unavailable at startup, **Session only** means projects disappear on reload or tab close. Download a PNG before leaving. If **Storage full** or **Save failed** appears, keep the tab open, free space if necessary and tap the warning to retry. Back to projects retries the save and keeps the workspace open if it fails. A PNG preserves the visible painting, not editable layers.

## Workflow

1. Create a project with the physical canvas width and height. Use **Canvas size** in the view menu to change them later; the plane grows or shrinks around the center while existing references, captures, and strokes keep their physical positions and sizes. Guides divide the new plane.
2. Open the Layers button in the lower-right corner and add a Drawing, Guides, or Reference layer. Reference opens the camera/gallery image picker. Each guide layer has independent horizontal/vertical division counts, colour, and thickness; three divisions draw two internal lines on each axis.
3. Click a layer name to edit its drawing, reference, or raster controls. Use the transform icon on a layer row to enter its transform mode directly; the Reference group icon transforms all of its items together. Drawing has Pen, Straight line (press and drag between endpoints), and Eraser tools. Select the orange tick beside the layer name and type below the list, or the viewport mode chip, when finished. Drag a layer row horizontally to change opacity. Swipe vertically to scroll the list; to reorder, briefly hold a layer name until its row highlights, then drag it. Holding the row at either list edge while dragging scrolls through longer lists.
4. Open the view menu in the top-right corner for Project onto photo, Project onto video, or Download. The PNG includes visible layers over white at canonical resolution. Automatic detection can always be replaced with manual corner adjustment and keeps the projected overlay visible while dragging.
5. In Photo mode, open Layers and select **Add photo as layer** to create a persistent, rectified canonical layer. In Live, use the round shutter to capture the painting as a layer. Tap **×** to leave without capturing.

In reference or layer transform mode, tap other layers' transform icons to move, resize, and rotate them together. Selected icons turn red with a highlighted background; the active layer drives the handles, and selecting the Reference group includes its reference items. Tap a selected icon again to remove it; another selected layer becomes active when needed, and removing the last one exits transform mode. Captures and guides can also be transformed from their row icons. The resulting positions are saved and can be undone together.

Mask edits preview continuously while drawing, and the on-canvas cursor shows the current brush footprint. Pointer input retains coalesced pen/touch/mouse samples and smooths the rendered vector path.

In Drawing mode, pen, straight line, and eraser also work in the surrounding field outside the canvas. Those marks stay visible while editing; only the portion on the canvas is included in the projection or exported PNG. Transform the drawing layer to move off-canvas marks onto the canvas later. Mask and corner editing remain confined to the canvas.

Canvas navigation can begin anywhere in the surrounding viewport field. In the editor and Photo, two fingers pan while pinching to zoom around the gesture; the mouse wheel zooms over its pointer. Gestures outside the canvas preserve that off-canvas focus point. In Photo view, a single-pointer drag pans the canvas, while canonical single-pointer drags remain reserved for drawing and editing.

Header Undo and Redo cover project edits across layer types, including drawing and mask changes. Canvas panning and zooming are saved but are not undoable; undoing an edit leaves the current view in place. Repeated slider movement is one action. History is bounded and lasts for the current open-project session; the restored state itself is autosaved. Original and intermediate image assets remain in local storage for history and are removed when the project is deleted.

Reference **Rectify** is intended for photographs of physical prints or pages. It retains the original source asset and creates a separate flattened derivative.

## Browser requirements

- WebGL and IndexedDB
- Pointer Events
- Camera access for Live mode
- HTTPS for camera access outside `localhost`; GitHub Pages provides HTTPS

OpenCV 4.13 is loaded from the pinned official OpenCV URL when detection or tracking is first used. Automatic detection runs in a Web Worker that Live keeps warm for up to 15 seconds for quick retries. It looks for edges and regions in brightness and colour, then checks the four sides against the project aspect ratio and perspective. Rectification uses WebGL and does not require OpenCV. If OpenCV cannot load, still/manual corner workflows remain available. For fully offline deployment, vendor the same OpenCV prebuilt and update `OPEN_CV_URL` in `src/cv.js`.

Hold the phone steady until Live finds the canvas. Detection and tracking start from the same frame. The tracker follows details inside the painting, checks that they move together and uses the original colour boundaries to correct drift. It searches again if the evidence becomes too weak or the canvas moves out of view. Blank pages, glare, page turns and competing frames can still cause a miss. Check the orientation after a large rotation and adjust the corners if needed.

Live has a dedicated viewfinder. It fits the entire camera image independently of the editor’s pan and zoom. Rotating the phone moves the controls to the side in landscape. If the camera changes aspect ratio, check the new registration. In Close-up, pull back and tap **Find canvas** after this change.

To switch lenses, tap the camera name at the top of Live. A single available camera is shown by name with no dropdown. Choose an ultra-wide camera if it appears. **Widest view** and **Restore zoom** are available when the active camera exposes a wider zoom setting. Device names and available lenses depend on what the browser provides after permission. Switching cameras or zoom restarts registration, so keep the whole painting visible.

For close work, start with all four corners in view. Check the cyan outline or tap **Corners** to adjust it. Tap **Close-up** in the toolbar to confirm the outline, then move closer gradually. Keep textured brushwork or pencil marks visible across the image. The corners can all leave the frame. Blank or glossy surfaces, motion blur and hands covering the detail can cause drift or loss.

Pull back to show the whole painting for **Capture painting** or **End close-up**. If the overlay disappears, pull back and tap **Find canvas**. Close-up tracking runs only while selected.

Live optical flow targets a fresh sample every 60 ms and slows down on busy devices. If a step exceeds the device processing budget, tracking pauses in manual-corner mode.

Live tracking preserves the full measured motion between samples. The overlay smooths its movement and catches up when the phone stops. During automatic tracking, Capture painting uses the latest unsmoothed corners. Hold the phone steady for capture because the video can advance between samples.

When OpenCV reports a detection or tracking problem, an issue chip appears in the lower-left of the viewport with a concise action and the full runtime detail available on hover.

Photo detection reports its confidence in the workflow status and rejects weak candidates so they cannot silently replace the current corners. Live reacquisition keeps the last OpenCV issue visible until a retry succeeds.

## Tests

The [registration benchmarks](docs/development.md#registration-benchmarks) run generated detection and motion cases during `npm run check`. Use `npm run benchmark` to compare them with your own local photos and clips in `tracking_samples/`.


For the local agent browser loop, setup instructions and screenshots/traces,
see [Development](docs/development.md). `npm run test:browser` runs desktop and
phone-sized Chromium smoke checks; `npm run browser -- open http://127.0.0.1:8080`
provides interactive browser automation while `npm run dev` is running.

```sh
npm test
```

The automated suite covers model, persistence, coordinate conversion, pointer gestures, homographies, corner ordering, smoothing, and tracking confidence. Before relying on Live mode in the studio, verify rear-camera permission, handheld reacquisition, and tracking responsiveness on the target iPhone; desktop automation cannot reproduce physical camera motion.
