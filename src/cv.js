import { homographyFromQuad, invertHomography, isPlausibleQuad, projectPoint, smoothQuad } from "./geometry.js";
import { captureEdges, refineEdges } from "./cv-edges.js?runtime=2";

const OPEN_CV_URL = "https://docs.opencv.org/4.13.0/opencv.js";
const CV_WORKER_URL = new URL("./cv-worker.js?runtime=4", import.meta.url);
let openCvPromise = null;

export function loadOpenCv(url = OPEN_CV_URL) {
  if (globalThis.cv?.Mat) return Promise.resolve(normalizeOpenCv(globalThis.cv));
  if (openCvPromise) return openCvPromise;
  openCvPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const timeout = setTimeout(() => fail(new Error("OpenCV loading timed out. Manual corners remain available.")), 12000);
    const fail = (error) => {
      clearTimeout(timeout);
      script.remove();
      openCvPromise = null;
      reject(error);
    };
    script.src = url;
    script.async = true;
    script.onload = async () => {
      try {
        const candidate = globalThis.cv instanceof Promise ? await globalThis.cv : globalThis.cv;
        await waitForRuntime(candidate);
        clearTimeout(timeout);
        resolve(normalizeOpenCv(candidate));
      } catch (error) {
        fail(error);
      }
    };
    script.onerror = () => fail(new Error("OpenCV could not be loaded. Manual corners remain available."));
    document.head.append(script);
  });
  return openCvPromise;
}

export function trackingConfidence({ totalFeatures, trackedFeatures, meanError, quad, previousQuad, coverage = 1, closeUp = false }) {
  if (totalFeatures < 8 || trackedFeatures < 8 || trackedFeatures / totalFeatures < 0.35 || coverage < 0.36
    || !isPlausibleQuad(quad, 0.025) || (!closeUp && quad.some(({ x, y }) => x < -0.04 || x > 1.04 || y < -0.04 || y > 1.04))) return 0;
  const featureScore = Math.min(1, trackedFeatures / 40) * Math.min(1, trackedFeatures / totalFeatures);
  const errorScore = Math.max(0, 1 - meanError / 18);
  const movement = previousQuad
    ? quad.reduce((sum, point, index) => sum + distance(point, previousQuad[index]), 0) / 4
    : 0;
  const consistencyScore = Math.max(0, 1 - movement / 0.32);
  return Math.max(0, Math.min(1, featureScore * 0.42 + coverage * 0.14 + errorScore * 0.29 + consistencyScore * 0.15));
}

export function trackingScheduleDelay(processingMs, targetInterval = 60, minimumYield = 32) {
  const duration = Number.isFinite(processingMs) ? Math.max(0, processingMs) : 0;
  // Let the next video callback supply the remaining fraction of a frame.
  // Back off when processing itself takes a substantial part of the interval.
  return Math.max(minimumYield, targetInterval - duration, duration * 2);
}

export class CanvasTracker {
  constructor({ closeUp = false, maxDimension = closeUp ? 400 : 320, smoothing = 0.32 } = {}) {
    this.maxDimension = maxDimension;
    this.smoothing = smoothing;
    this.closeUp = closeUp;
    this.cv = null;
    this.previousGray = null;
    this.previousPoints = null;
    this.rawQuad = null;
    this.displayQuad = null;
    this.edges = null;
    this.surface = null;
  }

  async initialize(source, quad) {
    this.dispose();
    if (this.closeUp) {
      if (!isPlausibleQuad(quad) || !fullyVisible(quad)) throw new Error("Start with all four corners visible");
      this.detail = await import("./cv-close-up.js");
    }
    this.cv = await loadOpenCv();
    const frame = this.#sample(source);
    this.previousGray = grayscaleMat(this.cv, frame);
    this.rawQuad = quad.map((point) => ({ ...point }));
    this.displayQuad = this.rawQuad;
    this.previousPoints = this.#findFeatures(this.previousGray, this.rawQuad);
    if (!this.closeUp) this.edges = captureEdges(frame, this.rawQuad);
    return this.previousPoints.rows;
  }

  track(source) {
    if (!this.cv || !this.previousGray || !this.previousPoints || !this.rawQuad) {
      throw new Error("Canvas tracker is not initialized");
    }
    const frame = this.#sample(source);
    let currentGray = grayscaleMat(this.cv, frame);
    const nextPoints = new this.cv.Mat();
    const status = new this.cv.Mat();
    const errors = new this.cv.Mat();
    const returnedPoints = new this.cv.Mat();
    const backStatus = new this.cv.Mat();
    const backErrors = new this.cv.Mat();
    const inlierMask = new this.cv.Mat();
    const totalFeatures = this.previousPoints.rows;
    let homography = null;
    let sourcePoints = null;
    let destinationPoints = null;

    try {
      const failed = (trackedFeatures = 0) => ({ quad: this.displayQuad, confidence: 0, trackedFeatures });
      if (totalFeatures < 8 || frame.width !== this.previousGray.cols || frame.height !== this.previousGray.rows) {
        return failed();
      }
      const window = new this.cv.Size(17, 17);
      const criteria = new this.cv.TermCriteria(this.cv.TermCriteria_COUNT | this.cv.TermCriteria_EPS, 20, 0.01);
      this.cv.calcOpticalFlowPyrLK(
        this.previousGray, currentGray, this.previousPoints, nextPoints, status, errors, window, 2, criteria,
      );
      this.cv.calcOpticalFlowPyrLK(
        currentGray, this.previousGray, nextPoints, returnedPoints, backStatus, backErrors, window, 2, criteria,
      );
      const previous = [];
      const current = [];
      const goodErrors = [];
      for (let index = 0; index < status.rows; index += 1) {
        const error = errors.data32F[index];
        if (!status.data[index] || !backStatus.data[index] || !Number.isFinite(error) || error > 26) continue;
        const x = this.previousPoints.data32F[index * 2];
        const y = this.previousPoints.data32F[index * 2 + 1];
        const nx = nextPoints.data32F[index * 2];
        const ny = nextPoints.data32F[index * 2 + 1];
        if (Math.hypot(x - returnedPoints.data32F[index * 2], y - returnedPoints.data32F[index * 2 + 1]) > 1.4
          || nx < 2 || ny < 2 || nx >= frame.width - 2 || ny >= frame.height - 2) continue;
        previous.push(x, y);
        current.push(nx, ny);
        goodErrors.push(error);
      }
      const matches = goodErrors.length;
      if (matches < 8) return failed(matches);

      sourcePoints = this.cv.matFromArray(matches, 1, this.cv.CV_32FC2, previous);
      destinationPoints = this.cv.matFromArray(matches, 1, this.cv.CV_32FC2, current);
      homography = this.cv.findHomography(sourcePoints, destinationPoints, this.cv.RANSAC, 1.8, inlierMask, 500, 0.995);
      if (!homography || homography.empty()) return failed();

      const previousPixels = pixelQuad(this.rawQuad, frame.width, frame.height);
      const grid = this.#grid(previousPixels, frame.width, frame.height);
      const inlierPositions = [];
      const inlierPoints = [];
      let errorTotal = 0;
      for (let index = 0; index < matches; index += 1) {
        if (!inlierMask.data[index]) continue;
        inlierPositions.push(projectPoint(grid, { x: previous[index * 2], y: previous[index * 2 + 1] }));
        inlierPoints.push(current[index * 2], current[index * 2 + 1]);
        errorTotal += goodErrors[index];
      }
      const trackedFeatures = inlierPositions.length;
      const coverage = trackingCoverage(inlierPositions);
      const matrix = homography.data64F;
      const predicted = previousPixels.map((point) => projectPoint(matrix, point))
        .map(({ x, y }) => ({ x: x / frame.width, y: y / frame.height }));
      if (!isPlausibleQuad(predicted, 0.025)) return failed(trackedFeatures);
      if (this.detail && !this.detail.supportedMotion(predicted, this.rawQuad, inlierPoints, frame)) {
        return failed(trackedFeatures);
      }
      // An unseen edge cannot correct drift. Do not snap the extrapolated
      // plane onto a line in the painting when pushing in or pulling back.
      const refined = !this.closeUp ? refineEdges(frame, predicted, this.edges) : null;
      const candidate = isPlausibleQuad(refined, 0.025) ? refined : predicted;
      const confidence = trackingConfidence({
        totalFeatures,
        trackedFeatures,
        meanError: errorTotal / trackedFeatures,
        quad: candidate,
        previousQuad: this.rawQuad,
        coverage,
        closeUp: this.closeUp,
      });
      if (confidence <= 0) return failed(trackedFeatures);

      const displayed = pixelQuad(this.displayQuad, frame.width, frame.height);
      const motion = Math.max(...pixelQuad(candidate, frame.width, frame.height)
        .map((point, index) => distance(point, displayed[index])));
      const response = Math.max(this.smoothing, Math.min(1, motion / 6));
      const newPoints = trackedFeatures < 42 || coverage < 0.55
        ? this.#findFeatures(currentGray, candidate)
        : this.cv.matFromArray(trackedFeatures, 1, this.cv.CV_32FC2, inlierPoints);
      this.rawQuad = candidate;
      this.displayQuad = smoothQuad(this.displayQuad, candidate, response);
      this.previousGray.delete();
      this.previousPoints.delete();
      this.previousGray = currentGray;
      currentGray = null;
      this.previousPoints = newPoints;
      return { quad: this.displayQuad.map((point) => ({ ...point })), confidence, trackedFeatures };
    } finally {
      currentGray?.delete();
      nextPoints.delete();
      status.delete();
      errors.delete();
      returnedPoints.delete();
      backStatus.delete();
      backErrors.delete();
      inlierMask.delete();
      sourcePoints?.delete();
      destinationPoints?.delete();
      homography?.delete();
    }
  }

  dispose() {
    this.previousGray?.delete();
    this.previousPoints?.delete();
    this.previousGray = null;
    this.previousPoints = null;
    this.rawQuad = null;
    this.displayQuad = null;
    this.edges = null;
    this.surface = null;
  }

  #sample(source) {
    this.surface = sourceCanvas(source, this.maxDimension, this.surface);
    const { width, height } = this.surface;
    return this.surface.getContext("2d").getImageData(0, 0, width, height);
  }

  #grid(pixels, width, height) {
    return this.detail ? this.detail.visibleGrid(pixels, width, height) : invertHomography(homographyFromQuad(pixels));
  }

  #findFeatures(gray, quad) {
    const points = new this.cv.Mat();
    const mask = this.cv.Mat.zeros(gray.rows, gray.cols, this.cv.CV_8UC1);
    try {
      const pixels = pixelQuad(quad, gray.cols, gray.rows);
      const maskPixels = mask.data;
      for (let row = 2; row < gray.rows - 2; row += 1) {
        const crossings = [];
        for (let side = 0; side < 4; side += 1) {
          const a = pixels[side];
          const b = pixels[(side + 1) % 4];
          if ((a.y <= row && b.y > row) || (b.y <= row && a.y > row)) {
            crossings.push(a.x + (b.x - a.x) * (row - a.y) / (b.y - a.y));
          }
        }
        if (crossings.length !== 2) continue;
        const start = Math.max(2, Math.ceil(Math.min(...crossings)));
        const end = Math.min(gray.cols - 2, Math.floor(Math.max(...crossings)) + 1);
        if (start < end) maskPixels.fill(255, row * gray.cols + start, row * gray.cols + end);
      }
      this.cv.goodFeaturesToTrack(gray, points, 140, 0.001, 4, mask, 3, false, 0.04);
      const grid = this.#grid(pixels, gray.cols, gray.rows);
      const cellCounts = new Array(9).fill(0);
      const selected = [];
      for (let index = 0; index < points.rows; index += 1) {
        const x = points.data32F[index * 2];
        const y = points.data32F[index * 2 + 1];
        const cell = planeGridIndex(projectPoint(grid, { x, y }));
        if (cellCounts[cell] >= 9) continue;
        cellCounts[cell] += 1;
        selected.push(x, y);
      }
      return this.cv.matFromArray(selected.length / 2, 1, this.cv.CV_32FC2, selected);
    } finally {
      points.delete();
      mask.delete();
    }
  }
}

export function fullyVisible(quad) {
  return quad.every(({ x, y }) => x >= 0 && x <= 1 && y >= 0 && y <= 1);
}

function pixelQuad(quad, width, height) {
  return quad.map(({ x, y }) => ({ x: x * width, y: y * height }));
}

function planeGridIndex({ x, y }) {
  const column = Math.min(2, Math.max(0, Math.floor(3 * x)));
  const row = Math.min(2, Math.max(0, Math.floor(3 * y)));
  return row * 3 + column;
}

function trackingCoverage(points) {
  if (!points.length) return 0;
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const cells = new Set(points.map(planeGridIndex));
  return Math.min(1, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), cells.size / 6);
}

export async function rectifySource(source, quad, width, height) {
  const output = document.createElement("canvas");
  output.width = width;
  output.height = height;
  const gl = output.getContext("webgl", { alpha: false, antialias: true, preserveDrawingBuffer: true });
  if (!gl) throw new Error("WebGL is required to add a photo layer");
  let program, buffer, texture;
  try {
    program = createRectificationProgram(gl);
    gl.useProgram(program);
    const position = gl.getAttribLocation(program, "a_position");
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.uniform1i(gl.getUniformLocation(program, "u_source"), 0);
    gl.uniformMatrix3fv(gl.getUniformLocation(program, "u_homography"), false, transpose3(homographyFromQuad(quad)));
    gl.viewport(0, 0, width, height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.finish();
    return await canvasBlob(output);
  } finally {
    if (texture) gl.deleteTexture(texture);
    if (buffer) gl.deleteBuffer(buffer);
    if (program) gl.deleteProgram(program);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}

function sourceCanvas(source, maxDimension, canvas) {
  const sourceWidth = source.videoWidth || source.naturalWidth || source.width;
  const sourceHeight = source.videoHeight || source.naturalHeight || source.height;
  if (!sourceWidth || !sourceHeight) throw new Error("The image source is not ready");
  const scale = Math.min(1, maxDimension / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  if (!canvas) canvas = document.createElement("canvas");
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.globalCompositeOperation = "copy";
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

function grayscaleMat(cv, frame) {
  const source = cv.matFromImageData(frame);
  const gray = new cv.Mat();
  try {
    cv.cvtColor(source, gray, cv.COLOR_RGBA2GRAY);
    return gray;
  } finally {
    source.delete();
  }
}

function waitForRuntime(cv) {
  if (!cv) return Promise.reject(new Error("OpenCV did not expose a runtime"));
  if (cv.Mat) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const check = () => {
      if (cv.Mat) resolve();
      else if (Date.now() - startedAt > 15000) reject(new Error("OpenCV runtime initialization timed out"));
      else setTimeout(check, 40);
    };
    check();
  });
}

function normalizeOpenCv(cv) {
  if (cv && typeof cv.then === "function") cv.then = undefined;
  return cv;
}

function canvasBlob(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not encode rectified image")), "image/png"));
}

// Keep one successful worker warm briefly across Live retries. Stills,
// cancellations, errors and leaving the camera always release their worker.
let idleDetector;
let detectorExpiry;

export function releaseLiveDetector() {
  clearTimeout(detectorExpiry);
  idleDetector?.terminate();
  idleDetector = null;
}

export function detectCanvasQuad(source, expectedAspect = 1, maxDimension = 480, { signal, forTracking = false } = {}) {
  if (typeof Worker === "undefined") {
    return Promise.reject(new Error("Automatic detection is unavailable. Adjust corners manually."));
  }
  return new Promise((resolve, reject) => {
    const worker = (forTracking && idleDetector) || new Worker(CV_WORKER_URL);
    if (worker === idleDetector) {
      clearTimeout(detectorExpiry);
      idleDetector = null;
    }
    let frame;
    let workerReady = false;
    let trackerReady = false;
    let settled = false;
    const timeout = setTimeout(() => finish(reject, new Error("Automatic detection timed out. Adjust corners manually.")), 15000);
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      if (forTracking && callback === resolve) {
        releaseLiveDetector();
        worker.onmessage = worker.onerror = null;
        idleDetector = worker;
        detectorExpiry = setTimeout(releaseLiveDetector, 15000);
      } else worker.terminate();
      callback(value);
    };
    const abort = () => finish(reject, new DOMException("Detection cancelled", "AbortError"));
    if (signal?.aborted) return abort();
    signal?.addEventListener("abort", abort, { once: true });
    const sendFrame = () => {
      if (settled) return;
      try {
        frame = sourceCanvas(source, maxDimension);
        const { width, height } = frame;
        const pixels = frame.getContext("2d").getImageData(0, 0, width, height).data.buffer;
        worker.postMessage({ operation: "detect", openCvUrl: OPEN_CV_URL, width, height, pixels, expectedAspect }, [pixels]);
      } catch (error) {
        finish(reject, error);
      }
    };
    worker.onerror = (event) => finish(reject, new Error(event.message || "Automatic detection failed"));
    worker.onmessage = ({ data }) => {
      if (data.error) finish(reject, new Error(data.error));
      else if (data.ready) {
        workerReady = true;
        if (trackerReady) sendFrame();
      } else finish(resolve, forTracking && data.result ? { ...data.result, frame } : data.result);
    };
    if (forTracking) {
      // Load both runtimes before sampling the moving camera. The tracker must
      // start on the very same pixels as the detected corners.
      worker.postMessage({ operation: "prepare", openCvUrl: OPEN_CV_URL });
      loadOpenCv().then(() => {
        trackerReady = true;
        if (workerReady) sendFrame();
      }, error => finish(reject, error));
    } else sendFrame();
  });
}

function createRectificationProgram(gl) {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, `
    attribute vec2 a_position;
    varying vec2 v_uv;
    void main() {
      v_uv = (a_position + 1.0) * 0.5;
      gl_Position = vec4(a_position, 0.0, 1.0);
    }
  `);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, `
    precision mediump float;
    varying vec2 v_uv;
    uniform sampler2D u_source;
    uniform mat3 u_homography;
    void main() {
      vec2 canonical = vec2(v_uv.x, 1.0 - v_uv.y);
      vec3 projected = u_homography * vec3(canonical, 1.0);
      vec2 sourcePoint = projected.xy / projected.z;
      gl_FragColor = texture2D(u_source, sourcePoint);
    }
  `);
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  return program;
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}

function transpose3(matrix) {
  return new Float32Array([matrix[0], matrix[3], matrix[6], matrix[1], matrix[4], matrix[7], matrix[2], matrix[5], matrix[8]]);
}

function distance(first, second) {
  return Math.hypot(second.x - first.x, second.y - first.y);
}
