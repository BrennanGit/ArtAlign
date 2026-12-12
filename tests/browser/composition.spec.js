import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', error => { throw error; });
  await page.goto('/');
});

test('composition and history workload', async ({ page }, testInfo) => {
  const metrics = await page.evaluate(async () => {
    const { createProject, createReferenceItem, createScribbleLayer } = await import('/src/model.js');
    const { CanonicalCompositor } = await import('/src/canonical.js');
    const { ProjectHistory } = await import('/src/history.js');
    const project = createProject({ name: 'Workload', ratioWidth: 4, ratioHeight: 3 });
    const source = document.createElement('canvas');
    source.width = 800;
    source.height = 600;
    source.getContext('2d').fillRect(0, 0, 800, 600);
    project.referenceGroup.children.push(createReferenceItem('image', source));
    const compositor = new CanonicalCompositor({ get: id => id ? source : null });
    let allocations = 0;
    const create = document.createElement.bind(document);
    document.createElement = (...args) => {
      if (args[0] === 'canvas') allocations++;
      return create(...args);
    };
    const median = times => times.sort((a, b) => a - b)[Math.floor(times.length / 2)];
    const composition = [];
    let alpha;
    for (let i = 0; i < 18; i++) {
      project.referenceGroup.opacity = i % 2 ? 0.5 : 1;
      const start = performance.now();
      const canvas = await compositor.rebuild(project);
      alpha = canvas.getContext('2d').getImageData(900, 675, 1, 1).data[3];
      if (i >= 3) composition.push(performance.now() - start);
    }
    document.createElement = create;
    const drawing = createScribbleLayer();
    project.layers.push(drawing);
    for (let i = 0; i < 100; i++) {
      const points = Array.from({ length: 300 }, (_, j) => ({ x: j / 300, y: (i + Math.sin(j)) / 100 }));
      drawing.strokes.push({ tool: 'pen', colour: '#e8442e', width: 0.008, points });
    }
    const history = new ProjectHistory(project);
    const records = [];
    for (let i = 0; i < 18; i++) {
      drawing.opacity = i / 18;
      const start = performance.now();
      history.record(project, 'slider');
      if (i >= 3) records.push(performance.now() - start);
    }
    return { allocations, compositionMs: median(composition), recordMs: median(records),
      alpha, original: history.undo().layers[0].opacity, redo: history.redo().layers[0].opacity };
  });
  console.log(testInfo.project.name, JSON.stringify(metrics));
  expect(metrics.allocations).toBe(1);
  expect(metrics.alpha).toBeCloseTo(128, -1);
  expect(metrics.original).toBe(1);
  expect(metrics.redo).toBe(17 / 18);
});

test('late decode cannot paint over a newer composition', async ({ page }) => {
  const pixel = await page.evaluate(async () => {
    const { createProject, createReferenceItem } = await import('/src/model.js');
    const { CanonicalCompositor } = await import('/src/canonical.js');
    const project = createProject({ name: 'Race', ratioWidth: 1, ratioHeight: 1 });
    const source = document.createElement('canvas');
    source.width = source.height = 10;
    source.getContext('2d').fillRect(0, 0, 10, 10);
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    const compositor = new CanonicalCompositor({ get: id => id ? pending : null });
    project.referenceGroup.children.push(createReferenceItem('image', source));
    const old = compositor.rebuild(project);
    project.referenceGroup.visible = false;
    const canvas = await compositor.rebuild(project);
    release(source);
    await old;
    return canvas.getContext('2d').getImageData(900, 900, 1, 1).data[3];
  });
  expect(pixel).toBe(0);
});

test('reused surfaces clear moved pixels and keep off-canvas strokes editable', async ({ page }) => {
  const pixels = await page.evaluate(async () => {
    const { createProject, createReferenceItem, createScribbleLayer } = await import('/src/model.js');
    const { CanonicalCompositor } = await import('/src/canonical.js');
    const project = createProject({ name: 'Study', ratioWidth: 1, ratioHeight: 1 });
    project.canvas.resolution = { width: 100, height: 100 };
    const source = document.createElement('canvas');
    source.width = source.height = 10;
    source.getContext('2d').fillRect(0, 0, 10, 10);
    const compositor = new CanonicalCompositor({ get: id => id ? source : null });
    const item = createReferenceItem('image', source);
    project.referenceGroup.children.push(item);
    const alpha = (canvas, x) => canvas.getContext('2d').getImageData(x, 50, 1, 1).data[3];
    const output = await compositor.rebuild(project);
    const result = [alpha(output, 25)];
    item.transform.x = 1;
    await compositor.rebuild(project);
    result.push(alpha(output, 25), alpha(output, 75));
    project.canvas.resolution.width = 200;
    item.transform.x = 0.75;
    await compositor.rebuild(project);
    result.push(alpha(output, 150));
    project.referenceGroup.visible = false;
    const drawing = createScribbleLayer();
    drawing.strokes.push({ tool: 'line', colour: '#222222', width: 0.1,
      points: [{ x: -0.2, y: 0.5 }, { x: -0.1, y: 0.5 }] });
    project.layers.push(drawing);
    await compositor.rebuild(project);
    const field = document.createElement('canvas');
    compositor.drawSurroundings(project, field.getContext('2d'), 300, 100,
      { x: 50, y: 0, width: 200, height: 100 });
    result.push(alpha(field, 20), alpha(output, 70));
    drawing.transform.x = 1;
    await compositor.rebuild(project);
    result.push(alpha(output, 70));
    return result;
  });
  expect(pixels).toEqual([255, 0, 255, 255, 255, 0, 255]);
});

test('drawing and linked transforms undo together without losing raw stroke points', async ({ page }) => {
  await page.locator('#newProjectButton').click();
  await page.getByText('Create project', { exact: true }).click();
  await page.locator('#layersButton').click();
  const add = async type => {
    await page.locator('[data-action="add-layer"]').click();
    await page.locator(`[data-layer-type="${type}"]`).click();
  };
  await add('drawing');
  await page.locator('[data-action="close-panel"]').click();
  const stage = await page.locator('#stage').boundingBox();
  const x = stage.x + stage.width * 0.35;
  const y = stage.y + stage.height * 0.35;
  await page.mouse.move(stage.x > 30 ? stage.x - 20 : x, stage.x > 30 ? y : stage.y - 20);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 3 });
  await page.mouse.up();
  await page.locator('#layersButton').click();
  await add('guide');
  await page.getByRole('button', { name: 'Transform Drawing 1' }).click();
  await page.getByRole('button', { name: 'Add Guides 1 to transform' }).click();
  await page.locator('[data-action="close-panel"]').click();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 50, y);
  await page.mouse.up();
  const layers = () => page.evaluate(async () => {
    const { ProjectStore } = await import('/src/store.js');
    return (await new ProjectStore().listProjects())[0].layers;
  });
  await expect.poll(async () => (await layers()).filter(l => l.transform.x > 0.5).length).toBe(2);
  const point = (await layers())[0].strokes[0].points[0];
  expect(Math.min(point.x, point.y)).toBeLessThan(0);
  await page.locator('#undoButton').click();
  await expect.poll(async () => (await layers()).map(l => l.transform.x)).toEqual([0.5, 0.5]);
  expect((await layers())[0].strokes[0].points[0]).toEqual(point);
});
