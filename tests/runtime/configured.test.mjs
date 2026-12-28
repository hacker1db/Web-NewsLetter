import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync, sign } from 'node:crypto';
import { before, beforeEach, test } from 'node:test';
import { loadFunction, origin, postJson } from './harness.mjs';

const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
// Synthetic values only.
const env = {
	DATABASE_URL: 'postgresql://fixture:fixture-db-password@db.example.com/newsletter',
	SUBSCRIBER_TOKEN_SECRET: 'fixture-subscriber-token-secret-0123456789',
	RESEND_API_KEY: 're_fixture_resend_key',
	ADMIN_USER_IDS: 'user_fixtureadmin',
	WORKOS_API_KEY: 'sk_test_fixture_workos_key',
	WORKOS_CLIENT_ID: 'client_fixture',
	WORKOS_COOKIE_PASSWORD: 'fixture-cookie-password-0123456789-abcdef',
	WORKOS_REDIRECT_URI: `${origin}/auth/callback`,
	PUBLIC_SITE_URL: 'https://site.example.com'
};

const text = 25;
function databaseRows(query) {
	if (query.includes('INSERT INTO subscribers'))
		return { id: 'sub_fixture', confirm_token_hash: 'hash' };
	if (query.includes('COUNT(')) return { count: '4242' };
	return { id: 'sub_fixture' };
}

function respond({ url, body }) {
	if (url.hostname.endsWith('.example.com') && url.pathname === '/sql') {
		const row = databaseRows(JSON.parse(body).query);
		return Response.json({
			command: 'SELECT',
			rowCount: 1,
			rowAsArray: true,
			fields: Object.keys(row).map((name) => ({ name, dataTypeID: text })),
			rows: [Object.values(row)]
		});
	}
	if (url.hostname === 'api.resend.com') return Response.json({ id: 'email_fixture' });
	if (url.hostname === 'api.workos.com' && url.pathname === '/user_management/authenticate') {
		return Response.json({
			access_token: accessToken(),
			refresh_token: 'fixture_refresh_token',
			user: { object: 'user', id: userId, email: 'admin@example.com' }
		});
	}
	if (url.hostname === 'api.workos.com' && url.pathname === `/sso/jwks/${env.WORKOS_CLIENT_ID}`) {
		const jwk = keys.publicKey.export({ format: 'jwk' });
		return Response.json({ keys: [{ ...jwk, kid: 'fixture', alg: 'RS256', use: 'sig' }] });
	}
	throw new Error(`Unexpected outbound request to ${url.hostname}`);
}

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
let userId = env.ADMIN_USER_IDS;
function accessToken() {
	const now = Math.floor(Date.now() / 1000);
	const input = `${encode({ alg: 'RS256', typ: 'JWT', kid: 'fixture' })}.${encode({
		sub: userId,
		sid: 'session_fixture',
		iss: `https://api.workos.com/user_management/${env.WORKOS_CLIENT_ID}`,
		iat: now - 1,
		exp: now + 300
	})}`;
	return `${input}.${sign('RSA-SHA256', Buffer.from(input), keys.privateKey).toString('base64url')}`;
}

const cookiesOf = (response) =>
	response.headers
		.getSetCookie()
		.map((cookie) => cookie.split(';')[0])
		.join('; ');

/** Completes hosted sign-in against the stubbed provider and returns the session cookie. */
async function signIn(id) {
	userId = id;
	const start = await app.send('/auth/sign-in');
	assert.equal(start.status, 302);
	const authorize = new URL(start.headers.get('location'));
	const state = encodeURIComponent(authorize.searchParams.get('state'));
	const callback = await app.send(`/auth/callback?code=fixture_code&state=${state}`, {
		headers: { cookie: cookiesOf(start) }
	});
	assert.equal(callback.headers.get('location'), '/admin/');
	return { authorize, cookie: cookiesOf(callback) };
}

let app;
before(async () => {
	app = await loadFunction(env, respond);
});
beforeEach(() => {
	app.requests.length = 0;
});
const callsTo = (host) => app.requests.filter(({ url }) => url.hostname === host);

test('subscribe uses the configured database, token secret, email key, and site URL', async () => {
	const response = await app.send('/api/subscribe', postJson({ email: 'reader@example.com' }));
	assert.equal(response.status, 200);

	const queries = app.requests.filter(({ url }) => url.pathname === '/sql');
	assert.equal(queries.length, 2);
	for (const { headers } of queries) {
		// The driver appends its own application_name parameter.
		assert.equal(headers.get('neon-connection-string').split('?')[0], env.DATABASE_URL);
	}

	const [email] = callsTo('api.resend.com');
	assert.equal(email.headers.get('authorization'), `Bearer ${env.RESEND_API_KEY}`);
	const { html } = JSON.parse(email.body);
	assert.match(html, /https:\/\/site\.example\.com\/confirm\/\?token=/);
	const [, id, signature] = html.match(/\/api\/unsubscribe\/\?token=([\w-]+)\.([\w-]+)/);
	const signed = (key) => createHmac('sha256', key).update(id).digest('base64url');
	assert.equal(signature, signed(env.SUBSCRIBER_TOKEN_SECRET));
});

test('admin sign-in uses the configured WorkOS client, key, redirect, cookie password, and allowlist', async () => {
	const { authorize, cookie } = await signIn(env.ADMIN_USER_IDS);
	assert.equal(authorize.origin, 'https://api.workos.com');
	assert.equal(authorize.searchParams.get('client_id'), env.WORKOS_CLIENT_ID);
	assert.equal(authorize.searchParams.get('redirect_uri'), env.WORKOS_REDIRECT_URI);
	const exchange = callsTo('api.workos.com').find(({ url }) =>
		url.pathname.endsWith('/authenticate')
	);
	assert.ok(
		`${exchange.headers.get('authorization')} ${exchange.body}`.includes(env.WORKOS_API_KEY)
	);

	const admin = await app.send('/admin/', { headers: { cookie } });
	assert.equal(admin.status, 200);
	assert.match(await admin.text(), /4242/);
});

test('admin rejects signed-in users outside the allowlist and anonymous requests', async () => {
	const { cookie } = await signIn('user_other');
	for (const headers of [{ cookie }, {}]) {
		const admin = await app.send('/admin/', { headers });
		assert.equal(admin.status, 302);
		assert.equal(admin.headers.get('location'), '/login/');
	}
});

test('pages never contain private values', async () => {
	const page = await (await app.send('/login/')).text();
	for (const [name, value] of Object.entries(env)) {
		if (!name.startsWith('PUBLIC_')) assert.ok(!page.includes(value) && !page.includes(name), name);
	}
});
