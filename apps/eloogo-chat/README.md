# ElooGo Chat — site commercial

Static marketing site intended for the `chat.eloogo.app` Cloudflare Pages project.

## Current scope
- Responsive product landing page with feature overview, illustrative inbox mockup, proposed plans, and mobile navigation.
- No customer account creation, online waitlist submission, subscription billing, or standalone tenant onboarding is implemented in this static site yet.
- The interest form deliberately does not transmit or store personal data. It informs visitors that secure online registration is not yet connected.

## Deployment
Configure a separate Cloudflare Pages project from this repository, set the build command to `true`, output directory to `apps/eloogo-chat`, and add `chat.eloogo.app` as a custom domain after the domain is available in the account.

The existing ElooGo messaging modules remain in the main application and are not modified by this site.