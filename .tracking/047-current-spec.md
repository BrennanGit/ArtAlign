# Task #047 — Reconcile specification and verification guidance

- ID: #047-current-spec
- Created: 2026-12-12 18:54 UTC
- Status: done
- Type: docs
- Owner: agent
- Follows #046

## Acceptance criteria and plan

Files include spec.md, docs/development.md, .tracking/architecture.md, README.md. Functions include n/a.

- [x] Compare spec.md with runtime and tracked decisions including task 041. Distinguish current workflows from proposals.
- [x] Document boundaries, performance evidence, limitations and separate iPhone checklist. Review diff and run npm run check.

## Execution Log

- 2026-12-12 19:06 UTC — Start-of-turn Context Recap. Goal is reconcile specification and verification guidance. Current state follows #046. No blocking issues. Next step is the first check above. Known risks include mobile behavior and preserving existing projects.
- 2026-12-12 19:08 UTC — Compared all spec sections with workflow, tasks 030–042 and code. Corrected field coordinates, navigation, transforms, composition, current CV and storage. Added physical iPhone checklist and architecture notes. npm run check passed eight unit files and 30 Chromium tests in 45.8s for browser tests. Inspected phone output, diff and CRLF-aware whitespace check (spec retains existing line endings).
