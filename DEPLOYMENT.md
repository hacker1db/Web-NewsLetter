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
7. Use separate database/email/auth configuration for previews if preview deployments need working integrations.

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

## Dependency Overrides

`package.json` `pnpm.overrides` pins or removes transitive packages for security
advisories. Review each entry when its parent package is upgraded.

| Override | Reason |
| --- | --- |
| `ws`, `tar` | Patched versions for earlier advisories (#27) |
| `resend>@react-email/render: "-"` | Removes resend's optional React renderer. The app sends only `html`, and the renderer is the only path to `html-to-text` → `htmlparser2` → `domutils` < 4.1.0 (GHSA-qx47-vpjg-465w, GHSA-67qx-9g9r-35qr). Passing `react:` to `emails.send` requires removing this override and a patched renderer. |

`tests/dependency-guard.test.ts` fails if a vulnerable `domutils` or the removed
renderer chain returns to `pnpm-lock.yaml`.
