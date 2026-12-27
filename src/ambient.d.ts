// SvelteKit 3 still serves these modules but no longer ships types for them.
declare module '$env/dynamic/private' {
	export const env: Record<string, string | undefined>;
}
declare module '$env/dynamic/public' {
	export const env: Record<`PUBLIC_${string}`, string | undefined>;
}
