import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', error => { throw error; });
  await page.goto('/');
  await page.getByRole('button', { name: 'New project', exact: true }).click();
  await page.getByRole('textbox', { name: 'Project name' }).fill('Browser smoke');
  await page.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(page.locator('#workspaceView')).toBeVisible();
});

test('project survives reload in real IndexedDB and WebGL is available', async ({ page }) => {
  expect(await page.locator('#projectionCanvas').evaluate(canvas => Boolean(canvas.getContext('webgl')))).toBe(true);
  await expect(page.locator('#saveState')).toHaveText('Saved locally');
  await page.reload();
  await page.locator('.project-entry strong', { hasText: 'Browser smoke' }).click();
  await expect(page.locator('#projectName')).toHaveText('Browser smoke');
  await expect(page.locator('#workspaceView')).toBeVisible();
});

test('reference image persists and exports as a PNG', async ({ page }, testInfo) => {
  await page.locator('#referenceInput').setInputFiles('tests/fixtures/reference.png');
  await expect(page.locator('.layer-name strong').filter({ hasText: /^reference$/ })).toHaveCount(1);
  await expect(page.locator('#saveState')).toHaveText('Saved locally');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download', exact: true }).click();
  const download = await downloadPromise;
  const output = testInfo.outputPath('export.png');
  await download.saveAs(output);
  const png = await readFile(output);
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(png.length).toBeGreaterThan(1000);
  await page.reload();
  await page.locator('.project-entry strong', { hasText: 'Browser smoke' }).click();
  await page.getByRole('button', { name: 'Open layers' }).click();
  await expect(page.locator('.layer-name strong').filter({ hasText: /^reference$/ })).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath('workspace.png') });
});
