import { defineEnvVars } from '@sveltejs/kit/env';

// SvelteKit 3 exposes only the variables declared here, including through $env/dynamic/*;
// an undeclared one is always undefined at runtime. All are optional at startup: the code that
// uses each one checks it and fails closed, so public pages work without provider configuration.
const optional = (value: string | undefined) => value;

export const variables = defineEnvVars({
	DATABASE_URL: { schema: optional },
	SUBSCRIBER_TOKEN_SECRET: { schema: optional },
	RESEND_API_KEY: { schema: optional },
	CLERK_SECRET_KEY: { schema: optional },
	CLERK_JWT_KEY: { schema: optional },
	CLERK_AUTHORIZED_PARTIES: { schema: optional },
	ADMIN_SESSION_SECRET: { schema: optional },
	ADMIN_USER_IDS: { schema: optional },
	PUBLIC_SITE_URL: { public: true, schema: optional }
});
