import assert from 'node:assert/strict';
import { before, mock, test } from 'node:test';
import { loadFunction, postJson } from './harness.mjs';

let app;
before(async () => {
	mock.method(console, 'error', () => {});
	app = await loadFunction({}, ({ url }) => {
		throw new Error(`Unexpected outbound request to ${url.hostname}`);
	});
});

test('starts and serves public pages without configuration', async () => {
	assert.equal((await app.send('/login/')).status, 200);
});

test('subscribe and admin fail closed without configuration', async () => {
	assert.equal((await app.send('/api/subscribe', postJson({ email: 'reader@example.com' }))).status, 500);
	assert.equal((await app.send('/api/auth', postJson({ token: 'fixture' }))).status, 401);
	assert.equal((await app.send('/admin/')).status, 302);
	assert.equal(app.requests.length, 0);
});
