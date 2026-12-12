import { test, expect } from '@playwright/test';

test.beforeEach(({ page }) => {
  page.on('pageerror', error => { throw error; });
});

async function create(page) {
  await page.goto('/');
  await page.locator('#newProjectButton').click();
  await page.getByText('Create project', { exact: true }).click();
  await expect(page.locator('#workspaceView')).toBeVisible();
}

test('writes reject late transaction aborts and retain prior data', async ({ page }) => {
  await page.goto('/');
  const results = await page.evaluate(async () => {
    const { ProjectStore } = await import('/src/store.js');
    const store = new ProjectStore();
    const project = { id: 'p', name: 'original' };
    const asset = { id: 'a', projectId: 'p', blob: new Blob(['original']) };
    await store.saveProject(project);
    await store.putAsset(asset);
    // Abort after request success, before the transaction can commit.
    for (const method of ['put', 'delete']) {
      const original = IDBObjectStore.prototype[method];
      IDBObjectStore.prototype[method] = function (...args) {
        const request = original.apply(this, args);
        request.addEventListener('success', () => this.transaction.abort(), { once: true });
        return request;
      };
    }
    const writes = [
      () => store.saveProject({ ...project, name: 'lost' }),
      () => store.putAsset({ ...asset, blob: new Blob(['lost']) }),
      () => store.deleteAsset('a'),
      () => store.deleteProject('p'),
    ];
    const outcomes = [];
    for (const write of writes) {
      try { await write(); outcomes.push('resolved'); }
      catch (error) { outcomes.push(error?.name); }
    }
    const reopened = new ProjectStore();
    return [outcomes, (await reopened.getProject('p')).name, await (await reopened.getAsset('a')).text()];
  });
  expect(results).toEqual([Array(4).fill('AbortError'), 'original', 'original']);
});

test('storage denial keeps the session usable with a visible warning', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Denied', 'SecurityError'); } });
  });
  await create(page);
  await expect(page.locator('#saveState')).toHaveText('Session only');
  await expect(page.locator('#saveState')).toBeVisible();
  await page.locator('#backButton').click();
  await expect(page.locator('#storageWarning')).toBeVisible();
  await page.locator('.project-entry strong').click();
  await expect(page.locator('#saveState')).toHaveText('Session only');
});

test('failed timer and close saves keep edits available for retry', async ({ page }) => {
  await create(page);
  await expect(page.locator('#saveState')).toHaveText('Saved locally');
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (!window.allowWrites) throw new DOMException('Storage full', 'QuotaExceededError');
      return put.apply(this, args);
    };
    window.prompt = () => 'Recovered';
  });
  await page.locator('#projectName').click();
  await expect(page.locator('#saveState')).toHaveText('Storage full');
  await expect(page.locator('#saveState')).toBeVisible();
  await page.locator('#backButton').click();
  await expect(page.locator('#saveState')).toHaveText('Storage full');
  await expect(page.locator('#projectName')).toHaveText('Recovered');
  await page.evaluate(() => { window.allowWrites = true; });
  await page.locator('#saveState').click();
  await expect(page.locator('#saveState')).toHaveText('Saved locally');
  await page.reload();
  await expect(page.locator('.project-entry strong')).toHaveText('Recovered');
});

test('a hidden-page flush cannot acknowledge or overwrite a newer edit', async ({ page }) => {
  await create(page);
  await expect(page.locator('#saveState')).toHaveText('Saved locally');
  await page.evaluate(async () => {
    const { ProjectStore } = await import('/src/store.js');
    const save = ProjectStore.prototype.saveProject;
    let started;
    const firstWrite = new Promise(resolve => { started = resolve; });
    const pending = new Promise(resolve => { window.releaseSave = resolve; });
    ProjectStore.prototype.saveProject = async function (project) {
      project = structuredClone(project);
      if (project.name === 'First') {
        started();
        await pending;
      }
      return save.call(this, project);
    };
    const names = ['First', 'Second'];
    window.prompt = () => names.shift();
    document.querySelector('#projectName').click();
    Object.defineProperty(document, 'hidden', { value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await firstWrite;
    document.querySelector('#projectName').click();
  });
  await page.locator('#backButton').click();
  await page.evaluate(() => window.releaseSave());
  await expect(page.locator('.project-entry strong')).toHaveText('Second');
  await page.reload();
  await expect(page.locator('.project-entry strong')).toHaveText('Second');
});
