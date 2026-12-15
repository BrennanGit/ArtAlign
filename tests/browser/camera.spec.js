import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', error => { throw error; });
  // Keep detection pending while camera changes invalidate the previous view.
  await page.route('**/src/cv-worker.js*', route => route.fulfill({
    contentType: 'application/javascript', body: 'onmessage = () => {};',
  }));
  await page.goto('/');
  await page.evaluate(() => {
    window.cv = { Mat: class {} };
    const devices = [
      { kind: 'videoinput', deviceId: 'rear', label: 'Back Camera' },
      { kind: 'audioinput', deviceId: 'mic', label: 'Microphone' },
      { kind: 'videoinput', deviceId: 'wide', label: 'Ultra Wide Camera' },
    ];
    const state = window.cameras = { requests: [], tracks: [], zooms: [] };
    navigator.mediaDevices.enumerateDevices = async () => devices;
    navigator.mediaDevices.getUserMedia = async constraints => {
      state.requests.push(constraints);
      const deviceId = constraints.video.deviceId?.exact ?? 'rear';
      if (state.reject === deviceId) throw new DOMException('Camera unavailable', 'NotReadableError');
      const canvas = state.canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const stream = canvas.captureStream(10);
      const track = stream.getVideoTracks()[0];
      state.tracks.push(track);
      let zoom = 1;
      track.getSettings = () => ({ deviceId, zoom });
      track.getCapabilities = () => deviceId === 'rear' ? { zoom: { min: 0.5, max: 3, step: 0.1 } } : {};
      track.applyConstraints = async ({ advanced }) => {
        zoom = advanced[0].zoom;
        state.zooms.push(zoom);
      };
      const timer = setInterval(() => {
        if (!stream.active) return clearInterval(timer);
        ctx.fillStyle = deviceId === 'rear' ? 'blue' : 'green';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }, 100);
      return stream;
    };
  });
  await page.locator('#newProjectButton').click();
  await page.getByText('Create project', { exact: true }).click();
  await page.locator('#viewButton').click();
  await page.locator('#liveButton').click();
  await expect(page.locator('#modeLabel')).toHaveText(/Live/);
  await expect(page.locator('#cameraSelect')).toBeVisible();
  await expect(page.locator('#cameraSelect')).toHaveValue('rear');
});

test('Live switches camera by exact device ID and releases each stream', async ({ page }) => {
  const select = page.locator('#cameraSelect');
  await expect(select.locator('option[value="mic"]')).toHaveCount(0);
  await select.selectOption('wide');
  await expect(page.locator('#viewMenu')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.cameras.tracks.map(t => t.readyState)))
    .toEqual(['ended', 'live']);
  await page.waitForFunction(() => {
    const video = document.querySelector('#cameraVideo');
    return video.readyState >= 2 && video.srcObject?.getVideoTracks()[0] === window.cameras.tracks[1];
  });
  const requests = await page.evaluate(() => window.cameras.requests);
  expect(requests[0]).toMatchObject({ audio: false, video: { facingMode: { ideal: 'environment' } } });
  expect(requests[1]).toMatchObject({ audio: false, video: { deviceId: { exact: 'wide' } } });
  await expect(page.locator('#cameraSelect')).toHaveValue('wide');
  await expect(page.locator('#wideButton')).toBeHidden();
  await page.locator('#exitLiveButton').click();
  await expect(page.locator('#modeLabel')).toHaveText('Canonical canvas');
  expect(await page.evaluate(() => window.cameras.tracks.map(t => t.readyState))).toEqual(['ended', 'ended']);
});

test('an unavailable lens restores the previous camera', async ({ page }) => {
  page.on('dialog', dialog => dialog.dismiss());
  await page.evaluate(() => { window.cameras.reject = 'wide'; });
  await page.locator('#cameraSelect').selectOption('wide');
  await expect.poll(() => page.evaluate(() => window.cameras.requests.map(r => r.video.deviceId?.exact ?? 'default')))
    .toEqual(['default', 'wide', 'rear']);
  await expect(page.locator('#cameraSelect')).toHaveValue('rear');
  await expect(page.locator('#modeLabel')).toHaveText(/Live/);
  expect(await page.evaluate(() => window.cameras.tracks.map(t => t.readyState))).toEqual(['ended', 'live']);
});

test('widest view applies the supported minimum and restores the starting zoom', async ({ page }) => {
  await page.locator('#wideButton').click();
  await expect(page.locator('#viewMenu')).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.cameras.zooms)).toEqual([0.5]);
  await page.locator('#wideButton').click();
  await expect.poll(() => page.evaluate(() => window.cameras.zooms)).toEqual([0.5, 1]);
  expect(await page.evaluate(() => window.cameras.requests.length)).toBe(1);
});

test('leaving Live during a lens change discards the late stream', async ({ page }) => {
  await page.evaluate(() => {
    const open = navigator.mediaDevices.getUserMedia;
    navigator.mediaDevices.getUserMedia = constraints => new Promise(resolve => {
      window.grantLens = () => resolve(open(constraints));
    });
  });
  await page.locator('#cameraSelect').selectOption('wide');
  await page.locator('#exitLiveButton').click();
  await expect(page.locator('#modeLabel')).toHaveText('Canonical canvas');
  await page.evaluate(() => window.grantLens());
  await expect.poll(() => page.evaluate(() => window.cameras.tracks.map(t => t.readyState)))
    .toEqual(['ended', 'ended']);
  await expect(page.locator('#cameraControls')).toBeHidden();
  await expect(page.locator('#closeUpButton')).toBeHidden();
});

test('Live fits the entire video as the screen and stream rotate independently', async ({ page }, testInfo) => {
  const stage = page.locator('#stage');
  const resizeFeed = async (width, height) => {
    await page.evaluate(({ width, height }) => {
      window.cameras.canvas.width = width;
      window.cameras.canvas.height = height;
    }, { width, height });
    await expect(page.locator('#cameraVideo')).toHaveJSProperty('videoWidth', width);
  };
  const checkFit = async ratio => {
    await expect.poll(() => stage.evaluate((el, ratio) => {
      const panel = el.parentElement.getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      const width = Math.min(panel.width, panel.height * ratio);
      const video = el.querySelector('video').getBoundingClientRect();
      const projection = el.querySelector('#projectionCanvas').getBoundingClientRect();
      return Math.max(Math.abs(rect.width - width), Math.abs(rect.height - width / ratio),
        Math.abs(rect.x + rect.width / 2 - panel.x - panel.width / 2),
        Math.abs(rect.y + rect.height / 2 - panel.y - panel.height / 2),
        Math.abs(video.width - projection.width), Math.abs(video.height - projection.height),
        Math.abs(projection.x - video.x), Math.abs(projection.y - video.y));
    }, ratio)).toBeLessThan(1);
    await expect(page.locator('#cameraVideo')).toBeVisible();
    await expect(page.locator('#emptyHint')).toBeHidden();
    for (const id of ['cameraSelect', 'liveCapture', 'liveFind', 'liveCorners', 'closeUpButton', 'layersButton', 'exitLiveButton']) {
      await expect(page.locator('#' + id)).toBeInViewport({ ratio: 0.99 });
    }
  };
  await page.setViewportSize({ width: 390, height: 844 });
  await resizeFeed(360, 640);
  await checkFit(9 / 16);
  await page.screenshot({ path: testInfo.outputPath('portrait.png') });
  await page.setViewportSize({ width: 844, height: 390 });
  await checkFit(9 / 16);
  await resizeFeed(640, 360);
  await checkFit(16 / 9);
  await page.locator('#liveCorners').click();
  await expect(page.locator('#liveCapture')).toBeEnabled();
  await expect(page.locator('#liveCorners')).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: testInfo.outputPath('landscape.png') });
  await resizeFeed(360, 640);
  await checkFit(9 / 16);
  await page.setViewportSize({ width: 390, height: 844 });
  await checkFit(9 / 16);
});

test('Live ignores editor navigation and preserves it on exit with just one lens', async ({ page }) => {
  const stage = page.locator('#stage');
  await page.locator('#exitLiveButton').click();
  const wheel = () => stage.dispatchEvent('wheel', { clientX: 240, clientY: 280, deltaY: -800 });
  await wheel();
  const transform = await stage.evaluate(el => el.style.transform);
  expect(transform).not.toContain('scale(1)');
  await page.evaluate(() => { navigator.mediaDevices.enumerateDevices = async () => []; });
  await page.locator('#viewButton').click();
  await page.locator('#liveButton').click();
  await expect(page.locator('#cameraSelect')).toBeVisible();
  await expect(page.locator('#cameraSelect')).toBeDisabled();
  await expect(stage).toHaveCSS('transform', 'none');
  await wheel();
  await expect(stage).toHaveCSS('transform', 'none');
  await page.locator('#exitLiveButton').click();
  await expect.poll(() => stage.evaluate(el => el.style.transform)).toBe(transform);
});

test('projection is transparent over inline video and opaque over a still', async ({ page }) => {
  const pixels = await page.evaluate(async () => {
    const { ProjectionRenderer } = await import('/src/renderer.js');
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;width:100px;height:100px';
    document.body.append(canvas);
    const renderer = new ProjectionRenderer(canvas);
    const texture = colour => {
      const c = document.createElement('canvas');
      const ctx = c.getContext('2d');
      ctx.fillStyle = colour;
      ctx.fillRect(0, 0, c.width, c.height);
      return c;
    };
    const gl = canvas.getContext('webgl');
    const sample = x => {
      const p = new Uint8Array(4);
      gl.readPixels(x, 10, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
      return [...p];
    };
    renderer.setOverlay(texture('red'));
    renderer.setProjection([{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 0.5, y: 1 }, { x: 0, y: 1 }], 0.5);
    const live = [sample(10), sample(canvas.width - 10)];
    renderer.setBackground(texture('blue'));
    const photo = [sample(10), sample(canvas.width - 10)];
    canvas.remove();
    return { live, photo };
  });
  expect(pixels.live[1]).toEqual([0, 0, 0, 0]);
  expect(pixels.live[0][0]).toBeCloseTo(128, -1);
  expect(pixels.live[0][3]).toBeCloseTo(128, -1);
  expect(pixels.photo[1]).toEqual([0, 0, 255, 255]);
  expect(pixels.photo[0][0]).toBeCloseTo(128, -1);
  expect(pixels.photo[0][2]).toBeCloseTo(128, -1);
  expect(pixels.photo[0][3]).toBe(255);
});
