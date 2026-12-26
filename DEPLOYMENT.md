# Vercel Deployment

## Project Settings

- Git repository: `hacker1db/Web-NewsLetter`
- Production branch: `main`
- Framework: SvelteKit
- Root directory: repository root (`.`), not the local `main/` worktree folder
- Node.js version: 22.x (matches the adapter `runtime` in `vite.config.ts`)
- Install command: `pnpm install --frozen-lockfile`
- Build command: `pnpm build`
- Output directory: framework default

Import the Git repository into Vercel to enable deployment after merges to `main`.

## Production Environment

Configure these in Vercel before deploying. Keep secret values out of Git.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon Postgres connection string injected by the Vercel integration |
| `SUBSCRIBER_TOKEN_SECRET` | A stable, high-entropy secret for signing unsubscribe URLs |
| `RESEND_API_KEY` | Email delivery API key |
| `CLERK_SECRET_KEY` | Clerk server verification key |
| `ADMIN_SESSION_SECRET` | 32+ character secret that signs admin session cookies; separate from the Clerk key. Admin login is refused without it |
| `VITE_CLERK_PUBLISHABLE_KEY` | Matching Clerk client key; required at build time |
| `ADMIN_USER_IDS` | Comma-separated Clerk user IDs allowed to administer the newsletter |
| `CLERK_AUTHORIZED_PARTIES` | `https://newsletter.hacker1db.dev` |
| `PUBLIC_SITE_URL` | Canonical site origin: `https://newsletter.hacker1db.dev` |
| `PUBLIC_BLOG_URL` | Blog origin, `https://hacker1db.dev` |

Admin access is denied when `ADMIN_USER_IDS` is empty. Obtain your user ID from
the production Clerk instance. Follow `.env.example` for optional verification
settings. Redeploy after changing environment variables; the Clerk client key
is embedded during the build, and the Content-Security-Policy allows exactly the
Clerk Frontend API host encoded in it.

`ADMIN_SESSION_SECRET` is new: deployments before it signed admin cookies with
`CLERK_SECRET_KEY`. Add it (for example, `openssl rand -hex 32`) before
deploying this change, or admin login fails closed. Rotating it only signs
admins out. Logging out also revokes the Clerk session.

### Upload From Your Terminal

Run `bash scripts/setup-vercel-env.sh` from this worktree. It prompts locally
for credentials and uploads supplied values to the `web-newsletter` project's
Production environment. Secret input is hidden and sent to the CLI through
standard input, without writing a credentials file.

Press Enter to leave an existing value unchanged, including `DATABASE_URL`
provided by the Neon integration. At the subscriber secret prompt, enter
`GENERATE` only for initial setup; an existing subscriber secret must remain
stable for email links to keep working. The script also sets both public URLs
and the production Clerk origin. It does not create a Neon database, run a
migration, or redeploy the application.

## Service Setup

1. Add a dedicated Neon Postgres integration to this Vercel project (do not share Plan Manager's database) and verify it provides `DATABASE_URL`.
2. Generate and add `SUBSCRIBER_TOKEN_SECRET` (for example, `openssl rand -base64 48`). Keep this value stable after launch so historical unsubscribe links remain valid.
3. With the production `DATABASE_URL` available locally or in a secure CI job, run `pnpm db:migrate`. The migration is idempotent and is intentionally not run during deployment. Run it before deploying a release that adds columns: the subscribe and confirm queries use `last_sent_at` and `confirm_expires_at`. Pending rows created before those columns existed have no link expiry, so their old confirmation links stop working; those addresses can subscribe again.
4. Verify `newsletter.hacker1db.dev` in Resend. The application sends from `newsletter@newsletter.hacker1db.dev`.
5. Configure a production Clerk instance and its allowed domain. Use matching production keys and configure any enabled social sign-in providers.
6. Add the canonical domain to the Vercel project and apply the DNS records Vercel provides. Set `PUBLIC_SITE_URL` to that domain once it resolves.
7. Use separate database/email/auth configuration for previews and development. See [Nonproduction Environments](#nonproduction-environments).

## Nonproduction Environments

PR previews and a persistent development environment must never use production
data, email, or auth. Every Vercel environment variable is currently scoped to
Production only, so previews build but have no working integrations.

### Safety built into the code

- Only `VERCEL_ENV=production` is production. Previews, development, and local
  runs are nonproduction, including when `VERCEL_ENV` is missing.
- Nonproduction email goes only to test-sink domains (default `resend.dev`,
  for example `delivered@resend.dev`). Set `NONPRODUCTION_EMAIL_DOMAINS` to a
  comma-separated list to use another sink. Other recipients are refused for
  confirmation mail and skipped (counted as failed) for newsletter sends.
- `GET /api/health` is read-only. It reports the environment, commit, and
  whether each integration is configured, as booleans only.

### Owner setup (not done by this repository)

Scope each value to **Preview** and **Development** only, never reusing a
Production value:

| Variable | Nonproduction source |
| --- | --- |
| `DATABASE_URL` | A Neon branch or separate database used only for nonproduction |
| `SUBSCRIBER_TOKEN_SECRET` | A new random value, different from production |
| `RESEND_API_KEY` | A separate Resend key (sending is limited to test sinks in code) |
| `CLERK_SECRET_KEY`, `VITE_CLERK_PUBLISHABLE_KEY` | A Clerk development instance (changes if PR #12 moves auth to WorkOS) |
| `ADMIN_SESSION_SECRET` | A new random value |
| `ADMIN_USER_IDS` | The test identity's user ID in the development auth instance |
| `CLERK_AUTHORIZED_PARTIES`, `PUBLIC_SITE_URL` | The persistent nonproduction domain |
| `PUBLIC_BLOG_URL` | `https://hacker1db.dev` |

For a persistent development URL, assign a domain such as
`dev.newsletter.hacker1db.dev` to a branch (for example `develop`) in the
Vercel project, then run `pnpm db:migrate` against the nonproduction database.

### Smoke checks

`pnpm smoke <url>` runs read-only GET checks: home page and security headers,
health, unauthenticated `/admin` redirecting to login, and `/login/`. Add
`--require-ready` to fail when an integration is unconfigured. CI runs it
against the built app, and `.github/workflows/preview-smoke.yml` runs it against
every successful non-Production Vercel deployment. That workflow uses no
secrets, because a `deployment_status` run takes its workflow file from the
deployed commit. While Deployment Protection is on, it reports the protection
and skips. To smoke test a protected deployment, run it locally with the
project's existing Protection Bypass for Automation secret in
`VERCEL_AUTOMATION_BYPASS_SECRET`.

### Release gate (mandatory, fail closed)

The advisory preview smoke check can pass by skipping, so it never counts as
release readiness and must not be a required check. Readiness comes only from
`.github/workflows/release-gate.yml`, which an operator dispatches from `main`
with a nonproduction URL. It fails as **BLOCKED** unless all of these pass:

1. It runs from the default branch, against a nonproduction host (production is refused).
2. `pnpm smoke <url> --strict --require-ready`: Deployment Protection blocking
   access is a failure, and every integration must be configured.
3. Authenticated login check with an approved test identity. This is not built
   yet and always reports BLOCKED until it is (issue #22).

Owner setup the gate needs (not done by this repository):

- A `release-gate` GitHub environment restricted to the `main` branch
  (optionally with required reviewers), so its secrets reach only trusted code.
- The existing Vercel Protection Bypass for Automation secret stored as the
  `VERCEL_AUTOMATION_BYPASS_SECRET` secret of that environment.
- An approved nonproduction test identity (auth instance user, test-sink
  email), then `AUTH_TEST_IDENTITY_APPROVED=true` as an environment variable
  and the authenticated check implemented.

## Newsletter Domain

Add `newsletter.hacker1db.dev` to the newsletter project's production domains.
Use the CNAME target shown by Vercel for that project. At the domain's DNS
provider, replace address records for the `newsletter` host with this CNAME;
leave the root domain and email records in place. Verify the domain and HTTPS
certificate in Vercel before sending confirmation emails.

DNS inspection on October 4, 2026 found three existing A records for this
subdomain and no CNAME. DNS changes have not been applied.

## Abuse Controls

Each address gets at most one confirmation email per 15 minutes
(`last_sent_at`), and confirmation links expire after 48 hours
(`confirm_expires_at`). `/api/subscribe` returns the same response for new,
pending, active, and rate-limited addresses. Opening a confirmation link shows
a button; only its POST confirms, so mail scanners that prefetch links do not
confirm subscriptions.

The cooldown is per address only. Per-IP rate limiting and bot checks on
`/api/subscribe` are not in code: configure them in the Vercel dashboard
(Firewall rate-limit rule on `POST /api/subscribe`, or BotID). They are not
configured by this repository.

## Launch Verification

1. Open the production home page and confirm recent blog posts load.
2. Confirm `/admin` requires login and that a non-admin cannot send newsletters through either `/admin?/send` or `/api/send`.
3. Subscribe with an address you control, receive the confirmation email, follow its link, and press **Confirm subscription**.
4. Verify the subscriber becomes `active` in Postgres and appears in the admin count.
5. Send a test newsletter to your test subscriber and verify the result and unsubscribe link.

Bulk sending currently runs inside one HTTP request. Check provider rate limits and Vercel execution limits before sending to a large subscriber list.
