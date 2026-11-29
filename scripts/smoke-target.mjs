// The bypass secret goes only to this project's own nonproduction hosts, over plain HTTPS.
const TRUSTED_HOST = /^(web-newsletter-[a-z0-9]+-zerobitdev\.vercel\.app|dev\.newsletter\.hacker1db\.dev)$/;
export function isTrustedTarget(raw) {
	let url;
	try {
		url = new URL(raw);
	} catch {
		return false;
	}
	return (
		url.protocol === 'https:' && !url.username && !url.password && !url.port &&
		(url.pathname === '/' || url.pathname === '') && !url.search && !url.hash &&
		TRUSTED_HOST.test(url.hostname)
	);
}
