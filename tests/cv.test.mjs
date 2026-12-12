import test from "node:test";
import assert from "node:assert/strict";

import { loadOpenCv, trackingConfidence, trackingScheduleDelay } from "../src/cv.js";

const square = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.9, y: 0.9 },
  { x: 0.1, y: 0.9 },
];

test("OpenCV thenable runtimes resolve without hanging", async () => {
  const previousCv = globalThis.cv;
  const runtime = {
    Mat: class Mat {},
    then(resolve) {
      resolve(this);
    },
  };
  globalThis.cv = runtime;
  try {
    const loaded = await Promise.race([
      loadOpenCv(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("OpenCV runtime test timed out")), 1000)),
    ]);
    assert.equal(loaded, runtime);
    assert.equal(runtime.then, undefined);
  } finally {
    if (previousCv === undefined) delete globalThis.cv;
    else globalThis.cv = previousCv;
  }
});

test("tracking confidence rewards stable, numerous low-error features", () => {
  const stable = trackingConfidence({ totalFeatures: 60, trackedFeatures: 52, meanError: 2, quad: square, previousQuad: square });
  const noisy = trackingConfidence({ totalFeatures: 60, trackedFeatures: 12, meanError: 18, quad: square, previousQuad: square });
  assert.ok(stable > 0.8);
  assert.ok(noisy < stable);
});

test("tracking confidence rejects sparse or implausible updates", () => {
  const crossed = [square[0], square[2], square[1], square[3]];
  assert.equal(trackingConfidence({ totalFeatures: 60, trackedFeatures: 7, meanError: 1, quad: square, previousQuad: square }), 0);
  assert.equal(trackingConfidence({ totalFeatures: 60, trackedFeatures: 50, meanError: 1, quad: crossed, previousQuad: square }), 0);
});

test("tracking confidence requires distributed support on a visible plane", () => {
  const evidence = { totalFeatures: 60, trackedFeatures: 52, meanError: 1, quad: square, previousQuad: square };
  assert.equal(trackingConfidence({ ...evidence, coverage: 0.2 }), 0);
  assert.equal(trackingConfidence({ ...evidence, trackedFeatures: 18 }), 0);
  const clipped = square.map(({ x, y }) => ({ x: x + 0.2, y }));
  assert.equal(trackingConfidence({ ...evidence, quad: clipped }), 0);
});

test("tracking cadence always yields and targets a bounded sample rate", () => {
  assert.equal(trackingScheduleDelay(20), 105);
  assert.equal(trackingScheduleDelay(100), 80);
  assert.equal(trackingScheduleDelay(Number.NaN), 125);
});
