import { beforeEach, expect, it, vi } from 'vitest';
import { env } from './env';

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('resend', () => ({ Resend: class { emails = { send }; } }));
import { sendNewsletterEmail, sendWelcomeEmail } from '../src/lib/server/resend';

beforeEach(() => {
	for (const key of Object.keys(env)) delete env[key];
	env.RESEND_API_KEY = 'test-only';
	env.VERCEL_ENV = 'production';
	send.mockReset();
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

it('throws on a returned welcome-email error', async () => {
	send.mockResolvedValue({ data: null, error: { message: 'Rejected', name: 'validation_error' } });
	await expect(sendWelcomeEmail('test@example.com', 'confirm-token', 'unsubscribe-token')).rejects.toThrow('not accepted');
});

it('requires a provider email ID before reporting welcome-email success', async () => {
	send.mockResolvedValue({ data: null, error: null });
	await expect(sendWelcomeEmail('test@example.com', 'confirm-token', 'unsubscribe-token')).rejects.toThrow('not accepted');
	send.mockResolvedValue({ data: { id: 'email_test' }, error: null });
	await expect(sendWelcomeEmail('test@example.com', 'confirm-token', 'unsubscribe-token')).resolves.toBeUndefined();
});

it('counts returned errors, thrown errors, and absent IDs as failures and continues', async () => {
	send.mockResolvedValueOnce({ data: { id: 'email_test' }, error: null })
		.mockResolvedValueOnce({ data: null, error: { message: 'Rejected' } })
		.mockRejectedValueOnce(new Error('Transport failure'))
		.mockResolvedValueOnce({ data: {}, error: null });
	const subscribers = Array.from({ length: 4 }, (_, i) => ({ email: `test${i}@example.com`, unsubscribeToken: `token${i}` }));
	expect(await sendNewsletterEmail(subscribers, 'Test', '<p>Test</p>')).toEqual({ sent: 1, failed: 3 });
	expect(send).toHaveBeenCalledTimes(4);
});

it('refuses a nonproduction welcome email to a real address', async () => {
	env.VERCEL_ENV = 'preview';
	send.mockResolvedValue({ data: { id: 'email_test' }, error: null });
	await expect(sendWelcomeEmail('reader@example.com', 'c', 'u')).rejects.toThrow('test-sink');
	expect(send).not.toHaveBeenCalled();
	await expect(sendWelcomeEmail('delivered@resend.dev', 'c', 'u')).resolves.toBeUndefined();
});

it('treats a missing VERCEL_ENV as nonproduction', async () => {
	delete env.VERCEL_ENV;
	await expect(sendWelcomeEmail('reader@example.com', 'c', 'u')).rejects.toThrow('test-sink');
	expect(send).not.toHaveBeenCalled();
});

it('skips real recipients in a nonproduction newsletter send', async () => {
	env.VERCEL_ENV = 'development';
	env.NONPRODUCTION_EMAIL_DOMAINS = 'sink.test';
	send.mockResolvedValue({ data: { id: 'email_test' }, error: null });
	const result = await sendNewsletterEmail(
		[
			{ email: 'reader@example.com', unsubscribeToken: 'a' },
			{ email: 'qa@sink.test', unsubscribeToken: 'b' },
			{ email: 'delivered@resend.dev', unsubscribeToken: 'c' }
		],
		'Test',
		'<p>Test</p>'
	);
	expect(result).toEqual({ sent: 1, failed: 2 });
	expect(send).toHaveBeenCalledTimes(1);
	expect(send.mock.calls[0][0].to).toBe('qa@sink.test');
});
