// Content-Security-Policy for every page. Kept in plain JavaScript so vite.config.ts
// can import it and tests can check it.

/**
 * Hosts the sign-in and sign-out forms redirect through. Browsers apply form-action to every
 * redirect after a form POST: WorkOS's API first, then the hosted AuthKit page.
 */
export const WORKOS_FORM_ORIGINS = ['https://api.workos.com', 'https://*.authkit.app'];

/**
 * CSP directives for SvelteKit's csp option. WorkOS AuthKit runs on its own pages, so no
 * third-party scripts, connections, or frames are allowed here.
 */
export function cspDirectives() {
	return {
		'default-src': ['self'],
		'base-uri': ['self'],
		'object-src': ['none'],
		'frame-ancestors': ['none'],
		'form-action': ['self', ...WORKOS_FORM_ORIGINS],
		'script-src': ['self'],
		'connect-src': ['self'],
		'img-src': ['self', 'data:'],
		// Components use inline style attributes.
		'style-src': ['self', 'unsafe-inline'],
		'font-src': ['self'],
		'frame-src': ['none'],
		'worker-src': ['self']
	};
}
