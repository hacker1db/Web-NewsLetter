import { defineEnvVars } from '@sveltejs/kit/env';

// SvelteKit 3 exposes only the variables declared here, including through $env/dynamic/*.
// All are optional at startup: the code that uses each one checks it and fails closed, so
// public pages keep working without provider configuration.
const optional = (value: string | undefined) => value;

export const variables = defineEnvVars({
	DATABASE_URL: { schema: optional },
	SUBSCRIBER_TOKEN_SECRET: { schema: optional },
	RESEND_API_KEY: { schema: optional },
	WORKOS_API_KEY: { schema: optional },
	WORKOS_CLIENT_ID: { schema: optional },
	WORKOS_COOKIE_PASSWORD: { schema: optional },
	WORKOS_REDIRECT_URI: { schema: optional },
	ADMIN_USER_IDS: { schema: optional },
	PUBLIC_SITE_URL: { public: true, schema: optional }
});
