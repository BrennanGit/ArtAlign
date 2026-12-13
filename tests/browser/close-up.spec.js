import { test, expect } from '@playwright/test';

test('close-up tracks visible marks through a push-in, pan and pullback', async ({ page }) => {
  await page.route('https://docs.opencv.org/4.13.0/opencv.js', route =>
    route.fulfill({ path: '.cache/opencv-4.13.0.js', contentType: 'application/javascript' }));
  await page.goto('/');
  const replay = await page.evaluate(async () => {
    const { CanvasTracker } = await import('/src/cv.js');
    const { homographyFromQuad, projectPoint } = await import('/src/geometry.js');
    const painting = document.createElement('canvas');
    painting.width = 1024;
    painting.height = 768;
    const paint = painting.getContext('2d');
    paint.fillStyle = '#e7bd80';
    paint.fillRect(0, 0, painting.width, painting.height);
    let seed = 177;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    const colours = ['#f4db96', '#ab523b', '#365457', '#77854b', '#e29b41', '#fff3c5'];
    for (let i = 0; i < 1200; i++) {
      paint.fillStyle = colours[Math.floor(random() * colours.length)];
      paint.beginPath();
      paint.ellipse(random() * painting.width, random() * painting.height,
        8 + random() * 35, 3 + random() * 11, random() * Math.PI, 0, Math.PI * 2);
      paint.fill();
    }

    const frame = document.createElement('canvas');
    const width = frame.width = 480;
    const height = frame.height = 360;
    const ctx = frame.getContext('2d');
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const draw = (step, pan) => {
      ctx.resetTransform();
      ctx.fillStyle = '#55534f';
      ctx.fillRect(0, 0, width, height);
      ctx.translate(width / 2 + pan, height / 2 + pan / 4);
      ctx.rotate(-0.05 + 0.002 * step);
      const scale = 0.75 * 2.4 ** (step / 36);
      ctx.scale(width * scale, height * scale);
      ctx.transform(1, 0, 0.04, 1, 0, 0);
      ctx.translate(-0.5, -0.5);
      ctx.drawImage(painting, 0, 0, 1, 1);
      return ctx.getTransform();
    };

    // Measure the projected interior against the actual drawing transform.
    // Extrapolated corners can lie far outside the camera during a close-up.
    function error(quad, transform) {
      const matrix = homographyFromQuad(quad);
      const errors = [];
      for (let i = 1; i < 10; i++) {
        for (let j = 1; j < 10; j++) {
          const mark = { x: i / 10, y: j / 10 };
          const point = transform.transformPoint(mark);
          if (point.x < 0 || point.x >= width || point.y < 0 || point.y >= height) continue;
          const predicted = projectPoint(matrix, mark);
          errors.push(Math.hypot(predicted.x * width - point.x, predicted.y * height - point.y));
        }
      }
      return Math.max(...errors);
    }

    const tracker = new CanvasTracker({ closeUp: true });
    try {
      const initial = draw(0, 0);
      await tracker.initialize(frame, corners.map(([x, y]) => {
        const p = initial.transformPoint({ x, y });
        return { x: p.x / width, y: p.y / height };
      }));
      const samples = [];
      for (let i = 1; i <= 104; i++) {
        const transform = draw(Math.min(i, 36, 104 - i), Math.max(0, 16 - Math.abs(i - 52)) * 6);
        const { quad, confidence } = tracker.track(frame);
        if (confidence < 0.35) throw new Error(`Lost the textured painting on frame ${i}`);
        samples.push({
          raw: error(tracker.rawQuad, transform),
          displayed: error(quad, transform),
          cropped: quad.every(p => p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1),
        });
      }
      ctx.resetTransform();
      ctx.fillStyle = '#55534f';
      ctx.fillRect(0, 0, width, height);
      return {
        panCropped: samples.slice(35, 68).every(s => s.cropped),
        worstRaw: Math.max(...samples.map(s => s.raw)),
        worstDisplayed: Math.max(...samples.map(s => s.displayed)),
        returned: samples.at(-1),
        lostConfidence: tracker.track(frame).confidence,
      };
    } finally {
      tracker.dispose();
    }
  });
  console.log('Close-up interior errors (px)', replay);
  expect(replay.panCropped).toBe(true);
  expect(replay.worstRaw).toBeLessThan(9);
  expect(replay.worstDisplayed).toBeLessThan(12);
  expect(replay.returned.cropped).toBe(false);
  expect(replay.lostConfidence).toBeLessThan(0.35);
});
