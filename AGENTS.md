# Working on ArtAlign

Read `.github/instructions/planning.instructions.md`, `.tracking/meta.md`, and
`.tracking/architecture.md` before substantive work. Reuse the existing tracking
protocol. Preserve the static, client-side app and existing stored projects.
Off-canvas drawing is intentional; older blanket clamping wording in `spec.md`
is stale.

## Local feedback loop

- `npm ci`, then `npm run browser:setup` on a fresh checkout.
- `npm test`: fast logic checks.
- `npm run test:browser`: starts/stops its own server; isolated desktop and
  phone-sized Chromium smoke checks. Stop any existing server on port 8080 first.
- `npm run dev`: manual/agent exploration at http://127.0.0.1:8080.
- `npm run browser -- open http://127.0.0.1:8080`: interactive browser for agents.
- `npm run browser -- snapshot`: page structure and element references.
- `npm run browser -- click e5`: use a reference from the latest snapshot.
- `npm run browser -- screenshot`: save an image for inspection.
- `npm run browser -- console`: inspect browser messages.
- `npm run browser -- close`: clean up the interactive browser.
- `npm run browser -- --help`: other commands, including eval/run-code and tracing.
- `npm run check`: unit and browser checks together.

Read `docs/development.md` for WSL compatibility, artifacts and limitations.
Browser/server commands may require sandbox escalation. The browser CLI works
through shell commands; no MCP connection or Codex restart is required. Tests
cannot replace the owner's physical iPhone and painting workflow testing. No CI
or production deployment is part of this loop.
