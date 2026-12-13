import { test, expect } from '@playwright/test';

test('Live reuses its detector across retries and releases it on cancellation or exit', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const { detectCanvasQuad, releaseLiveDetector } = await import('/src/cv.js');
    const canvas = document.createElement('canvas');
    const workers = [];
    const controller = new AbortController();
    let cancelNextFrame = false;
    window.cv = { Mat: class {} };
    window.Worker = class {
      constructor() {
        this.events = [];
        workers.push(this.events);
      }
      postMessage({ operation }) {
        if (operation === 'prepare') {
          queueMicrotask(() => this.onmessage({ data: { ready: true } }));
          return;
        }
        this.events.push(operation);
        if (cancelNextFrame) {
          cancelNextFrame = false;
          controller.abort();
          return;
        }
        // A normal miss should keep the loaded runtime available for a retry.
        queueMicrotask(() => this.onmessage({ data: { result: null } }));
      }
      terminate() {
        this.events.push('terminate');
      }
    };

    const live = signal => detectCanvasQuad(canvas, 1, 480, { forTracking: true, signal });
    await live();
    await detectCanvasQuad(canvas); // A still gets its own disposable worker.
    await live();
    cancelNextFrame = true;
    const cancelled = await live(controller.signal).catch(error => error.name);
    await live();
    const beforeExit = structuredClone(workers);
    releaseLiveDetector();
    releaseLiveDetector();
    return { workers, beforeExit, cancelled };
  });

  expect(result.cancelled).toBe('AbortError');
  expect(result.beforeExit).toEqual([
    ['detect', 'detect', 'detect', 'terminate'],
    ['detect', 'terminate'],
    ['detect'],
  ]);
  expect(result.workers[2]).toEqual(['detect', 'terminate']);
});
