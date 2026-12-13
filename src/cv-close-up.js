import { quadArea } from "./geometry.js";

// In close-up, the visible patch can occupy a single cell of the original
// painting. Distribute and measure the matches over that patch instead.
export function visibleGrid(pixels, width, height) {
  const xs = pixels.map(p => p.x), ys = pixels.map(p => p.y);
  const left = Math.max(0, Math.min(...xs));
  const top = Math.max(0, Math.min(...ys));
  const w = Math.max(1, Math.min(width, Math.max(...xs)) - left);
  const h = Math.max(1, Math.min(height, Math.max(...ys)) - top);
  return [1 / w, 0, -left / w, 0, 1 / h, -top / h, 0, 0, 1];
}

export function supportedMotion(quad, previous, points, frame) {
  // Do not extrapolate from a sliver, a single brush stroke or a clustered
  // hand. Check spread in *screen* space as well as the visible grid.
  if (points.length < 24) return false;
  let xx = 0, yy = 0, xy = 0, mx = 0, my = 0;
  const n = points.length / 2;
  for (let i = 0; i < points.length; i += 2) {
    const x = points[i] / frame.width;
    const y = points[i + 1] / frame.height;
    mx += x / n;
    my += y / n;
    xx += x * x / n;
    yy += y * y / n;
    xy += x * y / n;
  }
  const spread = (xx - mx * mx) * (yy - my * my) - (xy - mx * my) ** 2;
  if (spread < 0.00006) return false;
  const area = quadArea(quad);
  const growth = area / quadArea(previous);
  if (area > 16 || growth < 0.65 || growth > 1.55) return false;
  // A bad homography can send a distant corner through the horizon even
  // with low residuals around the image centre.
  return quad.every(({ x, y }, i) => {
    const a = previous[i];
    const b = previous[(i + 1) % 4];
    const c = quad[(i + 1) % 4];
    const scale = Math.hypot(c.x - x, c.y - y) / Math.hypot(b.x - a.x, b.y - a.y);
    return scale > 0.65 && scale < 1.5 && Math.hypot(x - a.x, y - a.y) < 0.35 * Math.max(1, Math.sqrt(area));
  });
}
