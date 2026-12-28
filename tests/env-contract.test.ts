import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { variables } from '../src/env';

const src = join(import.meta.dirname, '../src');

/** Names read through $env/dynamic/<kind>, whatever the import is called locally. */
function readsOf(kind: 'private' | 'public'): string[] {
	const names = new Set<string>();
	for (const file of readdirSync(src, { recursive: true, encoding: 'utf8' })) {
		if (!/\.(ts|js|svelte)$/.test(file)) continue;
		const code = readFileSync(join(src, file), 'utf8');
		const binding = code.match(
			new RegExp(`import \\{ env(?: as (\\w+))? \\} from '\\$env/dynamic/${kind}'`)
		);
		if (!binding) {
			// An import style this scan cannot follow must not slip past the contract.
			expect(code, file).not.toMatch(new RegExp(`from ['"]\\$env/dynamic/${kind}['"]`));
			continue;
		}
		const local = binding[1] ?? 'env';
		for (const [, name] of code.matchAll(new RegExp(`(?<![\\w.])${local}\\.(\\w+)`, 'g')))
			names.add(name);
	}
	return [...names].sort();
}

const declared = (isPublic: boolean) =>
	Object.entries(variables)
		.filter(([, config]) => ('public' in config && config.public === true) === isPublic)
		.map(([name]) => name)
		.sort();

it('declares exactly the private variables the server reads', () => {
	expect(readsOf('private')).not.toEqual([]);
	expect(declared(false)).toEqual(readsOf('private'));
});

it('declares exactly the public variables the app reads, and exposes no others', () => {
	expect(declared(true)).toEqual(readsOf('public'));
	for (const name of declared(true)) expect(name).toMatch(/^PUBLIC_/);
	for (const name of declared(false)) expect(name).not.toMatch(/^PUBLIC_/);
});
