import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { env } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
import { deploymentEnvironment } from '$lib/server/environment';

// Read-only health check: reports which integrations are configured (booleans only, never
// values) and touches no database, email, or auth provider.
export const GET: RequestHandler = () => {
	const checks = {
		database: Boolean(env.DATABASE_URL),
		email: Boolean(env.RESEND_API_KEY),
		subscriberTokens: Boolean(env.SUBSCRIBER_TOKEN_SECRET),
		auth: Boolean(env.CLERK_SECRET_KEY && env.ADMIN_SESSION_SECRET && env.ADMIN_USER_IDS),
		siteUrl: Boolean(publicEnv.PUBLIC_SITE_URL)
	};
	return json(
		{
			status: 'ok',
			environment: deploymentEnvironment(),
			commit: (env.VERCEL_GIT_COMMIT_SHA ?? '').slice(0, 7) || null,
			ready: Object.values(checks).every(Boolean),
			checks
		},
		{ headers: { 'Cache-Control': 'no-store' } }
	);
};
