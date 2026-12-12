// Keep browser downloads local and share one Chromium between runner and CLI.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../', import.meta.url));
process.env.PLAYWRIGHT_BROWSERS_PATH = `${root}.cache/ms-playwright`;
if (process.platform === 'linux' && /VERSION_ID="20\.04"/.test(readFileSync('/etc/os-release', 'utf8'))) {
  // Compatibility workaround, not official Ubuntu 20.04 support.
  process.env.PLAYWRIGHT_HOST_PLATFORM_OVERRIDE = 'ubuntu22.04-x64';
}
const [mode, ...args] = process.argv.slice(2);
if (!['setup', 'test', 'cli', 'report', 'benchmark'].includes(mode)) throw new Error('Unknown browser command');
let entry = new URL('cli.js', import.meta.resolve('@playwright/test/package.json'));
let commandArgs = args;
if (mode === 'setup') {
  const path = '.cache/opencv-4.13.0.js';
  const valid = bytes => createHash('sha256').update(bytes).digest('hex') ===
    '63366510248adf3a7eddf3e793dd825404efb7df3749f4d6f8557c7fa4ca8aa0';
  let cached = false;
  try {
    cached = valid(readFileSync(path));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (!cached) {
    const response = await fetch('https://docs.opencv.org/4.13.0/opencv.js');
    if (!response.ok) throw new Error(`OpenCV download failed (${response.status})`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!valid(bytes)) throw new Error('Unexpected OpenCV 4.13.0 checksum');
    await mkdir('.cache', { recursive: true });
    await writeFile(path, bytes);
  }
  commandArgs = ['install', 'chromium', ...args];
}
if (mode === 'benchmark') {
  process.env.ARTALIGN_BENCHMARK = '1';
  commandArgs = ['test', 'benchmark.spec.js', '--project=desktop', '--reporter=list', '--trace=off', ...args];
}
if (mode === 'test') commandArgs = ['test', ...args];
if (mode === 'report') commandArgs = ['show-report', '--host', '127.0.0.1', ...args];
if (mode === 'cli') {
  entry = new URL('playwright-cli.js', import.meta.resolve('@playwright/cli/package.json'));
  const { chromium } = await import('@playwright/test');
  process.env.PLAYWRIGHT_MCP_EXECUTABLE_PATH = chromium.executablePath();
  process.env.PLAYWRIGHT_MCP_BROWSER = 'chromium';
}
const child = spawn(process.execPath, [fileURLToPath(entry), ...commandArgs], {
  cwd: root, stdio: 'inherit', env: process.env,
});
child.on('error', error => { console.error(error); process.exitCode = 1; });
child.on('exit', (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });

