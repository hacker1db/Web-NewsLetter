import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// Offline lockfile guard for GHSA-qx47-vpjg-465w and GHSA-67qx-9g9r-35qr (domutils < 4.1.0).
// The app sends only `html`, so resend's optional React renderer (the only path to
// html-to-text -> htmlparser2 -> domutils) is removed by a scoped pnpm override.
const lock = readFileSync(new URL('../pnpm-lock.yaml', import.meta.url), 'utf8');

function versionsOf(name: string): string[] {
	const pattern = new RegExp(`^  '?${name.replace('/', '\\/')}@([0-9][^:'(]*)`, 'gm');
	return [...lock.matchAll(pattern)].map((m) => m[1]);
}

function atLeast(version: string, minimum: string): boolean {
	const a = version.split(/[.-]/).map(Number);
	const b = minimum.split('.').map(Number);
	for (let i = 0; i < b.length; i++) {
		if ((a[i] ?? 0) !== b[i]) return (a[i] ?? 0) > b[i];
	}
	return true;
}

it('has no vulnerable domutils in the lockfile', () => {
	for (const version of versionsOf('domutils')) expect(atLeast(version, '4.1.0'), version).toBe(true);
});

it('keeps the unused resend React renderer out of the dependency tree', () => {
	expect(lock).toContain("resend>@react-email/render: '-'");
	for (const name of ['@react-email/render', 'html-to-text', 'htmlparser2']) {
		expect(versionsOf(name), name).toEqual([]);
	}
});
