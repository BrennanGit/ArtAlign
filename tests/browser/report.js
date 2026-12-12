import { mkdir, writeFile } from 'node:fs/promises';

// A starting tolerance for approximate hand labels, measured at a 480 px
// long edge. Keep continuous errors too so this can be reassessed offline.
const tolerance = 12;
function classify(frame, result) {
  if (!result) return 'unavailable';
  if (frame.target === null) return result.quad ? 'false lock' : 'rejected';
  if (frame.target === undefined) return 'unlabelled';
  if (!result.quad) return 'miss';
  return result.errorPx <= tolerance ? 'aligned' : 'off target';
}

function stats(values) {
  values.sort((a, b) => a - b);
  const percentile = p => values.length ? +values[Math.ceil(p * values.length) - 1].toFixed(2) : null;
  return { count: values.length, median: percentile(0.5), p95: percentile(0.95) };
}

function summarize(frames, key) {
  const counts = {};
  const estimates = [];
  let seeded = false;
  let confidentErrors = 0;
  for (const frame of frames) {
    const estimate = frame[key];
    if (estimate) estimates.push(estimate);
    if (key === 'track') {
      if (frame.index === 0) seeded = false;
      if (!seeded) {
        seeded = frame.seedFeatures !== undefined;
        continue;
      }
      if (frame.target === undefined) continue;
    } else if (!estimate) continue;
    const outcome = classify(frame, estimate);
    if (estimate?.confidence >= 0.9 && ['off target', 'false lock'].includes(outcome)) confidentErrors++;
    counts[outcome] = (counts[outcome] ?? 0) + 1;
  }
  return {
    counts, confidentErrors, timeMs: stats(estimates.map(e => e.ms)),
    errorPx: stats(estimates.map(e => e.errorPx).filter(Number.isFinite)),
    ...(key === 'track' && {
      rawErrorPx: stats(estimates.map(e => e.rawErrorPx).filter(Number.isFinite)),
      losses: estimates.filter(e => !e.quad).length,
      seeds: frames.filter(f => f.seedFeatures !== undefined).length,
    }),
  };
}

const escapeHtml = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function describe(frame, key) {
  const result = frame[key];
  if (!result) return '';
  const error = result.errorPx === undefined ? '' : ` · ${result.errorPx.toFixed(1)} px`;
  return `<div>${key} · ${classify(frame, result)}${error} · confidence ${result.confidence.toFixed(2)}</div>`;
}

function card(title, { counts, confidentErrors, timeMs, errorPx, losses }) {
  const total = ['aligned', 'off target', 'miss', 'unavailable'].reduce((n, k) => n + (counts[k] ?? 0), 0);
  const details = Object.entries(counts).map(([key, n]) => `${n} ${key}`).join(' · ');
  return `<article><strong>${title}</strong>
    <h3>${counts.aligned ?? 0} / ${total} aligned</h3>
    <p>${details}<br>${confidentErrors} errors at ≥90% confidence</p>
    ${errorPx.count ? `Median error ${errorPx.median} px · p95 ${errorPx.p95} px<br>` : ''}
    ${timeMs.count} calls · median ${timeMs.median ?? '–'} ms · p95 ${timeMs.p95 ?? '–'} ms
    ${losses === undefined ? '' : `<br>${losses} tracking losses`}</article>`;
}

export async function writeReport(cases) {
  const output = '.cache/benchmark';
  const stills = cases.filter(c => c.results.length === 1).flatMap(c => c.results);
  const videos = cases.filter(c => c.results.length > 1).flatMap(c => c.results);
  const summary = {
    tolerance, photos: summarize(stills, 'detect'),
    videoDetection: summarize(videos, 'detect'), tracking: summarize(videos, 'track'),
  };
  console.log(summary);
  const sections = cases.map(({ name, note, results }, i) => {
    const pictures = results.filter(f => f.thumbnail).map(frame => {
      const { thumbnail } = frame;
      delete frame.thumbnail;
      return `<figure><img src="${thumbnail}" alt="Frame ${frame.index}"><figcaption>
        <strong>Frame ${frame.index}</strong> · ${frame.target === null ? 'unusable' : frame.target ? 'labelled' : 'unlabelled'}
        ${describe(frame, 'detect')}${describe(frame, 'track')}
        ${frame.seedFeatures === undefined ? '' : 'Initialised with ' + frame.seedFeatures + ' features'}
        </figcaption></figure>`;
    });
    return `<h2 id="case-${i}">${escapeHtml(name)}</h2><p>${escapeHtml(note ?? '')}</p><section>${pictures.join('')}</section>`;
  });
  const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
    <title>ArtAlign registration benchmark</title><style>
    body{margin:3%;font:16px/1.5 system-ui;background:#181c20;color:#eee}
    section,header{display:flex;gap:1rem;flex-wrap:wrap}figure,article{margin:0;padding:1rem;background:#252b32;border-radius:8px}
    img{max-width:100%}article{flex:1 1 265px}h2{margin:2rem 0 0;overflow-wrap:anywhere}h3{margin:.4rem 0;color:#98e8d1}
    </style><h1>ArtAlign · local samples</h1>
    <p>Dashed yellow marks the manual target. Red shows detection. Cyan shows tracked display corners.</p>
    <p>Aligned means all four corners are within ${tolerance} px at a 480 px long edge.
    Error statistics cover accepted estimates with labels. Tracking starts from manual corners and reseeds after loss.
    Missing estimates on usable checkpoints count against alignment. Unusable views are scored separately.</p>
    <header>${card('Photo detection', summary.photos)}${card('Video detection', summary.videoDetection)}
      ${card('Video tracking', summary.tracking)}</header>
    <p>Jump to a video</p>
    ${cases.map((c, i) => c.results.length > 1 ? `<a style="color:#98e8d1" href="#case-${i}">${escapeHtml(c.name)}</a><br>` : '').join('')}
    ${sections.join('')}`;
  await mkdir(output, { recursive: true });
  await writeFile(`${output}/index.html`, html);
  await writeFile(`${output}/results.json`, JSON.stringify({ summary, cases }, null, 2));
  console.log(`Report saved to ${output}/index.html and results.json`);
}
