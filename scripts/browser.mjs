// Keep browser downloads local and share one Chromium between runner and CLI.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
process.env.PLAYWRIGHT_BROWSERS_PATH = `${root}.cache/ms-playwright`;
if (process.platform === 'linux' && /VERSION_ID="20\.04"/.test(readFileSync('/etc/os-release', 'utf8'))) {
  // Compatibility workaround, not official Ubuntu 20.04 support.
  process.env.PLAYWRIGHT_HOST_PLATFORM_OVERRIDE = 'ubuntu22.04-x64';
}
const [mode, ...args] = process.argv.slice(2);
if (!['setup', 'test', 'cli', 'report'].includes(mode)) throw new Error('Expected setup, test, cli or report');
let entry = new URL('cli.js', import.meta.resolve('@playwright/test/package.json'));
let commandArgs = args;
if (mode === 'setup') commandArgs = ['install', 'chromium', ...args];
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

