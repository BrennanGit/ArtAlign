// Runs in Chromium via page.evaluate. Every input is a sequence of oriented
// images. Labels use normalized observed coordinates in physical corner order.
export async function replay({ frames, aspect, labels, thumbnails }) {
  const { detectCanvasQuad, CanvasTracker } = await import('/src/cv.js');
  const tracker = new CanvasTracker();
  const results = [];
  let tracking = false;
  let lastDetection = -Infinity;
  try {
    for (const [index, url] of frames.entries()) {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Unable to read frame ${index}`);
      const image = await createImageBitmap(await response.blob(), { imageOrientation: 'from-image' });
      try {
        const { width, height } = image;
        const target = labels[index];
        const frame = { index, width, height, target };
        results.push(frame);
        // Detect independently of flow, at most once per second of labelled video.
        if (!index || (target !== undefined && index - lastDetection >= 8)) {
          lastDetection = index;
          const start = performance.now();
          const result = await detectCanvasQuad(image, aspect);
          frame.detect = {
            ms: performance.now() - start,
            confidence: result?.confidence ?? 0,
            quad: result?.confidence >= 0.2 ? result.quad : null,
          };
        }
        if (tracking) {
          const start = performance.now();
          const result = tracker.track(image);
          tracking = result.confidence >= 0.35;
          frame.track = {
            ms: performance.now() - start,
            confidence: result.confidence,
            features: result.trackedFeatures,
            quad: tracking ? result.quad : null,
            raw: tracking ? tracker.rawQuad : null,
          };
        }
        // Start from known corners to isolate tracking errors. After loss,
        // count the failure before reseeding at a labelled frame.
        if (!tracking && index < frames.length - 1) {
          const seed = target?.map(([x, y]) => ({ x, y })) ??
            (target === undefined && !Object.keys(labels).length ? frame.detect?.quad : null);
          if (seed) {
            frame.seedFeatures = await tracker.initialize(image, seed);
            tracking = frame.seedFeatures >= 8;
          }
        }
        if (thumbnails && (frame.detect || target !== undefined)) {
          const canvas = document.createElement('canvas');
          const scale = 420 / Math.max(width, height);
          canvas.width = Math.round(width * scale);
          canvas.height = Math.round(height * scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
          function outline(points, colour, dash) {
            if (!points) return;
            ctx.strokeStyle = colour;
            ctx.lineWidth = 2;
            ctx.setLineDash(dash);
            ctx.beginPath();
            for (const { x, y } of points) ctx.lineTo(x * canvas.width, y * canvas.height);
            ctx.closePath();
            ctx.stroke();
          }
          outline(frame.detect?.quad, '#ff502c', []);
          outline(frame.track?.quad, '#00edff', []);
          outline(target?.map(([x, y]) => ({ x, y })), '#ffff00', [5, 4]);
          frame.thumbnail = canvas.toDataURL('image/jpeg', 0.82);
        }
      } finally {
        image.close();
      }
    }
    return results;
  } finally {
    tracker.dispose();
  }
}
