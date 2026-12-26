import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { env } from './env';
import { sendNewsletterEmail, sendWelcomeEmail } from '../src/lib/server/resend';

// Exercises the real Resend SDK (no module mock) against a stubbed fetch: no network,
// no real key, no real recipients.
const fetchMock = vi.fn();
beforeEach(() => {
	env.RESEND_API_KEY = 're_test_only';
	fetchMock.mockReset();
	fetchMock.mockImplementation(async () =>
		new Response(JSON.stringify({ id: 'email_fixture' }), { status: 200, headers: { 'content-type': 'application/json' } })
	);
	vi.stubGlobal('fetch', fetchMock);
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

function lastBody() {
	const [url, init] = fetchMock.mock.calls.at(-1)!;
	return { url: String(url), body: JSON.parse(String(init.body)), auth: new Headers(init.headers).get('authorization') };
}

it('sends the welcome email through the Resend SDK as plain html', async () => {
	await sendWelcomeEmail('delivered@resend.dev', 'confirm-token', 'unsubscribe-token');
	const { url, body, auth } = lastBody();
	expect(url).toBe('https://api.resend.com/emails');
	expect(auth).toBe('Bearer re_test_only');
	expect(body.to).toBe('delivered@resend.dev');
	expect(body.html).toContain('confirm-token');
	expect(body.react).toBeUndefined();
});

it('passes List-Unsubscribe headers through the SDK', async () => {
	const result = await sendNewsletterEmail([{ email: 'delivered@resend.dev', unsubscribeToken: 'tok' }], 'Subject', '<p>Hi</p>');
	expect(result).toEqual({ sent: 1, failed: 0 });
	const { body } = lastBody();
	expect(body.headers['List-Unsubscribe']).toContain('tok');
	expect(body.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
});

it('reports a provider error as a failure', async () => {
	fetchMock.mockImplementation(async () =>
		new Response(JSON.stringify({ name: 'validation_error', message: 'Rejected', statusCode: 422 }), { status: 422, headers: { 'content-type': 'application/json' } })
	);
	await expect(sendWelcomeEmail('delivered@resend.dev', 'c', 'u')).rejects.toThrow('not accepted');
});
