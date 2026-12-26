import { env } from '$env/dynamic/private';

// Only a Vercel production deployment is production. Local runs, previews, and development
// deployments are nonproduction, so missing configuration fails safe.
export function isProduction(): boolean {
	return env.VERCEL_ENV === 'production';
}

export function deploymentEnvironment(): string {
	return env.VERCEL_ENV || 'local';
}

// Resend's test sinks (delivered@resend.dev, bounced@resend.dev, ...) accept mail without
// reaching a real inbox. Override with a comma-separated domain list for another test sink.
const DEFAULT_NONPRODUCTION_EMAIL_DOMAINS = ['resend.dev'];

function allowedNonproductionDomains(): string[] {
	const configured = (env.NONPRODUCTION_EMAIL_DOMAINS ?? '')
		.split(',')
		.map((domain) => domain.trim().toLowerCase())
		.filter(Boolean);
	return configured.length ? configured : DEFAULT_NONPRODUCTION_EMAIL_DOMAINS;
}

// Outside production, email may go only to test-sink domains, so a preview that shares a
// subscriber table or an email key can never reach real subscribers.
export function isRecipientAllowed(email: string): boolean {
	if (isProduction()) return true;
	const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
	return email.includes('@') && allowedNonproductionDomains().includes(domain);
}
