// Runs the function that `pnpm build` emits for Vercel, which reads process.env the way
// production does. Every outbound request is stubbed; nothing reaches a real provider.
import { readFile } from 'node:fs/promises';

export const origin = 'https://newsletter.example.com';
const functionDir = new URL('../../.vercel/output/functions/![-]/catchall.func/', import.meta.url);

/** Loads the built function with exactly `env` set for the app, and `respond` as the network. */
export async function loadFunction(env, respond) {
	for (const name of Object.keys(process.env)) {
		if (/^(DATABASE_|SUBSCRIBER_|RESEND_|ADMIN_|WORKOS_|PUBLIC_)/.test(name))
			delete process.env[name];
	}
	Object.assign(process.env, env);
	const requests = [];
	globalThis.fetch = async (input, init) => {
		const request = new Request(input, init);
		const call = {
			url: new URL(request.url),
			headers: request.headers,
			body: await request.text()
		};
		requests.push(call);
		return respond(call);
	};
	const { handler } = JSON.parse(await readFile(new URL('.vc-config.json', functionDir), 'utf8'));
	const { default: server } = await import(new URL(handler, functionDir));
	return {
		requests,
		send: (path, init = {}) =>
			server.fetch(
				new Request(origin + path, {
					redirect: 'manual',
					...init,
					headers: { origin, 'x-forwarded-for': '192.0.2.1', ...init.headers }
				})
			)
	};
}

export const postJson = (body) => ({
	method: 'POST',
	headers: { 'content-type': 'application/json' },
	body: JSON.stringify(body)
});
