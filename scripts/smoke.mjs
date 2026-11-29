#!/usr/bin/env node
// Read-only HTTP smoke test. Usage: node scripts/smoke.mjs <base-url> [--require-ready] [--strict]
// --strict: release-gate mode. Deployment Protection blocking access is a failure, never a skip.
// Sends only GET requests, never logs in, never subscribes. For a protected Vercel preview,
// set VERCEL_AUTOMATION_BYPASS_SECRET to the project's existing bypass secret.
import { isTrustedTarget } from './smoke-target.mjs';

const [base, ...flags] = process.argv.slice(2);
if (!base) {
	console.error('usage: node scripts/smoke.mjs <base-url> [--require-ready]');
	process.exit(2);
}
const requireReady = flags.includes('--require-ready');
const strict = flags.includes('--strict');
if (flags.includes('--check-target')) {
	process.exit(isTrustedTarget(base) ? 0 : 1);
}
const headers = {};
if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) {
	if (!isTrustedTarget(base)) {
		console.error('BLOCKED refusing to send the bypass secret to an untrusted target (https, project host, no port/path)');
		process.exit(1);
	}
	headers['x-vercel-protection-bypass'] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
}

const failures = [];
function check(name, ok, detail = '') {
	console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
	if (!ok) failures.push(name);
}
async function get(path) {
	return fetch(new URL(path, base), { headers, redirect: 'manual', signal: AbortSignal.timeout(15000) });
}

const home = await get('/');
if ((home.headers.get('location') ?? '').startsWith('https://vercel.com/sso-api')) {
	// Vercel Deployment Protection answered, not the app. Without the bypass secret the app
	// cannot be checked; report that plainly instead of failing every check.
	const message = 'Deployment is behind Vercel Deployment Protection; set VERCEL_AUTOMATION_BYPASS_SECRET to smoke test it';
	if (strict) {
		console.error(`BLOCKED ${message}. A blocked deployment is not verified.`);
		process.exit(1);
	}
	if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) {
		console.error(`FAIL bypass secret was rejected. ${message}`);
		process.exit(1);
	}
	console.log(process.env.GITHUB_ACTIONS ? `::warning::NOT VERIFIED: ${message}` : `SKIP (not verified) ${message}`);
	process.exit(0);
}
check('GET / returns 200', home.status === 200, String(home.status));
for (const name of ['x-frame-options', 'x-content-type-options', 'referrer-policy', 'content-security-policy']) {
	check(`GET / sets ${name}`, home.headers.has(name));
}

const health = await get('/api/health');
check('GET /api/health returns 200', health.status === 200, String(health.status));
const body = health.status === 200 ? await health.json().catch(() => null) : null;
check('health reports status ok', body?.status === 'ok', JSON.stringify(body?.checks ?? {}));
if (body) console.log(`     environment=${body.environment} commit=${body.commit} ready=${body.ready}`);
if (requireReady) check('health reports every integration configured', body?.ready === true);

const admin = await get('/admin/');
const location = admin.headers.get('location') ?? '';
check('unauthenticated /admin redirects to login', admin.status >= 300 && admin.status < 400 && location.includes('/login'), `${admin.status} ${location}`);

const login = await get('/login/');
check('GET /login/ returns 200', login.status === 200, String(login.status));

const send = await fetch(new URL('/api/send', base), { method: 'GET', headers, redirect: 'manual' });
check('GET /api/send is not served', send.status >= 400, String(send.status));

if (failures.length) {
	console.error(`${failures.length} smoke check(s) failed`);
	process.exit(1);
}
console.log('smoke checks passed');
