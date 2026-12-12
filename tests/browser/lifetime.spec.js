import { test, expect } from '@playwright/test';

async function create(page, name) {
  await page.locator('#newProjectButton').click();
  await page.getByRole('textbox', { name: 'Project name' }).fill(name);
  await page.getByText('Create project', { exact: true }).click();
  await expect(page.locator('#saveState')).toHaveText('Saved locally');
}

test.beforeEach(async ({ page }) => {
  page.on('pageerror', error => { throw error; });
  await page.goto('/');
  await create(page, 'First');
});

test('a late camera grant stops its synthetic stream after switching projects', async ({ page }) => {
  await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.getContext('2d').fillRect(0, 0, 120, 120);
    const stream = canvas.captureStream();
    window.track = stream.getVideoTracks()[0];
    navigator.mediaDevices.getUserMedia = () => new Promise(resolve => {
      window.grant = () => resolve(stream);
    });
  });
  await page.locator('#viewButton').click();
  await page.locator('#liveButton').click();
  await page.locator('#backButton').click();
  await create(page, 'Second');
  await page.evaluate(() => window.grant());
  expect(await page.evaluate(() => window.track.readyState)).toBe('ended');
  await expect(page.locator('#modeLabel')).toHaveText('Canonical canvas');
});

test('a delayed decode never imports into the next project', async ({ page }) => {
  await page.evaluate(() => {
    const decode = window.createImageBitmap;
    window.createImageBitmap = async (...args) => {
      const image = await decode(...args);
      if (!window.decoded) {
        window.decoded = image;
        await new Promise(resolve => { window.finishDecode = resolve; });
      }
      return image;
    };
  });
  await page.locator('#referenceInput').setInputFiles('tests/fixtures/reference.png');
  await page.waitForFunction(() => window.decoded);
  await page.locator('#backButton').click();
  await create(page, 'Second');
  await page.evaluate(() => window.finishDecode());
  await expect.poll(() => page.evaluate(() => window.decoded.width)).toBe(0);
  await page.locator('#backButton').click();
  expect(await page.evaluate(async () => {
    const { ProjectStore } = await import('/src/store.js');
    return (await new ProjectStore().listProjects()).map(p => p.referenceGroup.children.length);
  })).toEqual([0, 0]);
});

test('mask asset failure retries before metadata and survives undo, redo and close', async ({ page }) => {
  await page.locator('#referenceInput').setInputFiles('tests/fixtures/reference.png');
  await page.locator('[data-action="mask"]').click();
  await page.locator('[data-action="close-panel"]').click();
  await expect(page.locator('#saveState')).toHaveText('Saved locally');
  await page.evaluate(async () => {
    const { ProjectStore } = await import('/src/store.js');
    window.store = new ProjectStore();
    const put = ProjectStore.prototype.putAsset;
    ProjectStore.prototype.putAsset = function (record) {
      if (!window.allowMask) throw new DOMException('Quota', 'QuotaExceededError');
      return put.call(this, record);
    };
  });
  await page.locator('#stage').click({ force: true });
  await expect(page.locator('#saveState')).toHaveText('Storage full');
  const maskId = () => page.evaluate(async () =>
    (await window.store.listProjects())[0].referenceGroup.children[0].maskAssetId);
  expect(await maskId()).toBeNull();
  await page.evaluate(() => { window.allowMask = true; });
  await page.locator('#saveState').click();
  await expect(page.locator('#saveState')).toHaveText('Saved locally');
  const id = await maskId();
  expect(id).toBeTruthy();
  await page.locator('#undoButton').click();
  await expect.poll(maskId).toBeNull();
  await page.locator('#redoButton').click();
  await expect.poll(maskId).toBe(id);
  await page.locator('#stage').click({ force: true, position: { x: 32, y: 32 } });
  await page.locator('#backButton').click();
  await expect(page.locator('#projectList')).toBeVisible();
  const latest = await maskId();
  expect(latest).not.toEqual(id);
  expect(await page.evaluate(async key => (await window.store.getAsset(key)).type, latest)).toBe('image/png');
});

test('failed image reads can retry and closing releases decoded images', async ({ page }) => {
  await page.evaluate(() => {
    const decode = window.createImageBitmap;
    window.images = [];
    window.createImageBitmap = async (...args) => {
      const image = await decode(...args);
      window.images.push(image);
      return image;
    };
  });
  await page.locator('#referenceInput').setInputFiles('tests/fixtures/reference.png');
  await expect(page.locator('[data-action="mask"]')).toBeVisible();
  await page.locator('#backButton').click();
  await expect(page.locator('#projectList')).toBeVisible();
  expect(await page.evaluate(() => window.images.length > 0 && window.images.every(image => !image.width))).toBe(true);
  expect(await page.evaluate(async () => {
    const { AssetCache } = await import('/src/assets.js');
    let attempts = 0;
    const cache = new AssetCache({ getAsset() {
      if (!attempts++) throw new Error('transient');
      return null;
    } });
    await cache.get('id').catch(() => {});
    await cache.get('id');
    return attempts;
  })).toBe(2);
});

test('repeated rectification preserves the workspace WebGL context and output', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { rectifySource } = await import('/src/cv.js?runtime=4');
    const source = document.createElement('canvas');
    source.width = source.height = 64;
    const ctx = source.getContext('2d');
    ctx.fillStyle = 'red';
    ctx.fillRect(0, 0, 64, 32);
    const gl = document.querySelector('#projectionCanvas').getContext('webgl');
    const quad = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    const retained = [];
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      const context = get.call(this, kind, ...args);
      // Simulate a browser delaying collection of temporary canvases.
      if (kind === 'webgl') retained.push(context);
      return context;
    };
    let blob;
    for (let i = 0; i < 20; i++) blob = await rectifySource(source, quad, 64, 64);
    ctx.drawImage(await createImageBitmap(blob), 0, 0);
    return {
      lost: gl.isContextLost(),
      liveContexts: retained.filter(context => !context.isContextLost()).length,
      red: [8, 56].map(y => ctx.getImageData(32, y, 1, 1).data[0]),
    };
  });
  expect(result).toEqual({ lost: false, liveContexts: 0, red: [255, 0] });
});
