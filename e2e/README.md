# ElooGo Web — Playwright E2E

This suite targets the ElooGo **web** application only. It covers read-only public smoke checks on desktop Chromium and Pixel 7 mobile emulation.

## Requirements

- Bun installed
- Chromium system dependencies available

## Install and run

From the repository root:

```sh
bun install
bunx playwright install chromium
bun run test:e2e
```

Run one project:

```sh
bun run test:e2e:desktop
bun run test:e2e:mobile
bun run test:e2e:report
```

The default target is `https://eloogo.app`. To test a staging deployment instead:

```sh
E2E_BASE_URL=https://your-staging-host.example bun run test:e2e
```

Reports, traces, screenshots, videos, and raw test results are written to `playwright-report/` and `test-results/`; keep them out of Git.

## Safety and coverage boundaries

- Current tests are read-only and never create accounts, mutate business data, or initiate payments.
- Authentication, tenant isolation, seller workflows, cart, and checkout require dedicated isolated test accounts and a staging environment before they can be safely automated.
- No GitHub Actions workflow is added. Run the suite locally or in a separately provisioned browser runner.
