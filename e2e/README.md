# ElooGo Web — Playwright E2E

These tests target the ElooGo **web** application only. The default target is the live public site; no test creates accounts, changes data, or initiates payments.

## Requirements

- Bun installed
- Chromium dependencies available on the machine

## Run locally

```sh
bun install
bun add -d @playwright/test
bunx playwright install chromium
bunx playwright test
```

The suite runs desktop Chromium and a Pixel 7 mobile emulation. To target a staging deployment instead of production:

```sh
E2E_BASE_URL=https://your-staging-host.example bunx playwright test
```

Useful commands:

```sh
bunx playwright test --project=chromium-desktop
bunx playwright test --project=chromium-mobile
bunx playwright test --ui
bunx playwright show-report
```

Reports, traces, screenshots, videos, and raw test results are written to `playwright-report/` and `test-results/`; keep them out of Git.

## Safety and scope

- Read-only smoke checks only; never use production credentials or submit real checkout/payment forms.
- Authentication, tenant isolation, seller workflows, and checkout require dedicated isolated test accounts and a staging environment before they can be safely automated.
- GitHub Actions are intentionally not configured. The suite can be run locally or in a separately provisioned browser runner without consuming the repository's Actions quota.
