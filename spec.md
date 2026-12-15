# ArtAlign — Technical Spec

## 1. Purpose

A lightweight client-side web app for checking composition and proportions while painting from photographic references.

Primary target:

- iPhone Safari
- handheld live camera use
- personal use

Development and testing should also work comfortably in a Windows desktop browser.

Hosting:

- GitHub Pages
- no backend
- no accounts
- no server-side image processing

The central idea is to maintain a **canonical flat representation of the painting canvas**, then perspective-project selected layers from that space onto the physical canvas as seen in a photograph or live camera feed.

---

## 2. Core Geometry

Keep four spaces distinct. Source pixels belong to each image. Layer transforms
place content in the canonical plane. The project homography maps this plane to
the observed photo or camera frame. A separate view transform places the active
stage in the viewport, including the surrounding field.

    Reference image(s)
          ↓
    composition transforms
          ↓
    Canonical canvas
          ↓
    perspective homography
          ↓
    Photo / camera view

### Canonical canvas

Each project has a rectangular flat coordinate system representing the physical painting surface.

Persistent content lives here:

- reference composition
- painting captures
- scribble layers
- guides

The visible plane has normalised bounds. Drawing source points may extend beyond them.

    x: 0..1
    y: 0..1

### Canvas aspect ratio

The project canvas aspect ratio is entered manually during setup.

Provide:

- preset dropdown
- editable width / height ratio fields

Available presets

- Custom
- 1:1
- A-series portrait — `1 : √2`
- A-series landscape — `√2 : 1`
- 4:3 portrait
- 4:3 landscape
- 5:4 portrait
- 5:4 landscape
- 3:2 portrait
- 3:2 landscape

Selecting a preset fills the ratio fields.

Editing either field manually switches to `Custom`.

Enter dimensions in consistent units. **Canvas size** changes the plane about
its centre. Existing references, strokes and captures retain physical size and
position, and guides divide the resized plane. Changing both dimensions by the
same factor can therefore affect the composition even if the ratio is unchanged.

### Perspective transform

The physical canvas appears as a quadrilateral in a photograph or camera frame.

A 3×3 homography maps between:

    canonical rectangle ↔ observed quadrilateral

We need both directions:

    H     canonical → camera/photo
    H^-1  camera/photo → canonical

`H` is used to project overlays onto the physical canvas.

`H^-1` is used to flatten captured paintings back into canonical space.

### Interaction and viewport coordinates

The painting field can extend outside the displayed stage. Map pointer input according to the active tool.

- **Raw stage-relative coordinates** are derived from the pointer's position in the
    viewport and may be less than `0` or greater than `1`. Wheel and pinch navigation
    use these coordinates so zoom remains focused on the actual pointer or pinch
    midpoint, including outside the canvas.
- **Drawing and transform inputs** also use raw stage-relative positions.
  Map pen, straight line and eraser points through the inverse drawing-layer
  transform, including coalesced samples and the final line endpoint. Retain
  source points outside `[0, 1]` so later transforms can bring them onto the plane.
- **Bounded edits** clamp mask and corner pointer samples to `[0, 1]` in the
  active stage. Map mask samples back into raster coordinates. A projection
  corner belongs to the observed image and a rectification corner to the source.

Corner handles are selected using distance from the raw pointer position, with a
finite local circular hit radius. The selected corner is then moved using the
clamped coordinate. A pointer far outside the canvas must not select a corner merely
because its position clamps to an edge.

The view transform used for navigation is stored separately as `panX`, `panY`, and
`zoom`. It changes how the stage is displayed but never changes canonical layer
geometry or the project homography.

Two-finger parallel movement pans in the editor and Photo, and midpoint
movement can be combined with pinch zoom. A single-pointer drag pans only in
Photo view outside corner editing. In canonical editing views it operates the active tool.

---

## 3. Project Setup Workflow

### Create project

User supplies:

- project name
- canvas aspect ratio

The app creates a canonical canvas resolution using that ratio.

New projects use 1800 pixels on the long edge. The other dimension follows the ratio, rounded to at least one pixel.


### Import reference images

A project's reference is a **composable reference group**, not a single image.

The user may import one or more reference images and arrange them independently within canonical canvas space.

Examples:

- one portrait reference
- face from one image + clothing from another
- several source images combined into one composition
- alternative elements overlapping or placed side-by-side

Each imported image becomes a `ReferenceItem` inside the project's `ReferenceGroup`.


#### Rectify Reference

Normal digital images can be used directly.

If a source image is itself a photograph of a physical print/page, optionally allow warping.

Users select:
    Rectify

The app:

1. attempts to detect the four physical image corners
2. displays the proposed quadrilateral
3. shows four draggable corner handles
4. allows manual correction
5. rectifies the image into canonical flat space using the known project aspect ratio
6. keeps the original in `sourceAssetId`, sets `assetId` to the new derivative and clears the old manual mask


### Compose reference

Reference items are edited individually over the flat canonical canvas.

Click a reference item in the layer list to open its editing controls. Its row's
transform icon enters reference composition directly; the Reference group's
transform icon moves its items together.

For the selected reference item, allow:

- translate
- uniform scale
- rotate
- flip horizontally
- opacity
- blend mode
- colour key
- erase / restore mask

Drag inside the selection to translate. Drag the lower-right resize handle to
scale uniformly or the rotation handle to rotate. These work with one pointer
on touch and desktop. Two fingers always navigate the viewport (section 29).

Useful controls:

- Fit
- Centre
- Reset Transform
- Flip Horizontal
- opacity
- blend mode
- Colour Key
- Erase
- Restore

The user may add additional reference images at any time.

### Finish reference composition

When satisfied, the user selects the orange tick in the reference item's edit
header below the layer list, or the tick in the viewport mode chip. Both finish
the current mode. There is no separate Done button within the reference controls.

The complete reference group then behaves as a single logical layer for most normal actions.

At group level:

- show/hide
- opacity
- blend mode

The user can later click a reference item or the Reference group in the layer
list to reopen editing of an item.

The composition should not be permanently baked.

---

## 4. Main Workflow

Typical use:

1. Paint.
2. Open the app.
3. Choose **Project onto photo** or **Project onto video** in the header menu.
4. ArtAlign tries to find the physical canvas.
5. Correct detected corners if necessary.
6. Selected canonical layers are projected onto the painting.
7. Adjust opacity / blend mode / visible layers.
8. Return to painting.
9. Repeat.

When desired, the current painting can be captured as another persistent iteration:

    camera/photo
        ↓
    detected canvas quad
        ↓
    inverse homography
        ↓
    canonical painting layer

Alignment depends on the selected corners. Confirm the quad before adding a layer.

Live mode should be thought of generally as:

> Project selected canonical layers onto the tracked physical canvas.

That supports normal comparison and could later also support a projector/tracing-style workflow without requiring a different geometry system.

---

## 5. Canvas Detection

Use OpenCV.js.

The main thread downsamples to a 480 pixel long edge at most and transfers
RGBA pixels to a worker. Live can reuse it for up to 15 seconds after a
result. Stills release it immediately. The worker combines contours, line
intersections and colour regions to find candidate quadrilaterals. It
checks for consistent contrast along the four sides and compares the
estimated physical aspect ratio under perspective with the project ratio.
A fitted boundary can bridge small gaps. Other rectangles can still win,
and the outline alone cannot resolve every rotation.

Photo and Live reject confidence below 0.2 and keep the previous corners.
A status chip reports issues. Reference rectification uses its own session
and accepts a returned quad without the photo confidence threshold.

### Corner ordering

Always normalise detected corners consistently:

    top-left
    top-right
    bottom-right
    bottom-left

Corner ordering must remain stable between frames.

---

## 6. Manual Corner Correction

Automatic detection should always be correctable.

Display four draggable corner handles linked by bright coloured lines.

Each handle should have:

- a precise centre cross
- a large touch target
- strong visual contrast against arbitrary paintings

### Magnifier while dragging

While a corner is being dragged, display a magnified loupe of the surrounding image.

The loupe should:

- appear away from the user's finger
- show the exact selected point with a crosshair
- update continuously
- disappear when dragging ends

This is especially important on iPhone because the finger obscures the point being positioned.

---

## 7. Still Photo Mode

The background is an imported or captured image.

Process:

1. detect canvas
2. correct corners if needed
3. compute homography
4. project selected canonical layers onto the photographed canvas

The Layers panel offers Redetect, Edit corners and Add photo as layer.
Layer rows control visibility and opacity. Selecting a layer to edit its
blend mode, mask or colour key returns to the flat editor. The same WebGL
renderer projects onto stills and live video.

---

## 8. Live Mode

Assume the phone is handheld.

The aim is to keep the overlay visually attached to the physical canvas while the phone:

- translates
- rotates
- tilts
- approaches/recedes

Camera input:

    navigator.mediaDevices.getUserMedia()

Prefer the rear-facing camera. After permission the Live header lists the
video inputs available to the browser. A lens change releases the old
stream before requesting the selected device. If the request fails,
try to restore the previous device when its ID is known. Device IDs are
session-only. Offer the minimum supported zoom and a way to restore
the initial zoom when a wider setting is available. Both lens and zoom
changes restart registration in normal mode.

The viewfinder fits the complete inline video inside the available space
without applying or changing saved editor navigation. Overlay and handles
share the same stage. Watch both viewport and intrinsic video size changes.
Restart registration on a camera aspect change. A lost close-up waits for
explicit confirmation. Camera controls sit outside the preview, with the
shutter and tools along the side in short landscape windows.

### Live pipeline

    camera frame
        ↓
    canvas tracking/detection
        ↓
    current homography
        ↓
    WebGL render
        ↓
    camera + projected overlay

### Detection vs tracking

Do not run full contour detection unnecessarily on every frame.

Use full detection to:

- acquire the canvas initially
- reacquire it if tracking confidence drops

Between detections, track image features.

Relevant OpenCV.js functionality:

    cv.goodFeaturesToTrack()
    cv.calcOpticalFlowPyrLK()

Live waits for the detector and tracker runtimes to load before sampling
the camera. Optical flow starts from the same frame as detection. At up
to 320 pixels on the long edge, the tracker selects features inside the
quad, limiting the number in each cell of a 3 × 3 grid on the painting.
It checks pyramidal Lucas–Kanade matches in both directions and uses
RANSAC to estimate a homography. The inliers must cover enough of the
painting. Nearby edges with a colour change matching the initial frame
can correct accumulated drift. The tracker runs on the main thread with
a 60 ms target interval. It yields for at least 32 ms and twice the last
processing time before requesting the next video frame.

### Close-up tracking

With the full painting visible, Close-up confirms the detected or manually
adjusted corners. This optional mode samples at up to 400 pixels and tracks
details across the visible part of the painting. It allows projected corners
outside the camera image. Extrapolated coordinates stay in the tracker.
Project saves and manual adjustment retain the last fully visible quad.

Close-up skips boundary correction and checks the spatial spread of inliers
and changes in projected shape. On loss it hides the overlay and waits for
Find canvas. Capture requires the full painting. End close-up returns to
automatic detection. Both actions work best after pulling back.

### Tracking confidence

Maintain a confidence value based on things such as:

- successfully tracked feature count
- optical-flow errors
- geometric plausibility
- temporal consistency
- canvas area/shape

Confirmed Live tracking draws a dashed cyan quad with translucent fill.
In normal mode, below 0.35 confidence the app hides the overlay and retries detection after
400 ms. A tracking step over 250 ms pauses automatic updates and offers manual
corners. Redetect restarts acquisition. Manual adjustment and the CV issue
chip remain available when automatic registration fails.

### Stabilisation

The display smooths small movements and follows large displacements
more quickly. The next motion estimate and live capture use the latest
unsmoothed corners.

---

## 9. Rendering

Canvas 2D composes canonical layers, including masks, colour keys, opacity
and blend modes. WebGL projects the flattened overlay and also rectifies
stills and frozen video frames. OpenCV handles detection and tracking.

### Shared live/still renderer

Both modes use the same perspective projection shader. Photo composition
includes an opaque still background. Live uses the inline video element
beneath a transparent WebGL overlay. Updating the projection does not
upload the video as a texture.

### Canonical overlay

Selected canonical layers can be composited into an offscreen texture before final perspective projection.

For example:

    Reference Group
    Painting comparison
    Scribbles
    Guides
          ↓
    Canonical Overlay Texture
          ↓
    Perspective Projection

Camera movement then only changes the final homography.

The canonical overlay only needs rebuilding when layer contents or settings change.

---

## 10. Rectifying Painting Captures

**Add photo as layer** and **Capture painting** use the current quad.
Live capture freezes one frame. To flatten the observed image, the WebGL
shader visits canonical output pixels and samples the source at `H` applied
to each point. This implements the inverse warp without a second detection.
The output is a canonical PNG asset. Temporary GL resources are released
after encoding. Capture adds a layer and returns to the flat editor.

---

## 11. Layer Model

The fixed Reference group sits below an ordered stack of captures, drawings
(`scribble`) and guides. Drag a row horizontally for opacity. Swipe vertically
to scroll. Hold a layer name until highlighted and drag to reorder within
its collection. A visibility button toggles each layer.

Raster layers use `assetId`, `dimensions`, `maskAssetId` and `colourKey` in
addition to identity, name, visibility, opacity and blend mode. Legacy layers
without a transform use identity placement.

### Reference Group

The project contains one special `ReferenceGroup`.

Key fields

    ReferenceGroup {
        id
        name
        visible
        opacity
        blendMode
        children: ReferenceItem[]
    }

A `ReferenceItem` represents one source image:

    ReferenceItem {
        id
        assetId

        transform: {
            x
            y
            scale
            rotation
            flipX
        }

        opacity
        blendMode
        maskAssetId
        colourKey
    }

Group-level properties apply to the whole reference composition.

Item-level properties apply to individual source images.

Avoid arbitrary nested groups unless a later requirement justifies them.

### Capture layers

Each saved capture iteration is a flat canonical image.

For example:

    Capture 01
    Capture 02
    Capture 03

New iterations become active while older ones remain available.

### Scribble layers

Drawing layers store vector strokes in their own normalised source coordinates.

Example:

    {
        tool: "pen" | "line" | "eraser",
        points: [{x, y}, ...],
        colour,
        width,
        opacity
    }

Advantages:

- resolution independent
- small storage
- easy undo
- easy deletion
- can rerender at any resolution

Rasterise strokes with enough room for marks outside the plane. Erasing
affects only that drawing layer. The canonical editor previews surrounding
marks outside the stage. Projection and PNG export contain only the part
inside the current plane.

### Guide layers

Each guide layer stores independent horizontal and vertical division counts,
colour, and thickness. A count of three places two equally spaced interior
lines on that axis, dividing the canvas into thirds; zero or one draws none.
The line thickness is a fraction of the canvas's shorter edge. Guides are
composited alongside other layers in order, including in photo/live projection
and image export, and respect per-layer visibility, opacity, and blend mode.

---

## 12. Generic Layer Masking

Any raster-capable layer may have a non-destructive transparency mask.

This includes:

- reference items
- capture layers
- future raster layer types

The original source image must remain unchanged.

The visible alpha is derived from:

    source alpha
        ×
    generated colour-key mask
        ×
    manual mask
        ×
    layer opacity

Masking is therefore part of the generic raster-layer model, not something specific to references.

### Manual mask

The manual mask begins fully opaque.

Tools:

- Erase
- Restore
- brush size
- brush softness/hardness
- global undo
- global redo
- reset mask

Erase reduces opacity.

Restore increases opacity.

The manual mask should be stored in the layer's own image coordinate space so it remains attached correctly if that layer is transformed.

For captures, invert the layer transform and account for placement on a resized canvas.

---

## 13. Colour Key

Colour keying is a generic non-destructive masking tool available on any maskable raster layer.

Workflow:

1. Select layer.
2. Activate eyedropper.
3. That layer is presented with full opacity and all other layers hidden.
4. Tap a colour in that layer.
5. Adjust tolerance and softness while previewing the resulting transparency.
6. App generates a colour-key alpha mask.

Example settings:

    colourKeySettings = {
        enabled,
        colour,
        tolerance,
        softness
    }

Do not permanently write colour-key results into the manual mask.

Instead:

    finalMask =
        generatedColourKeyMask
        ×
        manualMask

This allows colour-key settings to change later without losing manual eraser work.

### Soft keying

Do not use exact-colour matching.

Calculate colour distance from the sampled colour.

Pixels should transition approximately as:

    close to key colour
        → transparent

    within softness range
        → partially transparent

    sufficiently different
        → unchanged

This is particularly useful for references or painting captures with midtone backgrounds.

### Rendering

Canvas 2D computes the RGB distance per pixel and multiplies the source
alpha by the resulting key alpha. The manual mask uses `destination-in`.
Apply opacity and blend mode when drawing the prepared raster.

---

## 14. Layer Editing Tools

For any maskable raster layer, provide:

- Eyedropper
- Erase
- Restore
- opacity
- blend mode

Reference items, drawings, guides and captures support translation,
uniform scaling and rotation. Reference items also support horizontal flip.

A likely masking workflow is:

    Colour Key
        ↓
    remove broad unwanted areas
        ↓
    Erase / Restore
        ↓
    manually refine

The aim is useful lightweight compositing, not a full Photoshop-style editor.

---

## 15. Scribble Tool

Purpose:

Quickly mark things such as:

- top/bottom of head
- eye line
- centre line
- head width
- silhouette
- correction marks
- arbitrary proportional guides

Tools:

- pen
- straight line from press to release
- eraser
- width
- colour
- global undo
- global redo
- clear
- new scribble layer

Use Pointer Events so the same implementation handles:

- mouse
- touch
- pen

Scribbling should happen in the flat/canonical editing view.

There is no requirement to scribble directly over live camera view.

---

## 16. Blend Modes

Useful initial modes:

- Normal
- Multiply
- Screen
- Difference

Difference may be particularly useful for spotting alignment or proportional errors.

Additional blend modes can be added later if they prove useful.

---

## 17. Persistence / Autosave

IndexedDB database `artalign` uses version 1 with separate projects and assets.
A save completes when the write transaction commits. Metadata autosaves use
a 350 ms debounce and run in order. Hiding the document requests a flush,
which the browser may interrupt. Back to projects waits for the save.
Mask versions commit before the metadata referencing them.

If initial access fails, **Session only** warns that changes last until the
tab closes or reloads. A failed persistent save keeps the project open.
Tap **Storage full** or **Save failed** to retry after addressing the error.

From the user's perspective, projects should simply save automatically.

There is no normal `Save` button.

Autosave after meaningful changes such as:

- reference composition edits
- scribble strokes
- masks
- colour-key settings
- layer visibility / opacity
- new painting captures
- project settings

Avoid rewriting large image assets for minor metadata changes.

The workspace header provides Undo and Redo for project edits across layer
types, including masks and guide settings. Continuous slider edits are grouped
into one action. Starting a new edit clears redo. Pan and zoom are saved
separately from undoable edits. Undo preserves the
current navigation. Up to 50 past project snapshots are held
in memory for the current open project, while the resulting project state is
autosaved. Image versions needed by earlier actions are retained in local
storage until the project is deleted.

The opening screen lists projects by most recently opened. Reopening a saved Live view returns to the canonical canvas without requesting camera permission.

Example:

    Projects

    Portrait 01
    Portrait 02
    Study

    + New Project

Storage is local to that browser/device.

An iPhone Safari project database and a Windows Chrome project database are separate.

The view menu offers a PNG download of the current canonical canvas at its
native resolution, with the visible layers composited over white. This is an
image export, not a project backup. Project export/import may be useful later for:

- backup
- moving projects between devices
- debugging

---

## 18. Responsive Layout

The interface is mobile-first but should work naturally on desktop without maintaining a separate application.

### Mobile

Portrait iPhone is the primary target.

The header contains Back, project name, Undo, Redo and Menu. Storage warnings
remain visible on small screens. Layers opens a scrollable bottom panel with
a sticky close button. The mode chip sits at the upper left of the field.
Layout accounts for iPhone safe-area insets.

### Desktop

At wider sizes:

    ┌────────────────────────────────────┐
    │ Project controls              Menu │
    ├───────────────────────┬────────────┤
    │                       │ Layers     │
    │       VIEWPORT        │            │
    │                       │ Controls   │
    │                       │            │
    └───────────────────────┴────────────┘

Use responsive CSS rather than device detection.

The underlying controls and application state should remain the same.

---

## 19. Interaction Modes

Keep interaction state explicit.

Modes in `src/model.js`

    VIEW
    COMPOSE_REFERENCE
    TRANSFORM
    EDIT_CORNERS
    DRAW
    MASK
    EYEDROPPER

Click a layer name to edit it or its transform icon to transform it.
Reference items use `COMPOSE_REFERENCE`. Drawings, captures and guides use
`TRANSFORM`. Tap other transform icons to link layers to the active handles.
The group icon includes all reference children. Selected icons turn red in
place. Removing the active selection promotes another selected layer.
Removing the last exits transform mode. Undo restores all linked layers together.

The editor heading and viewport mode chip offer finish ticks. Linked
selection is temporary. The resulting transforms persist.

Only the active mode should consume the relevant pointer input.

---

## 20. Useful Browser APIs

Camera:

    navigator.mediaDevices.getUserMedia()

Frame processing:

    video.requestVideoFrameCallback()

with:

    requestAnimationFrame()

as fallback if required.

Input:

    Pointer Events

Rendering:

    WebGL

Utility image manipulation:

    Canvas 2D

Persistence:

    IndexedDB

Image output:

    canvas.toBlob()

---

## 21. OpenCV.js

Detection and tracking load the official [OpenCV 4.13 build](https://docs.opencv.org/4.13.0/opencv.js)
on demand. The detector loads it in a worker and the live tracker loads it
on the main thread. An offline deployment would need a local copy and a URL
change. Manual corners and WebGL rectification work without OpenCV.

### Memory management

OpenCV.js/WASM objects require explicit cleanup.

Temporary Mats should be:

    mat.delete()

when finished.

For live processing, reuse Mats and buffers where possible rather than constantly allocating new ones.

---

## 22. Code Organisation

See [.tracking/architecture.md](.tracking/architecture.md) for module
boundaries, coordinate spaces and the persistence contract.

---

## 23. Performance Considerations

### Do CV at reduced resolution

Do not analyse full-resolution camera frames.

Use something like:

    camera frame
       ├── display/render path
       └── downscaled OpenCV path

### Avoid CPU pixel round-trips

Avoid frequent full-frame:

    getImageData()

calls or equivalent.

Keep live rendering on the GPU.

### Reuse resources

Avoid repeatedly creating:

- WebGL textures
- framebuffers
- large canvases
- OpenCV Mats

### Static textures stay static

Reference images and saved painting layers only need re-uploading when they actually change.

Masks only need updating when edited.

The full canonical overlay texture only needs rebuilding when layer contents or settings change.

---

## 24. iPhone / Safari Considerations

### Secure context

Camera access requires a secure context.

GitHub Pages provides HTTPS.

`localhost` and `python -m http.server` is suitable for desktop development.

An iPhone accessing a Windows dev server over a plain LAN IP should not be assumed to have camera access.

Use an approved HTTPS environment for [physical iPhone checks](docs/development.md#physical-iphone-checklist).

### Camera video

The camera video element uses

    autoplay
    muted
    playsinline

### Real-device testing

Desktop testing is useful for:

- layout
- geometry
- WebGL
- OpenCV
- layer editing
- masking

Actual iPhone Safari needs testing for:

- camera behaviour
- touch gestures
- WebGL performance
- WASM/OpenCV performance
- memory use
- viewport/browser chrome behaviour

### EXIF orientation

Normalise imported image orientation before CV processing so displayed coordinates and underlying pixels agree.

### WebGL context loss

Handle:

    webglcontextlost
    webglcontextrestored

Project state should survive renderer recreation.

---

## 25. Lens Distortion

A homography correctly models perspective projection of a flat plane, but phone lenses can introduce radial distortion.

This may mean:

- four corners align correctly
- intermediate regions deviate slightly

Initially:

- prefer the normal rear camera rather than ultra-wide
- avoid placing the canvas at extreme frame edges where possible

Do not add explicit lens calibration unless testing shows it is materially necessary.

---

## 26. Motion and Occlusion

Handheld camera frames may suffer:

- motion blur
- rolling shutter
- temporary hand/brush occlusion
- canvas edges leaving the frame

The goal is useful visual registration while inspecting the painting, not precision AR tracking during rapid movement.

Tracking should fail gracefully.

If confidence drops:

    reduce opacity or hide overlay
    report tracking loss
    attempt reacquisition

---

## 27. Canonical Painting Comparison

Because saved painting stages are rectified into the same flat coordinate system, comparison tools are straightforward:

- current vs previous
- reference vs painting
- opacity fade
- Difference blend

A dedicated blink comparison tool remains a possible extension.

This is one of the main benefits of maintaining canonical canvas space.

---

## 28. Reference Composition vs Camera Projection

Keep these transformations conceptually separate.

### Reference item transform

Each source reference has its own deliberate transform:

    source image
        ↓
    translate / scale / rotate / flip
        ↓
    canonical canvas

Multiple items are composited into the `ReferenceGroup`.

### Canvas homography

The complete canonical result is then projected onto the real painting:

    canonical canvas
        ↓
    homography
        ↓
    photo / live camera

Full pipeline:

    Reference Item A ─┐
    Reference Item B ─┼→ Reference Group
    Reference Item C ─┘
                            ↓
                    Canonical Canvas
                            ↓
                       Homography
                            ↓
                  Photo / Live View

Reference transforms and camera homography should remain separate in project state.

---

## 29. Pointer and Gesture Principles

The app should use direct-manipulation conventions familiar from mobile image-editing and drawing applications.

Gestures should be predictable from:

1. the current tool/mode
2. the object where the gesture begins

A gesture should not unexpectedly change meaning after it has started.

### Canvas Navigation

Two fingers pan and pinch in every view. Wheel zoom and pinch use the actual
pointer or midpoint anywhere in the field. One pointer pans in Photo outside
corner editing. Navigation leaves layer geometry unchanged. Fit, Centre and
Reset are reference controls. The viewport has no twist rotation or
double-tap reset.

### Direct Object Manipulation

Selectable transformable objects, particularly `ReferenceItem`s, should display a bounding box while being edited.

Touch:

- one-finger drag inside selected object → translate
- drag lower-right handle → uniform scale
- drag rotation handle → rotate
- two-finger motion, including a pinch inside an object, navigates the viewport

Starting a second touch cancels a provisional one-finger object edit so the gesture navigates the canvas.

Mouse:

- drag object → translate
- drag lower-right handle → scale
- drag rotation handle → rotate

Do not require gesture-only transformation; visible handles should always provide an explicit alternative.


### Drawing and Mask Tools

When a drawing-style tool is active:

- one-finger/pointer drag → perform the active tool action
- examples: scribble, erase mask, restore mask
- two-finger gestures remain reserved for viewport navigation

The active tool should be visually obvious.

Entering a drawing or masking mode should prevent ordinary one-finger object movement until that mode is exited.


### Precise Handles

Small geometric points may have a much larger invisible touch target than their visible marker.

This applies particularly to:

- detected canvas corners
- transform handles
- other precision control points

Dragging a canvas-corner handle should display a magnified loupe away from the finger, showing the underlying image and exact selected point with a crosshair.


### Gesture Shortcuts

Use the header buttons for Undo and Redo. Multi-finger taps have no history
shortcuts. Starting a second touch rolls back provisional edits before
starting navigation.

### Mode Safety

Touch actions that modify project data should only occur in an explicit editing mode.

For example:

- View mode → navigation/selection only
- Compose Reference → reference transformation
- Draw → scribble strokes
- Mask → erase/restore
- Edit Corners → corner adjustment
- Eyedropper → colour sampling

This is intended to minimise accidental edits, particularly on touch devices.


### Input Consistency

Use Pointer Events as the common input abstraction.

The interaction model should be based on intent rather than device type:

    translate object
    navigate viewport
    paint stroke
    drag handle

Mouse, touch and pen input should invoke the same underlying actions with input-appropriate gestures.

Where possible, avoid separate feature behaviour for desktop and mobile.

---

## 30. Infrastructure

Production:

    GitHub Pages

Application:

    static HTML/CSS/JavaScript

Dependencies:

    OpenCV.js
    browser WebGL APIs

Storage:

    IndexedDB

Backend:

    none

### Local development

No build step is required. Use `npm run dev` for exploration. Stop the
server before `npm run check`, which owns port 8080. See
[local setup and verification](docs/development.md).

---

## 31. Important Architectural Rules

1. **Canonical canvas space is the source of truth.**

2. **Reference composition and camera perspective are separate transforms.**

3. **The reference is a composable group containing multiple independently editable source images.**

4. **Still-photo and live-camera display use the same WebGL projection path.**

5. **Painting captures are inverse-warped into canonical space before becoming persistent layers.**

6. **Automatic canvas detection always has manual correction.**

7. **Manual corner correction uses a magnified loupe while dragging.**

8. **Live mode assumes a handheld phone and therefore requires continuous tracking/reacquisition.**

9. **Drawing accepts off-canvas source points in the flat editor. Projection and export clip to the canvas.**

10. **Masking is a generic capability available to any raster layer.**

11. **Colour keying and manual erasing combine non-destructively into the final layer mask.**

12. **OpenCV detects and tracks. Canvas 2D composes layers. WebGL projects and rectifies.**

13. **Projects autosave locally using IndexedDB.**

14. **Keep the application client-side and static unless a future requirement genuinely demands otherwise.**

---

## 32. Main Technical Uncertainties

The basic perspective maths and still-image workflow are straightforward.

The areas most likely to require experimentation are:

- reliable canvas detection against arbitrary backgrounds
- stable handheld canvas tracking on iPhone
- balancing tracking smoothing against visible lag
- OpenCV.js/WASM performance and memory use in Safari
- lens distortion near frame edges
- keeping masking/editing interactions pleasant on a phone

The architecture should allow those algorithms and UI details to change without affecting the core project/layer model.

---

## 33. Summary

The app revolves around one flat canonical painting surface.

Reference images are independently composed into a reusable group:

    reference images
        ↓
    individual transforms + masks
        ↓
    Reference Group
        ↓
    canonical canvas

Painting captures are also stored there:

    photographed painting
        ↓
    inverse perspective warp
        ↓
    canonical canvas

For checking the real painting, selected canonical layers are projected outward:

    canonical layer stack
        ↓
    current homography
        ↓
    detected physical canvas
        ↓
    photo or live camera view

That geometry and layer model should remain the central organising principle of the implementation.
