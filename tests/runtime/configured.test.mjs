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
	CLERK_SECRET_KEY: 'sk_test_fixture_clerk_secret',
	CLERK_JWT_KEY: keys.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
	CLERK_AUTHORIZED_PARTIES: 'https://party.example.com',
	ADMIN_SESSION_SECRET: 'fixture-admin-session-secret-0123456789',
	PUBLIC_SITE_URL: 'https://site.example.com'
};

const text = 25;
function databaseRows(query) {
	if (query.includes('INSERT INTO subscribers')) return { id: 'sub_fixture', confirm_token_hash: 'hash' };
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
	if (url.hostname === 'api.clerk.com') {
		return Response.json({
			object: 'session',
			id: 'sess_fixture',
			user_id: 'user_fixtureadmin',
			status: 'active',
			expire_at: Date.now() + 3_600_000
		});
	}
	throw new Error(`Unexpected outbound request to ${url.hostname}`);
}

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
function clerkToken(claims = {}) {
	const now = Math.floor(Date.now() / 1000);
	const input = `${encode({ alg: 'RS256', typ: 'JWT', kid: 'fixture' })}.${encode({
		sub: 'user_fixtureadmin',
		sid: 'sess_fixture',
		iss: 'https://fixture.clerk.accounts.dev',
		azp: env.CLERK_AUTHORIZED_PARTIES,
		iat: now - 1,
		nbf: now - 1,
		exp: now + 60,
		...claims
	})}`;
	return `${input}.${sign('RSA-SHA256', Buffer.from(input), keys.privateKey).toString('base64url')}`;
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

test('admin login uses the configured Clerk keys, authorized party, allowlist, and session secret', async () => {
	const login = await app.send('/api/auth', postJson({ token: clerkToken() }));
	assert.equal(login.status, 200);
	const cookie = login.headers.getSetCookie()[0].split(';')[0];
	const [payload, signature] = cookie.slice('admin_session='.length).split('.');
	assert.equal(
		signature,
		createHmac('sha256', env.ADMIN_SESSION_SECRET).update(`newsletter-admin-session-v1:${payload}`).digest('base64url')
	);
	const [session] = callsTo('api.clerk.com');
	assert.equal(session.headers.get('authorization'), `Bearer ${env.CLERK_SECRET_KEY}`);

	const admin = await app.send('/admin/', { headers: { cookie } });
	assert.equal(admin.status, 200);
	assert.match(await admin.text(), /4242/);
});

test('admin login still rejects other users, parties, and anonymous requests', async () => {
	for (const claims of [{ sub: 'user_other' }, { azp: origin }]) {
		const response = await app.send('/api/auth', postJson({ token: clerkToken(claims) }));
		assert.equal(response.status, 401);
	}
	const admin = await app.send('/admin/');
	assert.equal(admin.status, 302);
	assert.equal(admin.headers.get('location'), '/login/');
	assert.equal(app.requests.length, 0);
});

test('pages never contain private values', async () => {
	const page = await (await app.send('/login/')).text();
	for (const [name, value] of Object.entries(env)) {
		if (!name.startsWith('PUBLIC_')) assert.ok(!page.includes(value) && !page.includes(name), name);
	}
});
