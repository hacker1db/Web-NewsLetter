import { afterAll, beforeAll, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { execFile } from 'node:child_process';

let server: Server;
let base = '';
beforeAll(async () => {
	// Simulates Vercel Deployment Protection: every request redirects to the SSO page.
	server = createServer((_req, res) => {
		res.writeHead(302, { location: 'https://vercel.com/sso-api?url=x' }).end();
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => server.close());

function run(...flags: string[]): Promise<{ status: number; stdout: string; stderr: string }> {
	const env = { ...process.env };
	delete env.VERCEL_AUTOMATION_BYPASS_SECRET;
	delete env.GITHUB_ACTIONS;
	return new Promise((resolve) => {
		execFile(process.execPath, ['scripts/smoke.mjs', base, ...flags], { env }, (error, stdout, stderr) => {
			resolve({ status: error ? Number(error.code ?? 1) : 0, stdout, stderr });
		});
	});
}

it('advisory mode reports a protected deployment as not verified', async () => {
	const result = await run();
	expect(result.status).toBe(0);
	expect(result.stdout).toContain('not verified');
});

it('strict mode fails closed on a protected deployment', async () => {
	const result = await run('--strict');
	expect(result.status).toBe(1);
	expect(result.stderr).toContain('BLOCKED');
});

it('trusts only https project hosts with no port, path, or credentials', async () => {
	const { isTrustedTarget } = await import('../scripts/smoke-target.mjs' as string);
	expect(isTrustedTarget('https://web-newsletter-882wsnoj4-zerobitdev.vercel.app')).toBe(true);
	expect(isTrustedTarget('https://dev.newsletter.hacker1db.dev/')).toBe(true);
	for (const bad of [
		'http://web-newsletter-882wsnoj4-zerobitdev.vercel.app',
		'https://web-newsletter-x-attacker.vercel.app',
		'https://web-newsletter-a.b-zerobitdev.vercel.app',
		'https://web-newsletter-a-zerobitdev.vercel.app.evil.test',
		'https://u:p@web-newsletter-a-zerobitdev.vercel.app',
		'https://web-newsletter-a-zerobitdev.vercel.app:8443',
		'https://web-newsletter-a-zerobitdev.vercel.app/x',
		'https://newsletter.hacker1db.dev',
		'not a url'
	]) expect(isTrustedTarget(bad), bad).toBe(false);
});

it('refuses to send the bypass secret to an untrusted target', async () => {
	const result = await new Promise<{ code: number; stderr: string }>((resolve) => {
		execFile(process.execPath, ['scripts/smoke.mjs', base], { env: { ...process.env, VERCEL_AUTOMATION_BYPASS_SECRET: 'test-only' } }, (e, _o, stderr) => resolve({ code: e ? Number(e.code) : 0, stderr }));
	});
	expect(result.code).toBe(1);
	expect(result.stderr).toContain('untrusted target');
});
