import { beforeEach, expect, it } from 'vitest';
import { env } from './env';
import { GET } from '../src/routes/api/health/+server';

beforeEach(() => {
	for (const key of Object.keys(env)) delete env[key];
});

it('reports configuration presence without exposing values', async () => {
	env.DATABASE_URL = 'postgresql://secret-value';
	env.VERCEL_ENV = 'preview';
	env.VERCEL_GIT_COMMIT_SHA = 'abcdef0123456789';
	const res = await (GET as any)({});
	const body = await res.json();
	expect(res.headers.get('cache-control')).toBe('no-store');
	expect(body).toMatchObject({ status: 'ok', environment: 'preview', commit: 'abcdef0', ready: false });
	expect(body.checks.database).toBe(true);
	expect(body.checks.email).toBe(false);
	expect(JSON.stringify(body)).not.toContain('secret-value');
});

it('defaults to the local environment', async () => {
	const body = await (await (GET as any)({})).json();
	expect(body.environment).toBe('local');
	expect(body.commit).toBeNull();
});
