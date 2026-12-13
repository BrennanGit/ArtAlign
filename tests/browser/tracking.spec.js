import { test, expect } from '@playwright/test';

const runtime = '.cache/opencv-4.13.0.js';

test('live corners follow a pan, settle on the target and reset on reacquisition', async ({ page }) => {
  page.on('pageerror', error => { throw error; });
  await page.route('https://docs.opencv.org/4.13.0/opencv.js', route =>
    route.fulfill({ path: runtime, contentType: 'application/javascript' }));
  await page.goto('/');
  const replay = await page.evaluate(async () => {
    const { CanvasTracker } = await import('/src/cv.js');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 320;
    const ctx = canvas.getContext('2d');
    const texture = ctx.createImageData(160, 160);
    let seed = 17;
    for (let i = 0; i < texture.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const grey = seed >>> 24;
      texture.data.set([grey, grey, grey, 255], i);
    }
    const frame = x => {
      ctx.fillRect(0, 0, 320, 320);
      ctx.putImageData(texture, x, 32);
      return canvas;
    };
    const quad = x => [
      { x: x / 320, y: 0.1 }, { x: x / 320 + 0.5, y: 0.1 },
      { x: x / 320 + 0.5, y: 0.6 }, { x: x / 320, y: 0.6 },
    ];
    const error = (points, x) => Math.max(...points.map((p, i) =>
      320 * Math.hypot(p.x - quad(x)[i].x, p.y - quad(x)[i].y)));
    const tracker = new CanvasTracker();
    try {
      await tracker.initialize(frame(32), quad(32));
      const samples = [];
      for (let step = 1; step <= 20; step++) {
        const x = 32 + 2 * Math.min(step, 10);
        const { quad: displayed, confidence } = tracker.track(frame(x));
        samples.push({ confidence, displayError: error(displayed, x),
          motionError: error(tracker.rawQuad, x) });
      }
      await tracker.initialize(frame(90), quad(90));
      const reset = tracker.track(frame(90));
      return { samples, resetError: error(reset.quad, 90) };
    } finally {
      tracker.dispose();
    }
  });
  const { samples, resetError } = replay;
  console.log('Pan end, hold end, reset error (px)', samples[9], samples[19], resetError);
  expect(Math.min(...samples.map(s => s.confidence))).toBeGreaterThanOrEqual(0.35);
  expect(samples[19].displayError).toBeLessThan(0.5);
  expect(Math.max(...samples.map(s => s.motionError))).toBeLessThan(0.5);
  expect(samples[9].displayError).toBeGreaterThan(1);
  expect(samples[9].displayError).toBeLessThan(5);
  expect(resetError).toBeLessThan(0.5);
});

async function startTestCamera(page) {
  page.on('pageerror', error => { throw error; });
  // Isolate the camera-to-capture path with known detection and tracker results.
  await page.route('**/src/cv-worker.js*', route => route.fulfill({
    contentType: 'application/javascript',
    body: `let ready = false;
      onmessage = ({ data }) => {
        if (data.operation === 'prepare') {
          ready = true;
          return postMessage({ ready });
        }
        if (!ready || new Uint8Array(data.pixels)[0] < 240) return postMessage({ error: 'Wrong detector frame' });
        postMessage({ result: {
          confidence: 1, quad: [{x:0,y:0}, {x:0.5,y:0}, {x:0.5,y:1}, {x:0,y:1}]
        }});
      };`,
  }));
  await page.goto('/');
  await page.evaluate(async () => {
    const { CanvasTracker } = await import('/src/cv.js?runtime=7');
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    navigator.mediaDevices.getUserMedia = async () => {
      const stream = canvas.captureStream(10);
      const timer = setInterval(() => {
        if (!stream.active) clearInterval(timer);
        ctx.fillStyle = 'red';
        ctx.fillRect(0, 0, 160, 160);
        ctx.fillStyle = 'blue';
        ctx.fillRect(160, 0, 160, 160);
      }, 100);
      return stream;
    };
    window.cv = { Mat: class {} };
    CanvasTracker.prototype.initialize = async function (source, quad) {
      // Optical flow must seed from the frozen detection frame, even if the
      // video has advanced while the worker was running.
      if (!(source instanceof HTMLCanvasElement) ||
          source.getContext('2d').getImageData(0, 0, 1, 1).data[0] < 240) {
        throw new Error('Wrong tracker frame');
      }
      this.displayQuad = quad;
      this.rawQuad = quad.map(({ x, y }) => ({ x: x + 0.5, y }));
      return 60;
    };
    CanvasTracker.prototype.track = function () {
      if (this.closeUp) {
        this.rawQuad = this.displayQuad = [{ x: -0.2, y: -0.2 }, { x: 1.2, y: -0.2 },
          { x: 1.2, y: 1.2 }, { x: -0.2, y: 1.2 }];
        if (window.loseTrack) return { confidence: 0, trackedFeatures: 0 };
      }
      return { quad: this.displayQuad, confidence: 1, trackedFeatures: 60 };
    };
  });
  await page.locator('#newProjectButton').click();
  await page.getByText('Create project', { exact: true }).click();
  await page.locator('#viewButton').click();
  await page.locator('#liveButton').click();
  await expect(page.locator('#trackingLabel')).toHaveText('Tracking canvas 100%');
}

test('close-up blocks cropped capture and waits for the whole canvas after loss', async ({ page }) => {
  await startTestCamera(page);
  const toggle = page.locator('#closeUpButton');
  await toggle.click();
  await expect(toggle).toHaveText('End close-up');
  await expect(page.locator('#trackingLabel')).toHaveText('Tracking close-up 100%');
  await page.locator('#layersButton').click();
  const message = page.waitForEvent('dialog').then(async dialog => {
    await dialog.accept();
    return dialog.message();
  });
  await page.locator('[data-action="capture"]').click();
  expect(await message).toContain('whole painting');
  await page.locator('[data-action="close-panel"]').click();
  await page.evaluate(() => { window.loseTrack = true; });
  await expect(toggle).toHaveText('Find canvas');
  await page.evaluate(() => { window.loseTrack = false; });
  await expect(page.locator('#opencvIssueMessage')).toHaveText(/Pull back/);
  await toggle.click();
  await expect(page.locator('#trackingLabel')).toHaveText('Tracking canvas 100%');
  await expect(toggle).toHaveText('Close-up');
  await page.locator('#layersButton').click();
  await page.locator('[data-action="edit-corners"]').click();
  await page.locator('[data-action="close-panel"]').click();
  await toggle.click();
  await expect(page.locator('#trackingLabel')).toHaveText('Tracking close-up 100%');
  await toggle.click();
  await expect(page.locator('#trackingLabel')).toHaveText('Tracking canvas 100%');
});

test('live capture samples the tracked plane while the overlay is still catching up', async ({ page }) => {
  await startTestCamera(page);
  await page.locator('#layersButton').click();
  await page.locator('[data-action="capture"]').click();
  await expect(page.locator('.layer-name strong', { hasText: 'Capture 01' })).toBeVisible();
  const blue = await page.locator('#editorCanvas').evaluate(canvas =>
    canvas.getContext('2d').getImageData(canvas.width / 2, canvas.height / 2, 1, 1).data[2]);
  expect(blue).toBeGreaterThan(240);
});

test('live registration follows a moving painting against a stationary textured wall', async ({ page }) => {
  await page.route('https://docs.opencv.org/4.13.0/opencv.js', route =>
    route.fulfill({ path: runtime, contentType: 'application/javascript' }));
  await page.goto('/');
  const replay = await page.evaluate(async () => {
    const { CanvasTracker, detectCanvasQuad } = await import('/src/cv.js');
    const scene = document.createElement('canvas');
    scene.width = 480;
    scene.height = 360;
    const ctx = scene.getContext('2d');
    const draw = x => {
      ctx.fillStyle = '#919191';
      ctx.fillRect(0, 0, 480, 360);
      // Stronger features than those on the painting, outside its plane.
      ctx.fillStyle = '#222';
      for (let y = 4; y < 360; y += 16) {
        for (let x = 4; x < 480; x += 16) {
          if (x < 80 || x > 395 || y < 45 || y > 310) ctx.fillRect(x, y, 7, 7);
        }
      }
      // The border differs from the wall in colour but has the same luma.
      ctx.fillStyle = '#c68d1c';
      ctx.fillRect(x, 75, 240, 210);
      ctx.fillStyle = '#9e7228';
      for (let i = 0; i < 90; i++) ctx.fillRect(x + 15 + (i * 97) % 200, 90 + (i * 43) % 170, 8, 9);
    };
    const error = (quad, x) => Math.max(...quad.map((p, i) =>
      Math.hypot(p.x * 480 - x - (i === 1 || i === 2 ? 240 : 0), p.y * 360 - (i < 2 ? 75 : 285))));
    draw(100);
    const detection = await detectCanvasQuad(scene, 240 / 210, 480, { forTracking: true });
    if (!detection) throw new Error('Missed the colour boundary');
    const tracker = new CanvasTracker();
    try {
      draw(106);
      await tracker.initialize(detection.frame, detection.quad);
      const samples = [];
      for (let x = 106; x <= 148; x += 6) {
        draw(x);
        const result = tracker.track(scene);
        samples.push({ confidence: result.confidence, error: error(tracker.rawQuad, x) });
      }
      ctx.fillStyle = '#919191';
      ctx.fillRect(0, 0, 480, 360);
      const lost = tracker.track(scene);
      return { initial: error(detection.quad, 100), samples, lost: lost.confidence };
    } finally {
      tracker.dispose();
    }
  });
  console.log('Colour boundary and motion', replay);
  expect(replay.initial).toBeLessThan(5);
  expect(Math.min(...replay.samples.map(s => s.confidence))).toBeGreaterThanOrEqual(0.35);
  expect(Math.max(...replay.samples.map(s => s.error))).toBeLessThan(6);
  expect(replay.lost).toBeLessThan(0.35);
});
