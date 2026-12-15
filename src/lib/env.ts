import { getCloudflareContext } from "@opennextjs/cloudflare";

/** Cloudflare bindings + execution context for the current request. */
export function cf() {
	const { env, ctx } = getCloudflareContext();
	return { env: env as CloudflareEnv, ctx };
}

export function json(data: unknown, init?: number | ResponseInit) {
	return Response.json(data, typeof init === "number" ? { status: init } : init);
}

export function errorJson(status: number, message: string, extra?: Record<string, unknown>) {
	return json({ error: message, ...extra }, status);
}
