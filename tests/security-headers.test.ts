import { expect, it, vi } from 'vitest';
const { authHandler } = vi.hoisted(() => ({ authHandler: vi.fn() }));
vi.mock('$lib/server/auth', () => ({
	authConfigured: () => true,
	getAuthHandler: () => authHandler,
	isAdmin: () => false
}));
import { handle } from '../src/hooks.server';
import { cspDirectives } from '../src/lib/csp.js';

function event(path = '/') {
	return {
		url: new URL(path, 'https://newsletter.hacker1db.dev'),
		request: new Request('https://newsletter.hacker1db.dev/'),
		cookies: { get: vi.fn(), delete: vi.fn() },
		locals: {}
	};
}

it('adds anti-framing, nosniff, and referrer headers to every response', async () => {
	const response = await handle({
		event: event(),
		resolve: async () => new Response('ok')
	} as never);
	expect(response.headers.get('x-frame-options')).toBe('DENY');
	expect(response.headers.get('x-content-type-options')).toBe('nosniff');
	expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
});

it('adds headers to responses with immutable headers', async () => {
	const immutable = Response.redirect('https://newsletter.hacker1db.dev/login/', 302);
	const response = await handle({ event: event(), resolve: async () => immutable } as never);
	expect(response.status).toBe(302);
	expect(response.headers.get('x-frame-options')).toBe('DENY');
});

it('adds headers to responses from the WorkOS handler', async () => {
	authHandler.mockResolvedValue(
		new Response(null, { status: 302, headers: { location: '/login/' } })
	);
	const response = await handle({ event: event('/admin/'), resolve: vi.fn() } as never);
	expect(authHandler).toHaveBeenCalled();
	expect(response.status).toBe(302);
	expect(response.headers.get('x-frame-options')).toBe('DENY');
	expect(response.headers.get('cache-control')).toBe('private, no-store');
});

it('CSP blocks framing and limits scripts and connections to self', () => {
	const csp = cspDirectives();
	expect(csp['frame-ancestors']).toEqual(['none']);
	expect(csp['object-src']).toEqual(['none']);
	expect(csp['script-src']).toEqual(['self']);
	expect(csp['connect-src']).toEqual(['self']);
});

it('CSP lets the sign-in and sign-out forms redirect only to WorkOS', () => {
	expect(cspDirectives()['form-action']).toEqual([
		'self',
		'https://api.workos.com',
		'https://*.authkit.app'
	]);
});
