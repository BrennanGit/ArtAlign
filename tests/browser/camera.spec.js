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
      const canvas = document.createElement('canvas');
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
  await page.locator('#viewButton').click();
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
  await page.locator('#viewButton').click();
  await expect(page.locator('#wideButton')).toBeHidden();
  await page.locator('#liveButton').click();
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
  await page.locator('#viewButton').click();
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
  await page.locator('#finishModeButton').click();
  await expect(page.locator('#modeLabel')).toHaveText('Canonical canvas');
  await page.evaluate(() => window.grantLens());
  await expect.poll(() => page.evaluate(() => window.cameras.tracks.map(t => t.readyState)))
    .toEqual(['ended', 'ended']);
  await expect(page.locator('#cameraControls')).toBeHidden();
  await expect(page.locator('#closeUpButton')).toBeHidden();
});
