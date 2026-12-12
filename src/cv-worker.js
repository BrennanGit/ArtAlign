self.onmessage = async (event) => {
  const { openCvUrl, width, height, pixels, expectedAspect } = event.data;
  try {
    const cv = await loadOpenCv(openCvUrl);
    if (event.data.operation === "prepare") {
      self.postMessage({ ready: true });
      return;
    }
    const result = detectCanvasQuad(cv, width, height, pixels, expectedAspect);
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error?.message || String(error) });
  }
};

let openCvPromise = null;

function loadOpenCv(url) {
  if (self.cv?.Mat) return Promise.resolve(normalizeOpenCv(self.cv));
  if (openCvPromise) return openCvPromise;
  openCvPromise = new Promise((resolve, reject) => {
    try {
      self.importScripts(url);
    } catch (error) {
      reject(error);
      return;
    }
    if (self.cv instanceof Promise) {
      self.cv.then((candidate) => waitForRuntime(candidate).then(() => resolve(normalizeOpenCv(candidate)), reject), reject);
      return;
    }
    waitForRuntime(self.cv).then(() => resolve(normalizeOpenCv(self.cv)), reject);
  });
  return openCvPromise;
}

function normalizeOpenCv(cv) {
  if (cv && typeof cv.then === "function") cv.then = undefined;
  return cv;
}

function waitForRuntime(cv) {
  if (!cv) return Promise.reject(new Error("OpenCV did not expose a worker runtime"));
  if (cv.Mat) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const check = () => {
      if (cv.Mat) resolve();
      else if (Date.now() - startedAt > 12000) reject(new Error("OpenCV worker initialization timed out"));
      else setTimeout(check, 40);
    };
    check();
  });
}

function detectCanvasQuad(cv, width, height, pixels, expectedAspect) {
  const image = new Uint8Array(pixels);
  const channels = [];
  const masks = [];
  const candidates = [];
  const lines = [];
  const edges = new cv.Mat();
  const closed = new cv.Mat();
  const segments = new cv.Mat();
  const approximation = new cv.Mat();
  const hierarchy = new cv.Mat();
  const kernel = cv.Mat.ones(5, 5, cv.CV_8U);
  try {
    for (let index = 0; index < 3; index += 1) {
      channels.push(new cv.Mat(height, width, cv.CV_8U));
      masks.push(new cv.Mat());
    }
    const [gray, yellowBlue, redGreen] = channels.map(channel => channel.data);
    for (let i = 0; i < gray.length; i += 1) {
      const red = image[i * 4];
      const green = image[i * 4 + 1];
      const blue = image[i * 4 + 2];
      gray[i] = (77 * red + 150 * green + 29 * blue) >> 8;
      yellowBlue[i] = 128 + ((red + green - 2 * blue) >> 2);
      redGreen[i] = 128 + ((red - green) >> 1);
    }

    const size = Math.max(width, height);
    for (let i = 0; i < channels.length; i += 1) {
      cv.GaussianBlur(channels[i], channels[i], new cv.Size(5, 5), 0, 0, cv.BORDER_DEFAULT);
      cv.Canny(channels[i], masks[i], i === 0 ? 14 : 7, i === 0 ? 40 : 20);
    }
    cv.bitwise_or(masks[0], masks[1], edges);
    cv.bitwise_or(edges, masks[2], edges);

    for (const mask of [masks[0], masks[1], edges]) {
      const contours = new cv.MatVector();
      try {
        cv.morphologyEx(mask, closed, cv.MORPH_CLOSE, kernel);
        cv.findContours(closed, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
        for (let i = 0; i < contours.size(); i += 1) {
          const contour = contours.get(i);
          try {
            if (Math.abs(cv.contourArea(contour)) < width * height * 0.022) continue;
            const perimeter = cv.arcLength(contour, true);
            for (const fraction of [0.012, 0.022, 0.035]) {
              cv.approxPolyDP(contour, approximation, perimeter * fraction, true);
              if (approximation.rows !== 4 || !cv.isContourConvex(approximation)) continue;
              candidates.push(orderCorners(Array.from({ length: 4 }, (_, j) => ({
                x: approximation.data32S[j * 2],
                y: approximation.data32S[j * 2 + 1],
              }))));
            }
          } finally {
            contour.delete();
          }
        }
      } finally {
        contours.delete();
      }

      cv.HoughLinesP(mask, segments, 1, Math.PI / 360, Math.round(size * 0.043), size * 0.085, size * 0.027);
      const values = segments.data32S;
      for (let i = 0; i < values.length; i += 4) {
        lines.push(makeLine({ x: values[i], y: values[i + 1] }, { x: values[i + 2], y: values[i + 3] }));
      }
    }

    addRegionQuads(cv, channels, candidates, lines, width, height);
    const evidence = channels.map(channel => channel.data);
    return selectQuad(candidates, lines, evidence, width, height, expectedAspect);
  } finally {
    for (const mat of [...channels, ...masks, edges, closed, segments, approximation, hierarchy, kernel]) mat.delete();
  }
}

// A region can suggest a boundary whose edge map has gaps, for example when a
// hand covers a corner or a canvas meets a similarly bright background.
function addRegionQuads(cv, channels, candidates, lines, width, height) {
  const mask = new cv.Mat();
  const hierarchy = new cv.Mat();
  const hull = new cv.Mat();
  const polygon = new cv.Mat();
  const kernel = cv.Mat.ones(7, 7, cv.CV_8U);
  const minArea = width * height * 0.034;
  const minLength = Math.min(width, height) * 0.13;
  try {
    for (const channel of channels.slice(0, 2)) {
      const values = regionThresholds(channel.data);
      for (const value of values) {
        for (const type of [cv.THRESH_BINARY, cv.THRESH_BINARY_INV]) {
          const contours = new cv.MatVector();
          try {
            cv.threshold(channel, mask, value, 255, type);
            cv.morphologyEx(mask, mask, cv.MORPH_OPEN, kernel);
            cv.morphologyEx(mask, mask, cv.MORPH_CLOSE, kernel);
            cv.findContours(mask, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
            for (let i = 0; i < contours.size(); i += 1) {
              const contour = contours.get(i);
              try {
                const area = Math.abs(cv.contourArea(contour));
                if (area < minArea || area > width * height * 0.85) continue;
                cv.convexHull(contour, hull, false, true);
                if (area < Math.abs(cv.contourArea(hull)) * 0.63) continue;
                const perimeter = cv.arcLength(hull, true);
                for (const fraction of [0.008, 0.016, 0.028]) {
                  cv.approxPolyDP(hull, polygon, perimeter * fraction, true);
                  const points = Array.from({ length: polygon.rows }, (_, j) => ({
                    x: polygon.data32S[j * 2],
                    y: polygon.data32S[j * 2 + 1],
                  }));
                  if (points.length === 4) candidates.push(orderCorners(points));
                  if (fraction !== 0.008 || points.length > 8) continue;
                  for (let j = 0; j < points.length; j += 1) {
                    const a = points[j];
                    const b = points[(j + 1) % points.length];
                    if (distance(a, b) >= minLength && inFrame(a, width, height) && inFrame(b, width, height)) {
                      lines.push(makeLine(a, b));
                    }
                  }
                }
              } finally {
                contour.delete();
              }
            }
          } finally {
            contours.delete();
          }
        }
      }
    }
  } finally {
    for (const mat of [mask, hierarchy, hull, polygon, kernel]) mat.delete();
  }
}

function regionThresholds(data) {
  const bins = new Uint32Array(256);
  for (const value of data) bins[value] += 1;
  const quantiles = [0.19, 0.34, 0.51, 0.66, 0.80, 0.90];
  const thresholds = [];
  let count = 0;
  let next = 0;
  for (let value = 0; value < bins.length && next < quantiles.length; value += 1) {
    count += bins[value];
    while (next < quantiles.length && count >= quantiles[next] * data.length) {
      if (!thresholds.length || value - thresholds.at(-1) > 5) thresholds.push(value);
      next += 1;
    }
  }
  return thresholds;
}

function makeLine(a, b) {
  const length = distance(a, b);
  const x = (b.x - a.x) / length;
  const y = (b.y - a.y) / length;
  return { a, b, x, y, offset: x * a.y - y * a.x, length };
}

function lineDistance(line, point) {
  return line.x * point.y - line.y * point.x - line.offset;
}

function directionMatch(first, second) {
  return Math.abs(first.x * second.x + first.y * second.y);
}

function intersect(first, second) {
  const determinant = first.x * second.y - first.y * second.x;
  return {
    x: (first.offset * second.x - second.offset * first.x) / determinant,
    y: (first.offset * second.y - second.offset * first.y) / determinant,
  };
}

function segmentCoverage(line, a, b) {
  const start = (a.x - line.a.x) * line.x + (a.y - line.a.y) * line.y;
  const end = (b.x - line.a.x) * line.x + (b.y - line.a.y) * line.y;
  return (Math.min(line.length, Math.max(start, end)) - Math.max(0, Math.min(start, end))) / Math.abs(end - start);
}

function addLineQuads(candidates, segments, channels, width, height) {
  const lines = [];
  const minSide = Math.min(width, height);
  for (const segment of segments) {
    const support = sideSupport(segment, channels, width, height, 11);
    segment.priority = support * Math.sqrt(Math.min(segment.length, minSide));
  }
  for (const segment of segments.sort((first, second) => second.priority - first.priority)) {
    if (lines.some(line => directionMatch(segment, line) > 0.999 &&
      Math.abs(lineDistance(line, segment.a)) < 3 && Math.abs(lineDistance(line, segment.b)) < 3)) continue;
    lines.push(segment);
    if (lines.length === 38) break;
  }

  const opposite = [];
  for (let i = 0; i < lines.length; i += 1) {
    const first = lines[i];
    for (let j = i + 1; j < lines.length; j += 1) {
      const second = lines[j];
      if (directionMatch(first, second) < 0.78 ||
        Math.abs(lineDistance(first, second.a) + lineDistance(first, second.b)) < minSide * 0.20) continue;
      opposite.push([first, second]);
    }
  }

  for (let i = 0; i < opposite.length; i += 1) {
    const [a, c] = opposite[i];
    for (let j = i + 1; j < opposite.length; j += 1) {
      const [b, d] = opposite[j];
      if (directionMatch(a, b) > 0.86 || directionMatch(a, d) > 0.86 ||
        directionMatch(c, b) > 0.86 || directionMatch(c, d) > 0.86) continue;
      const ab = intersect(a, b);
      const bc = intersect(b, c);
      const cd = intersect(c, d);
      const da = intersect(d, a);
      const quad = [ab, bc, cd, da];
      if (!quad.every(point => inFrame(point, width, height))) continue;
      if (segmentCoverage(b, ab, bc) < 0.30 || segmentCoverage(c, bc, cd) < 0.30 ||
        segmentCoverage(d, cd, da) < 0.30 || segmentCoverage(a, da, ab) < 0.30) continue;
      candidates.push(orderCorners(quad));
    }
  }
}

function selectQuad(candidates, lines, channels, width, height, expectedAspect) {
  addLineQuads(candidates, lines, channels, width, height);
  const evaluated = new Set();
  const shortlist = [];
  for (const quad of candidates) {
    const geometry = quadGeometry(quad, width, height, expectedAspect);
    if (!geometry) continue;
    const key = quad.map(p => `${Math.round(p.x / 4)},${Math.round(p.y / 4)}`).join(':');
    if (evaluated.has(key)) continue;
    evaluated.add(key);
    const score = boundaryScore(quad, channels, width, height, 15) * geometry.weight;
    if (score < 0.28 || (shortlist.length === 12 && score <= shortlist.at(-1).score)) continue;
    shortlist.push({ quad, score });
    shortlist.sort((first, second) => second.score - first.score);
    if (shortlist.length > 12) shortlist.pop();
  }

  let best = null;
  for (const candidate of shortlist) {
    const refined = refineQuad(candidate.quad, channels, width, height);
    for (const quad of [candidate.quad, refined]) {
      const geometry = quadGeometry(quad, width, height, expectedAspect);
      if (!geometry) continue;
      const support = boundaryScore(quad, channels, width, height, 29);
      const score = support * geometry.weight;
      if (best && best.score >= score) continue;
      best = { quad: geometry.quad, score };
    }
  }
  // Reject a plausible-looking shape when the material boundaries are
  // too weak or the perspective and physical aspect disagree.
  if (!best || best.score < 0.67) return null;
  const confidence = Math.min(0.95, 0.2 + (best.score - 0.44) * 1.15);
  return { quad: best.quad.map(p => ({ x: p.x / width, y: p.y / height })), confidence };
}

function quadGeometry(quad, width, height, expectedAspect) {
  // One touching corner is possible under perspective. An entire touching
  // edge is an image boundary, whose true corners cannot be extrapolated.
  if (!quad.every(point => point.x >= 0 && point.y >= 0 && point.x <= width - 1 && point.y <= height - 1)) return null;
  if (quad.filter(point => !inFrame(point, width, height)).length > 1) return null;
  const area = quad.reduce((sum, a, i) => {
    const b = quad[(i + 1) % 4];
    return sum + a.x * b.y - a.y * b.x;
  }, 0) / (2 * width * height);
  if (area < 0.036 || area > 0.89) return null;

  const sides = quad.map((a, i) => makeLine(a, quad[(i + 1) % 4]));
  if (sides.some((side, i) => {
    const next = sides[(i + 1) % 4];
    return side.length < Math.min(width, height) * 0.10 || side.x * next.y - side.y * next.x < 0.23;
  })) return null;

  const centre = quad.reduce((p, q) => ({ x: p.x + q.x / 4, y: p.y + q.y / 4 }), { x: 0, y: 0 });
  const { ratio, skew } = projectedShape(quad, width, height);
  if (skew > 0.32) return null;
  const aspectError = Math.abs(Math.log(ratio / expectedAspect));
  const turnedError = Math.abs(Math.log(1 / (ratio * expectedAspect)));
  const turned = aspectError > turnedError + 0.19 && Math.abs(Math.log(ratio)) > 0.16;
  const error = turned ? turnedError : aspectError;
  if (error > 0.65) return null;
  const position = Math.hypot(centre.x / width - 0.5, centre.y / height - 0.5);
  const weight = Math.min(1.1, (area / 0.14) ** 0.16) * Math.exp(-error * 1.5 - skew * 2.6 - position * 0.8);
  return { quad: turned ? [...quad.slice(1), quad[0]] : quad, weight };
}

// Undo the projected foreshortening before comparing physical dimensions.
// The first two homography columns describe the directions of the sheet's
// axes. A centred pinhole camera makes those directions orthogonal. Bound
// the estimated focal length because almost parallel edges make it unstable.
function projectedShape([a, b, c, d], width, height) {
  const bx = b.x - c.x;
  const by = b.y - c.y;
  const dx = d.x - c.x;
  const dy = d.y - c.y;
  const cx = a.x - b.x + c.x - d.x;
  const cy = a.y - b.y + c.y - d.y;
  const det = bx * dy - dx * by;
  const g = (cx * dy - dx * cy) / det;
  const h = (bx * cy - cx * by) / det;
  const ux = b.x - a.x + g * (b.x - width / 2);
  const uy = b.y - a.y + g * (b.y - height / 2);
  const vx = d.x - a.x + h * (d.x - width / 2);
  const vy = d.y - a.y + h * (d.y - height / 2);
  const size = Math.max(width, height);
  const planarDot = ux * vx + uy * vy;
  const inferredSquare = -planarDot / (g * h);
  const focal = Number.isFinite(inferredSquare) && inferredSquare > 0
    ? Math.max(size * 0.45, Math.min(size * 1.35, Math.sqrt(inferredSquare)))
    : size * 0.8;
  const horizontal = Math.hypot(ux, uy, focal * g);
  const vertical = Math.hypot(vx, vy, focal * h);
  return { ratio: horizontal / vertical, skew: Math.abs(planarDot + focal * focal * g * h) / (horizontal * vertical) };
}

function inFrame(point, width, height) {
  return point.x >= 1 && point.y >= 1 && point.x < width - 1 && point.y < height - 1;
}

function channelStep(channels, width, height, x, y, nx, ny, offset, radius) {
  const ax = Math.round(x + nx * (offset + radius));
  const ay = Math.round(y + ny * (offset + radius));
  const bx = Math.round(x + nx * (offset - radius));
  const by = Math.round(y + ny * (offset - radius));
  if (ax < 0 || ax >= width || ay < 0 || ay >= height || bx < 0 || bx >= width || by < 0 || by >= height) {
    return [0, 0, 0];
  }
  const a = ay * width + ax;
  const b = by * width + bx;
  return [channels[0][a] - channels[0][b], 1.7 * (channels[1][a] - channels[1][b]),
    1.7 * (channels[2][a] - channels[2][b])];
}

function boundaryScore(quad, channels, width, height, count) {
  const scores = quad.map((a, i) => sideSupport(makeLine(a, quad[(i + 1) % 4]), channels, width, height, count));
  scores.sort((a, b) => a - b);
  if (scores[0] < 0.095 || scores[1] < 0.25) return 0;
  return 0.35 * scores[0] + 0.30 * scores[1] + 0.20 * scores[2] + 0.15 * scores[3];
}

function sideSupport(side, channels, width, height, count) {
  const { a, b } = side;
  let coverage = 0;
  let coherenceX = 0;
  let coherenceY = 0;
  let coherenceZ = 0;
  for (let j = 0; j < count; j += 1) {
    const t = 0.06 + 0.88 * (j + 0.5) / count;
    const x = a.x * (1 - t) + b.x * t;
    const y = a.y * (1 - t) + b.y * t;
    const [l, u, v] = channelStep(channels, width, height, x, y, -side.y, side.x, 0, 3.2);
    const strength = Math.sqrt(l * l + u * u + v * v);
    const value = Math.min(1, strength / 30);
    coverage += value;
    if (strength > 0) {
      coherenceX += l * value / strength;
      coherenceY += u * value / strength;
      coherenceZ += v * value / strength;
    }
  }
  const consistency = Math.hypot(coherenceX, coherenceY, coherenceZ) / Math.max(1, coverage);
  return coverage / count * (0.4 + 0.6 * consistency);
}

function refineQuad(quad, channels, width, height) {
  const sides = quad.map((a, i) => {
    const b = quad[(i + 1) % 4];
    const line = makeLine(a, b);
    const points = [];
    for (let j = 0; j < 25; j += 1) {
      const t = 0.10 + 0.8 * (j + 0.5) / 25;
      const x = a.x * (1 - t) + b.x * t;
      const y = a.y * (1 - t) + b.y * t;
      let offset = 0;
      let strength = 0;
      for (let k = -6; k <= 6; k += 1) {
        const [l, u, v] = channelStep(channels, width, height, x, y, -line.y, line.x, k, 1.8);
        const score = Math.sqrt(l * l + u * u + v * v) - Math.abs(k) * 0.4;
        if (score > strength) {
          offset = k;
          strength = score;
        }
      }
      if (strength >= 5) points.push({ t, offset });
    }
    if (points.length < 10) return line;
    const sorted = points.map(point => point.offset).sort((first, second) => first - second);
    const median = sorted[Math.floor(sorted.length / 2)];
    const nearby = points.filter(point => Math.abs(point.offset - median) <= 2);
    if (nearby.length < 9) return line;
    const meanT = nearby.reduce((sum, p) => sum + p.t, 0) / nearby.length;
    const meanOffset = nearby.reduce((sum, p) => sum + p.offset, 0) / nearby.length;
    const variance = nearby.reduce((sum, p) => sum + (p.t - meanT) ** 2, 0);
    const covariance = nearby.reduce((sum, p) => sum + (p.t - meanT) * (p.offset - meanOffset), 0);
    const slope = covariance / Math.max(variance, 0.30);
    const left = meanOffset - slope * meanT;
    const right = left + slope;
    return makeLine({ x: a.x - line.y * left, y: a.y + line.x * left },
      { x: b.x - line.y * right, y: b.y + line.x * right });
  });
  return sides.map((line, i) => intersect(sides[(i + 3) % 4], line));
}

function orderCorners(points) {
  const centre = points.reduce((sum, point) => ({ x: sum.x + point.x / 4, y: sum.y + point.y / 4 }), { x: 0, y: 0 });
  const ordered = [...points].sort((first, second) => Math.atan2(first.y - centre.y, first.x - centre.x) - Math.atan2(second.y - centre.y, second.x - centre.x));
  const start = ordered.reduce((best, point, index) => point.x + point.y < ordered[best].x + ordered[best].y ? index : best, 0);
  return [...ordered.slice(start), ...ordered.slice(0, start)];
}

function distance(first, second) {
  return Math.hypot(second.x - first.x, second.y - first.y);
}
