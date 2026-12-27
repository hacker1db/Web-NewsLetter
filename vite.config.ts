import adapter from '@sveltejs/adapter-vercel';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { cspDirectives } from './src/lib/csp.js';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			preprocess: vitePreprocess(),
			adapter: adapter({ runtime: 'nodejs22.x' }),
			alias: {
				$lib: 'src/lib',
				$components: 'src/components'
			},
			csp: {
				mode: 'auto',
				// csp.js is untyped JavaScript; its string[] values are valid CSP sources.
				// eslint-disable-next-line @typescript-eslint/no-explicit-any
				directives: cspDirectives() as any
			}
		})
	],
	server: {
		port: 0
	}
});
