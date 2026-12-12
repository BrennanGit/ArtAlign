import { test, expect } from '@playwright/test';
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { execFileSync } from 'node:child_process';
import { replay } from './replay.js';
import { writeReport } from './report.js';

const fixtures = 'tests/fixtures/tracking';
const privateRoot = 'tracking_samples';
const benchmark = process.env.ARTALIGN_BENCHMARK === '1';
const readLabels = async file => JSON.parse(await readFile(file, 'utf8'));

async function runCase(page, root, name, { aspect, labels = {}, note }) {
  const input = join(root, name);
  let temp;
  try {
    let files;
    if (/\.(mov|mp4)$/i.test(name)) {
      temp = await mkdtemp('.cache/replay-');
      execFileSync('ffmpeg', ['-loglevel', 'error', '-threads', '2', '-i', input,
        '-vf', 'fps=8,scale=480:480:force_original_aspect_ratio=decrease', '-threads', '2', join(temp, '%06d.png')]);
    }
    if (temp || !/\.(png|jpe?g)$/i.test(name)) {
      const dir = temp ?? input;
      files = (await readdir(dir)).filter(f => f.endsWith('.png')).sort().map(f => join(dir, f));
    } else files = [input];
    if (!files.length || !Number.isFinite(aspect) || aspect <= 0) throw new Error(`Invalid case: ${name}`);
    for (const [i, quad] of Object.entries(labels)) {
      if (!files[i] || (quad !== null && (quad.length !== 4 || !quad.every(p => p.length === 2 && p.every(Number.isFinite))))) {
        throw new Error(`Invalid label: ${name} frame ${i}`);
      }
    }
    const frames = files.map(file => '/' + file.split(sep).map(encodeURIComponent).join('/'));
    const results = await page.evaluate(replay, { frames, aspect, labels, thumbnails: benchmark });
    for (const frame of results) {
      for (const estimate of [frame.detect, frame.track]) {
        if (!estimate || !frame.target || !estimate.quad) continue;
        estimate.errorPx = errorPx(frame, estimate.quad);
        if (estimate.raw) estimate.rawErrorPx = errorPx(frame, estimate.raw);
      }
    }
    return { name, aspect, note, results };
  } finally {
    if (temp) await rm(temp, { recursive: true, force: true });
  }
}

// Worst ordered corner in pixels, at a common 480 px long edge.
function errorPx({ target, width, height }, quad) {
  return Math.max(...quad.map(({ x, y }, i) =>
    Math.hypot((x - target[i][0]) * width, (y - target[i][1]) * height))) * 480 / Math.max(width, height);
}

test.beforeEach(async ({ page }) => {
  page.on('pageerror', error => { throw error; });
  await page.route('https://docs.opencv.org/4.13.0/opencv.js', route =>
    route.fulfill({ path: '.cache/opencv-4.13.0.js', contentType: 'application/javascript' }));
  await page.goto('/');
});

const generated = await readLabels(join(fixtures, 'labels.json'));
for (const [name, spec] of Object.entries(generated)) {
  test(`generated registration: ${name}`, async ({ page }) => {
    const { results } = await runCase(page, fixtures, name, spec);
    const detections = results.filter(f => f.detect);
    const tracked = results.slice(1);
    expect(results.length).toBe(Object.keys(spec.labels).length);
    expect(detections.length).toBeGreaterThan(0);
    for (const frame of detections) expect(frame.detect.errorPx).toBeLessThan(6);
    console.log(name, 'worst detection error (px)', Math.max(...detections.map(f => f.detect.errorPx)).toFixed(2));
    if (name === 'pan') {
      expect(tracked.length).toBeGreaterThanOrEqual(20);
      for (const frame of tracked) {
        expect(frame.track?.rawErrorPx).toBeLessThan(1);
        expect(frame.track.errorPx).toBeLessThan(8);
      }
      expect(tracked.at(-1).track.errorPx).toBeLessThan(1);
    }
  });
}

if (benchmark) test('local tracking samples', async ({ page }) => {
  test.setTimeout(600_000);
  const samples = (await readdir(privateRoot, { recursive: true }))
    .filter(name => /\.(jpe?g|png|mov|mp4)$/i.test(name)).sort();
  expect(samples.length, 'Add samples to tracking_samples/').toBeGreaterThan(0);
  const specs = {};
  for (const file of ['photos.json', 'videos.json']) {
    try {
      Object.assign(specs, await readLabels(join(privateRoot, file)));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const cases = [];
  for (const name of samples) {
    const key = name.split(sep).join('/');
    const sample = await runCase(page, privateRoot, name, specs[key] ?? { aspect: 1 });
    cases.push(sample);
    console.log(key, sample.results.length, 'frames');
  }
  await writeReport(cases);
});
