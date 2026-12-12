// Optical flow can slowly drift on a low-texture painting. Look for the
// original colour boundary near each predicted side, independently of flow.
const samples = 32;
const radius = 10;
const stride = 2 * radius + 1;

function sides({ width, height }, quad) {
  const pixels = quad.map(p => ({ x: p.x * width, y: p.y * height }));
  return pixels.map((a, i) => {
    const b = pixels[(i + 1) % 4];
    const dx = b.x - a.x, dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    return { a, dx, dy, nx: -dy / length, ny: dx / length };
  });
}

function pixelsOf(frame) {
  return frame.getContext("2d").getImageData(0, 0, frame.width, frame.height).data;
}

function indexAt(frame, side, t, offset) {
  const x = Math.floor(side.a.x + t * side.dx + offset * side.nx);
  const y = Math.floor(side.a.y + t * side.dy + offset * side.ny);
  if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) return -1;
  return (x + y * frame.width) * 4;
}

export function captureEdges(frame, quad) {
  const data = pixelsOf(frame);
  return sides(frame, quad).map(side => Array.from({ length: samples }, (_, i) => {
    const t = (i + 0.5) / samples;
    const inside = indexAt(frame, side, t, 3);
    const outside = indexAt(frame, side, t, -3);
    if (inside < 0 || outside < 0) return null;
    return [0, 1, 2].map(c => data[inside + c] - data[outside + c]);
  }));
}

function alignSide(frame, data, side, reference) {
  // Score signed gradients once, then vote on straight lines through them.
  // Each sample has bounded weight so a hand or a strong crossing edge
  // cannot drag a whole side onto a different object.
  const scores = new Float32Array(samples * stride);
  for (let i = 0; i < samples; i++) {
    const ref = reference[i];
    if (!ref) continue;
    const t = (i + 0.5) / samples;
    const length = Math.max(45, Math.hypot(...ref));
    for (let d = -radius; d <= radius; d++) {
      const inside = indexAt(frame, side, t, d + 1.5);
      const outside = indexAt(frame, side, t, d - 1.5);
      if (inside < 0 || outside < 0) continue;
      let dot = 0;
      for (let c = 0; c < 3; c++) dot += (data[inside + c] - data[outside + c]) * ref[c];
      scores[i * stride + d + radius] = Math.min(1, Math.max(0, dot / length / 85));
    }
  }

  let best = samples * 0.24;
  let start = 0, end = 0;
  for (let a = -radius; a <= radius; a++) {
    for (let b = -radius; b <= radius; b++) {
      let vote = -0.14 * (Math.abs(a) + Math.abs(b)) - 0.1 * Math.abs(b - a);
      for (let i = 0; i < samples; i++) {
        const offset = a + (b - a) * (i + 0.5) / samples;
        vote += scores[i * stride + radius + Math.round(offset)];
      }
      if (vote > best) {
        best = vote;
        start = a;
        end = b;
      }
    }
  }
  // Preserve sub-pixel flow when rounding a boundary can explain the difference.
  if (Math.max(Math.abs(start), Math.abs(end)) <= 1) start = end = 0;
  const { a, dx, dy, nx, ny } = side;
  return {
    x: a.x + start * nx, y: a.y + start * ny,
    dx: dx + (end - start) * nx, dy: dy + (end - start) * ny,
  };
}

export function refineEdges(frame, quad, reference) {
  const data = pixelsOf(frame);
  const lines = sides(frame, quad).map((side, i) => alignSide(frame, data, side, reference[i]));
  const corners = [];
  for (let i = 0; i < 4; i++) {
    const a = lines[i], b = lines[(i + 3) % 4];
    const det = a.dx * b.dy - a.dy * b.dx;
    if (!det) return null;
    const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / det;
    const x = a.x + t * a.dx, y = a.y + t * a.dy;
    if (Math.hypot(x - quad[i].x * frame.width, y - quad[i].y * frame.height) > radius * 1.6) return null;
    corners.push({ x: x / frame.width, y: y / frame.height });
  }
  return corners;
}
